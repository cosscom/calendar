"use client";

/**
 * event-context-menu — the right-click layer.
 *
 * Two menus, one host hook. `useCalendarContextMenu` sits on a surface (the
 * grid canvas or the all-day lane), resolves what was under the pointer in
 * the *capture* phase — before Base UI's trigger opens anything — and hands
 * back a target: an event, or an empty slot already snapped to the grid.
 *
 * Craft notes
 *  - **Origin.** Base UI anchors the popup to a zero-size rect at the pointer,
 *    so `--transform-origin` lands on the click point. The popup scales out of
 *    that point rather than fading in centred; the whole transition is behind
 *    `motion-safe:` so reduced motion gets a straight cut.
 *  - **Colour preview.** Hover paints the real block by swapping its palette
 *    classes directly — the same "live DOM, commit to React on drop" discipline
 *    the drag engine uses. Leaving the row restores; clicking commits through
 *    the store, and the re-render owns the classes from there.
 *  - **Everything routes through `useKloqStore()`** — create, duplicate,
 *    recolour, delete — so undo/redo, persistence and the optimistic `onCommit`
 *    seam cover the menu for free. Nothing here mutates an event by hand.
 */

import {
  CalendarArrowDown,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  Clipboard,
  ClipboardPaste,
  Columns3,
  CopyPlus,
  LocateFixed,
  Pencil,
  Scissors,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type React from "react";
import { newEventId } from "../lib/calendar-store";
import { newEventCalendarId } from "../lib/calendar-sources";
import { applyPlan, deleteOccurrence } from "../lib/recurrence";
import type { PlacedOccurrence } from "../lib/projection";
import { useRecurrenceScope } from "./use-recurrence-scope";
import {
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  instantPlus,
  snapMinutes,
  wallMinutesBetween,
  type EventColor,
  type CalEvent,
  type KloqView,
  type PlacedEvent,
} from "../lib/calendar-types";
import { toICS } from "../lib/ics";
import { useKloqSettings } from "./settings-context";
import { cn } from "../lib/utils";
import {
  ContextMenuGroupLabel,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
} from "../ui/context-menu";
import { Kbd } from "../ui/kbd";
import { EVENT_COLORS } from "./event-block";
import { useKloqStore } from "./store-context";
import { useKloqSelection } from "./use-selection";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS } from "./use-drag-engine";

/** Menu-created events match the double-click quick-create length. */
const NEW_EVENT_MIN = 30;

const COLOR_KEYS = Object.keys(EVENT_COLORS) as EventColor[];

/**
 * Grows out of the click point. `origin-(--transform-origin)` is already on the
 * vendored popup; this adds the motion, gated on `motion-safe` so a reduced-
 * motion viewer gets the menu instantly and unscaled.
 */
const POPUP_MOTION =
  "min-w-52 motion-safe:transition-[scale,opacity] motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-safe:data-starting-style:scale-95 motion-safe:data-starting-style:opacity-0 motion-safe:data-ending-style:scale-95 motion-safe:data-ending-style:opacity-0";

/* ── target resolution ─────────────────────────────────────────────── */

export type CalendarMenuTarget =
  | { kind: "event"; event: PlacedEvent }
  /** empty surface — column + snapped minute, ready for a store `add` */
  | { kind: "slot"; col: number; startMin: number; allDay: boolean };

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/**
 * Fallback column dates for a host that doesn't hand `days` in: anchor on
 * today's column when the view has one, otherwise on the Monday-start week
 * containing today — which is what the default view resolves to anyway.
 * With real `days` from the view descriptor this is never used.
 */
export function fallbackDays(dayCount: number, todayIndex: number): Date[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const offset = todayIndex >= 0 ? todayIndex : (today.getDay() + 6) % 7;
  return Array.from({ length: dayCount }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i - offset);
    return d;
  });
}

export interface CalendarContextMenuOptions {
  /** the surface the menu opens over — canvas or lane */
  hostRef: React.RefObject<HTMLElement | null>;
  /** events placed in visible-column space */
  events: PlacedEvent[];
  dayCount: number;
  /** lane hosts have no time axis: every slot is an all-day slot */
  allDay?: boolean;
}

export interface CalendarContextMenuState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  close: () => void;
  target: CalendarMenuTarget | null;
  /** spread on the trigger element */
  onContextMenuCapture: (e: React.MouseEvent) => void;
}

/**
 * Resolve the right-click target before the menu opens.
 *
 * The capture handler runs on the same element as Base UI's own bubble-phase
 * `contextmenu` listener, so the target is settled by the time the trigger
 * asks to open. A ref (not state) carries it across that gap — both handlers
 * run inside one React batch.
 */
export function useCalendarContextMenu({
  hostRef,
  events,
  dayCount,
  allDay = false,
}: CalendarContextMenuOptions): CalendarContextMenuState {
  const g = useKloqSettings();
  const pending = useRef<CalendarMenuTarget | null>(null);
  const [target, setTarget] = useState<CalendarMenuTarget | null>(null);
  const [open, setOpen] = useState(false);

  const onContextMenuCapture = (e: React.MouseEvent) => {
    pending.current = null;
    const host = hostRef.current;
    if (!host) return;

    const node = (e.target as HTMLElement | null)?.closest?.(
      "[data-cal-event]",
    ) as HTMLElement | null;
    const id = node?.dataset.calEvent;
    if (id) {
      const event = events.find((ev) => ev.id === id);
      if (event) pending.current = { kind: "event", event };
      return;
    }

    // empty surface — snap the pointer to the grid exactly like drag-create
    const rect = host.getBoundingClientRect();
    const col = clamp(
      Math.floor(((e.clientX - rect.left) / rect.width) * dayCount),
      0,
      dayCount - 1,
    );
    if (allDay) {
      pending.current = { kind: "slot", col, startMin: 0, allDay: true };
      return;
    }
    const startMin = clamp(
      snapMinutes(g.pxToMinutes(e.clientY - rect.top), g.snapMinutes),
      g.dayStartMin,
      g.dayEndMin - NEW_EVENT_MIN,
    );
    pending.current = { kind: "slot", col, startMin, allDay: false };
  };

  const onOpenChange = (next: boolean) => {
    // nothing resolvable under the pointer — stay closed
    if (next && !pending.current) return;
    if (next) setTarget(pending.current);
    setOpen(next);
  };

  const close = () => setOpen(false);

  return { open, onOpenChange, close, target, onContextMenuCapture };
}

/* ── shared DOM helpers ────────────────────────────────────────────── */

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

const findNode = (host: HTMLElement | null, id: string) =>
  host?.querySelector<HTMLElement>(`[data-cal-event="${CSS.escape(id)}"]`) ??
  null;

/** Entrance for a store-created block — the quick-create pop, same spring. */
function popIn(host: HTMLElement | null, id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const node = findNode(host, id);
      if (!node || reducedMotion()) return;
      node.animate(
        [
          { opacity: 0, transform: "scale(0.92)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING },
      );
    }),
  );
}

/**
 * Swap one palette's classes for another on a live block, returning the undo.
 * Only touches classes that are actually present, so an unselected block (no
 * ring) and a chip (extra `bar` grips) both work off the same call.
 */
function paintColor(
  node: HTMLElement,
  from: EventColor,
  to: EventColor,
): () => void {
  if (from === to) return () => {};
  const f = EVENT_COLORS[from];
  const t = EVENT_COLORS[to];
  const undos: (() => void)[] = [];
  const swap = (el: HTMLElement, a: string, b: string) => {
    const remove = a.split(" ").filter((c) => c && el.classList.contains(c));
    if (!remove.length) return;
    const add = b.split(" ").filter(Boolean);
    el.classList.remove(...remove);
    el.classList.add(...add);
    undos.push(() => {
      el.classList.remove(...add);
      el.classList.add(...remove);
    });
  };
  swap(node, f.tint, t.tint);
  swap(node, f.text, t.text);
  swap(node, f.ring, t.ring);
  // the accent bar, plus the chip's two resize grips
  node.querySelectorAll<HTMLElement>("span").forEach((el) =>
    swap(el, f.bar, t.bar),
  );
  return () => {
    for (const undo of undos) undo();
  };
}

/** Damped spring on scrollTop — the same integrator the "Now" pill uses. */
function springScrollTo(scroller: HTMLElement, target: number) {
  const to = clamp(target, 0, scroller.scrollHeight - scroller.clientHeight);
  if (reducedMotion()) {
    scroller.scrollTop = to;
    return;
  }
  let x = scroller.scrollTop;
  let v = 0;
  const stiffness = 170;
  const damping = 26;
  let last = performance.now();
  const step = (t: number) => {
    const dt = Math.min(0.032, (t - last) / 1000);
    last = t;
    v += (stiffness * (to - x) - damping * v) * dt;
    x += v * dt;
    if (Math.abs(to - x) < 0.5 && Math.abs(v) < 0.5) {
      scroller.scrollTop = to;
      return;
    }
    scroller.scrollTop = x;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Nearest scrollable ancestor — the grid's scroll container. */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (
      /(auto|scroll)/.test(getComputedStyle(p).overflowY) &&
      p.scrollHeight > p.clientHeight
    )
      return p;
  }
  return null;
}

/** Shared shape for the two menus' host wiring. */
export interface CalendarMenuHostProps {
  /** the surface the target was resolved against */
  host: React.RefObject<HTMLElement | null>;
  /**
   * Real date per visible column (`view.days`). The menu builds instants
   * from it — a column index is only a date once you know which dates are
   * on screen. See `fallbackDays`.
   */
  days: Date[];
  /**
   * Select an event (which is what opens the panel). `isNew` marks a
   * just-created draft, so Escape discards it.
   */
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  close: () => void;
}

/* ── item furniture ────────────────────────────────────────────────── */

function Hint({ keys }: { keys: string[] }) {
  return (
    <span className="ms-auto flex shrink-0 items-center gap-1 ps-4">
      {keys.map((k, i) => (
        <Kbd key={i}>{k}</Kbd>
      ))}
    </span>
  );
}

/* ── event menu ────────────────────────────────────────────────────── */

export interface EventContextMenuProps extends CalendarMenuHostProps {
  /** the right-clicked event, placed in visible-column space */
  event: PlacedEvent;
  /** the 1–5 colour keys act on the *selected* event — only hint when it's this one */
  selected: boolean;
}

export function EventContextMenu({
  event,
  selected,
  host,
  days,
  onSelect,
  close,
}: EventContextMenuProps) {
  const store = useKloqStore();
  const g = useKloqSettings();
  const selection = useKloqSelection();
  const askScope = useRecurrenceScope();
  const restore = useRef<(() => void) | null>(null);
  const [active, setActive] = useState<EventColor>(event.color);
  /* Reset for a different event DURING render, not in an effect — the ring
     must never paint a frame of the previous event's preview. */
  const [forId, setForId] = useState(event.id);
  if (forId !== event.id) {
    setForId(event.id);
    setActive(event.color);
  }

  /* A multi-selection only claims the menu when the right-clicked block is
     PART of it. Right-clicking outside the selection is a normal single-event
     menu — silently operating on three events you weren't pointing at is the
     one way a bulk menu goes wrong. */
  const bulk =
    selection && selection.count > 1 && selection.has(event.id)
      ? selection
      : null;
  const n = bulk?.count ?? 0;

  const clearPreview = () => {
    restore.current?.();
    restore.current = null;
  };
  // dismissing without committing puts the block's real colour back
  useEffect(
    () => () => {
      restore.current?.();
      restore.current = null;
    },
    [],
  );

  const preview = (color: EventColor) => {
    setActive(color);
    clearPreview();
    const node = findNode(host.current, event.id);
    if (node) restore.current = paintColor(node, event.color, color);
  };

  const commitColor = (color: EventColor) => {
    // keep the painted classes: the re-render owns className from here
    restore.current = null;
    // The live preview only paints the block under the pointer; a bulk
    // recolour repaints the rest on the next render. Previewing five blocks
    // at once would mean five class swaps per hovered swatch, and the answer
    // to "which colour is this" is legible from one.
    if (bulk) bulk.recolor(color);
    else if (color !== event.color)
      store.update(event.source.id, { color });
    close();
  };

  const duplicate = () => {
    if (bulk) {
      bulk.duplicate();
      close();
      return;
    }
    const id = newEventId();
    // the STORE event is what gets cloned — a placement carries view-only
    // fields (`segment`, `source`) that have no business in the store
    const src = event.source;
    // Duplicating one occurrence of a series copies THAT occurrence, not the
    // series — otherwise ⌥-drag on a weekly standup silently clones every
    // future instance too.
    const detach = src.rrule
      ? { rrule: undefined, exdates: undefined, recurrenceId: undefined }
      : {};
    if (src.allDay) {
      // an all-day copy lands on the same days; the stored span already is
      // the answer, exclusive end and all
      store.add({ ...src, id, ...detach });
    } else if (event.segment.n > 1) {
      /* A cross-midnight block is one day's slice — building the copy from
         its clipped minutes cloned the slice, not the event. There is no
         "directly under" for something that ends at a midnight cut, so the
         copy keeps the occurrence's own instants (a placement has always
         carried them — same cast the scope check below uses). */
      const own = event as Partial<PlacedOccurrence>;
      store.add({
        ...src,
        id,
        start: own.start ?? src.start,
        end: own.end ?? src.end,
        ...detach,
      });
    } else {
      // wall-clock duration off the store copy, never elapsed ms
      const duration = wallMinutesBetween(src.start, src.end);
      // land the copy directly under the original, or on top of it if the
      // day has no room left below
      const startMin =
        event.endMin + duration <= g.dayEndMin
          ? event.endMin
          : event.startMin;
      const start = instantAt({ days }, event.dayIndex, startMin);
      store.add({
        ...src,
        id,
        start,
        end: instantPlus(start, duration),
        ...detach,
      });
    }
    popIn(host.current, id);
    onSelect?.(id);
  };

  const copyICS = () => {
    // dates come off `event.source`; the menu has nothing to map
    const ics = toICS(event);
    void navigator.clipboard?.writeText(ics).catch(() => {});
  };

  /* ⌘C / ⌘X routed through the selection so the system clipboard gets both
     flavours (see lib/clipboard). With nothing multi-selected the menu acts
     on the block you right-clicked, which means selecting it first. */
  /** What the clipboard items act on: the selection if we're in it, else
      just the block that was right-clicked. */
  const targets = bulk ? undefined : [event.id];

  const copy = () => {
    selection?.copy(targets);
    close();
  };

  const cut = () => {
    selection?.cut(targets);
    close();
  };

  const remove = () => {
    if (bulk) {
      bulk.remove();
      close();
      return;
    }
    const node = findNode(host.current, event.id);
    const drop = () => {
      if (selected) onSelect?.(null);
      store.remove(event.source.id);
    };

    /* A recurring instance asks the scope question first. The dialog is
       mounted at the calendar root (`use-recurrence-scope`) because this
       menu closes before it could be answered. */
    const occurrence = (event as Partial<PlacedOccurrence>).occurrence;
    if (occurrence && askScope) {
      const master = event.source;
      close();
      void askScope({ action: "delete", event: master, occurrence }).then(
        (scope) => {
          if (!scope) return;
          if (selected) onSelect?.(null);
          // a plan is a list of ordinary store ops, so undo/redo, persistence
          // and the optimistic seam cover this exactly like any other change
          applyPlan(store, deleteOccurrence(master, occurrence, scope));
        },
      );
      return;
    }

    if (!node || reducedMotion()) {
      drop();
      return;
    }
    // let it go before it goes — but the removal must land whether the fade
    // finishes or is cancelled, so it hangs off the settled promise
    const animation = node.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "scale(0.96)" },
      ],
      { duration: 130, easing: "ease-in", fill: "forwards" },
    );
    let dropped = false;
    const commitDrop = () => {
      if (dropped) return;
      dropped = true;
      drop();
    };
    animation.finished.then(commitDrop, commitDrop);
  };

  return (
    <ContextMenuPopup className={POPUP_MOTION}>
      {bulk ? (
        /* Not `ContextMenuGroupLabel`: base-ui's label reads MenuGroupContext
           for its id and throws outside a Group. This is a plain caption. */
        <div className="px-2 py-1.5 text-xs text-muted-foreground">
          {n} events selected
        </div>
      ) : (
        <ContextMenuItem
          onClick={() => onSelect?.(event.id)}
          disabled={!onSelect}
        >
          <Pencil />
          Edit
        </ContextMenuItem>
      )}
      <ContextMenuItem onClick={duplicate}>
        <CopyPlus />
        {bulk ? `Duplicate ${n} events` : "Duplicate"}
        <Hint keys={bulk ? ["⌘", "D"] : ["⌥", "drag"]} />
      </ContextMenuItem>

      <ContextMenuSeparator />

      {/* clipboard — the system one, `text/calendar` + a plain-text summary */}
      <ContextMenuItem onClick={copy} disabled={!selection}>
        <Clipboard />
        {bulk ? `Copy ${n} events` : "Copy"}
        <Hint keys={["⌘", "C"]} />
      </ContextMenuItem>
      <ContextMenuItem onClick={cut} disabled={!selection}>
        <Scissors />
        {bulk ? `Cut ${n} events` : "Cut"}
        <Hint keys={["⌘", "X"]} />
      </ContextMenuItem>

      <ContextMenuSeparator />

      {/* colour row — hover previews on the real block, click commits.
          Enter commits whatever the arrows last previewed. ONE menuitem:
          the swatches are presentational (interactive descendants inside a
          menuitem are invalid ARIA), and the item's own label carries the
          previewed colour instead. */}
      <ContextMenuItem
        className="gap-3"
        aria-label={`Event color — ${active}`}
        onClick={() => commitColor(active)}
        onKeyDown={(e) => {
          // arrowing off the row hands the block its colour back
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            clearPreview();
            setActive(event.color);
            return;
          }
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          e.stopPropagation(); // don't let the menu treat it as submenu nav
          const i = COLOR_KEYS.indexOf(active);
          const next =
            COLOR_KEYS[
              (i + (e.key === "ArrowRight" ? 1 : COLOR_KEYS.length - 1)) %
                COLOR_KEYS.length
            ];
          preview(next);
        }}
        onMouseLeave={() => {
          clearPreview();
          setActive(event.color);
        }}
      >
        <span aria-hidden className="flex items-center gap-1.5">
          {COLOR_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              data-color-swatch={key}
              tabIndex={-1}
              onMouseEnter={() => preview(key)}
              onFocus={() => preview(key)}
              onClick={(e) => {
                e.stopPropagation(); // the item's own click would double-commit
                commitColor(key);
              }}
              className={cn(
                "size-3.5 rounded-full transition-[transform,box-shadow] duration-150 hover:scale-110",
                // tracks the *preview*, not the stored colour — the ring is
                // the answer to "which one am I looking at right now"
                active === key &&
                  "ring-2 ring-ring/40 ring-offset-2 ring-offset-popover",
              )}
              style={{ backgroundColor: EVENT_COLORS[key].solid }}
            />
          ))}
        </span>
        {selected ? <Hint keys={["1", "–", "5"]} /> : null}
      </ContextMenuItem>

      <ContextMenuSeparator />

      <ContextMenuItem onClick={copyICS}>
        <CalendarArrowDown />
        Copy as ICS
      </ContextMenuItem>

      <ContextMenuSeparator />

      <ContextMenuItem variant="destructive" onClick={remove}>
        <Trash2 />
        {bulk ? `Delete ${n} events` : "Delete"}
        <Hint keys={["⌫"]} />
      </ContextMenuItem>
    </ContextMenuPopup>
  );
}

/* ── empty-surface menu ────────────────────────────────────────────── */

const VIEW_OPTIONS: { key: KloqView; label: string; icon: typeof Columns3 }[] =
  [
    { key: "day", label: "Day", icon: CalendarDays },
    { key: 3, label: "3 days", icon: Columns3 },
    { key: "week", label: "Week", icon: CalendarRange },
    { key: "month", label: "Month", icon: CalendarDays },
    { key: "agenda", label: "Schedule", icon: CalendarRange },
  ];

export interface GridContextMenuProps extends CalendarMenuHostProps {
  slot: Extract<CalendarMenuTarget, { kind: "slot" }>;
  /** column showing today, or -1 — "Jump to now" needs one */
  todayIndex: number;
  viewSetting?: KloqView;
  onSwitchView?: (view: KloqView) => void;
}

export function GridContextMenu({
  slot,
  host,
  days,
  todayIndex,
  viewSetting,
  onSwitchView,
  onSelect,
  close,
}: GridContextMenuProps) {
  const store = useKloqStore();
  const g = useKloqSettings();
  const selection = useKloqSelection();

  /**
   * Paste HERE. The right-clicked slot is written into the same hover ref the
   * pointer normally maintains, so the paste rule needs no special case: the
   * hovered slot always wins, and this *is* the hovered slot.
   */
  const paste = () => {
    if (!selection) return;
    selection.hover.current = slot.allDay
      ? null
      : { col: slot.col, startMin: slot.startMin };
    selection.paste();
    close();
  };

  const create = () => {
    const id = newEventId();
    // where new events land — the default ACCOUNT's calendar, read off the
    // live registry rather than prop-drilled into a context menu
    const calendarId = newEventCalendarId();
    const on = calendarId ? { calendarId } : undefined;
    store.add(
      slot.allDay
        ? {
            id,
            title: "",
            ...on,
            allDay: true,
            start: dateOnlyAt({ days }, slot.col),
            // one day, exclusive end — the same +1 the projection undoes
            end: dateOnlyAfter({ days }, slot.col),
          }
        : {
            id,
            title: "",
            ...on,
            start: instantAt({ days }, slot.col, slot.startMin),
            end: instantAt({ days }, slot.col, slot.startMin + NEW_EVENT_MIN),
          },
    );
    popIn(host.current, id);
    onSelect?.(id, { isNew: true });
  };

  const jumpToNow = () => {
    const scroller = scrollParent(host.current);
    if (!scroller) return;
    const now = new Date();
    const nowPx = g.minutesToPx(now.getHours() * 60 + now.getMinutes());
    springScrollTo(scroller, nowPx - scroller.clientHeight / 2);
  };

  return (
    <ContextMenuPopup className={POPUP_MOTION}>
      <ContextMenuItem onClick={create}>
        <CalendarPlus />
        {slot.allDay ? "New all-day event here" : "New event here"}
        {slot.allDay ? null : <Hint keys={["dbl-click"]} />}
      </ContextMenuItem>

      <ContextMenuItem onClick={paste} disabled={!selection}>
        <ClipboardPaste />
        Paste
        <Hint keys={["⌘", "V"]} />
      </ContextMenuItem>

      {slot.allDay ? null : (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={jumpToNow} disabled={todayIndex < 0}>
            <LocateFixed />
            Jump to now
          </ContextMenuItem>
        </>
      )}

      {onSwitchView ? (
        <>
          <ContextMenuSeparator />
          {/* The label MUST live inside the radio group: base-ui's GroupLabel
              reads MenuGroupContext to publish its id, and throws outright
              when it can't find a <Group>/<RadioGroup> above it. */}
          <ContextMenuRadioGroup
            value={String(viewSetting)}
            onValueChange={(value) => {
              const next = VIEW_OPTIONS.find((o) => String(o.key) === value);
              if (next) onSwitchView(next.key);
              close();
            }}
          >
            <ContextMenuGroupLabel>View</ContextMenuGroupLabel>
            {VIEW_OPTIONS.map((opt) => (
              <ContextMenuRadioItem key={String(opt.key)} value={String(opt.key)}>
                <span className="flex items-center gap-2">
                  <opt.icon className="size-4 opacity-80" />
                  {opt.label}
                </span>
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        </>
      ) : null}
    </ContextMenuPopup>
  );
}
