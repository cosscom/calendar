"use client";

/**
 * timeline-context-menu — the right-click layer for the resource timeline.
 *
 * A sibling of `../calendar/event-context-menu.tsx`, not a reuse of it: that
 * module's slot targets are day columns (`col`/`days`), and its own
 * `duplicate()` rebuilds an instant from a day index. Neither concept exists
 * here — a timeline slot is a lane id and a window-relative minute, and every
 * placement already carries its real start/end instants, so duplicating one
 * needs no day lookup at all.
 *
 * Deliberately thinner than the day-grid's menu: `Paste` and the view-switch
 * group are OMITTED rather than stubbed. Paste's target resolution
 * (`useKloqSelection`'s `pasteTarget`/`rebaseEvents`) is day-column math that
 * never reassigns a lane, so pasting onto a track would silently drop the
 * event on its original resource instead of the one under the pointer. The
 * view-switch group needs `viewSetting`/`onSwitchView`, which the shell never
 * threads into `TimelineApp` — a separate wiring gap, not this menu's to
 * paper over.
 */

import {
  CalendarArrowDown,
  CalendarPlus,
  Clipboard,
  CopyPlus,
  Pencil,
  Scissors,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { applyPlan, deleteOccurrence } from "../lib/recurrence";
import type { PlacedOccurrence } from "../lib/projection";
import { useRecurrenceScope } from "../calendar/use-recurrence-scope";
import {
  formatInstant,
  parseInstant,
  type EventColor,
} from "../lib/calendar-types";
import { toICS } from "../lib/ics";
import { useKloqSettings } from "../calendar/settings-context";
import { cn } from "../lib/utils";
import {
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
} from "../ui/context-menu";
import { Kbd } from "../ui/kbd";
import { EVENT_COLORS } from "../calendar/event-block";
import { useKloqStore } from "../calendar/store-context";
import { useKloqSelection } from "../calendar/use-selection";
import { prefersReducedMotion } from "../lib/springs";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS, ms } from "../lib/springs";
import { createHorizontalAxis, minutesFromStart, instantAtMinute, type TimelineWindow } from "../lib/timeline-window";
import type { TimelineCreateInput } from "./use-timeline-drag";
import { DEFAULT_QUICK_ADD_MIN } from "../calendar/kloq-command";

const COLOR_KEYS = Object.keys(EVENT_COLORS) as EventColor[];

const POPUP_MOTION =
  "min-w-52 motion-safe:transition-[scale,opacity] motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-safe:data-starting-style:scale-95 motion-safe:data-starting-style:opacity-0 motion-safe:data-ending-style:scale-95 motion-safe:data-ending-style:opacity-0";

export type TimelineMenuTarget =
  | { kind: "event"; event: PlacedOccurrence }
  | { kind: "slot"; laneId: string; startMin: number };

interface TimelineContextMenuOptions {
  hostRef: React.RefObject<HTMLElement | null>;
  events: PlacedOccurrence[];
  window: TimelineWindow;
}

interface TimelineContextMenuState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  close: () => void;
  target: TimelineMenuTarget | null;
  onContextMenuCapture: (e: React.MouseEvent) => void;
}

/** The default-duration span a fresh booking gets, snapped to the window's slot unit and clamped inside it. */
export function defaultBookingSpan(
  window: TimelineWindow,
  rawStartMin: number,
): { startMin: number; endMin: number } {
  const total = minutesFromStart(window, window.end);
  const snapped = Math.round(rawStartMin / window.slotMinutes) * window.slotMinutes;
  const startMin = Math.max(0, Math.min(total - DEFAULT_QUICK_ADD_MIN, snapped));
  return { startMin, endMin: startMin + DEFAULT_QUICK_ADD_MIN };
}

/**
 * Resolve the right-click target in the capture phase, before Base UI's
 * bubble-phase trigger opens the menu — same seam as `useCalendarContextMenu`.
 *
 * A right-click that lands outside any `[data-slot="timeline-row"]` (the
 * sticky gutter, the header) resolves to no target at all: `onOpenChange`
 * then refuses to open rather than showing an empty menu.
 */
export function useTimelineContextMenu({
  hostRef,
  events,
  window,
}: TimelineContextMenuOptions): TimelineContextMenuState {
  const pending = useRef<TimelineMenuTarget | null>(null);
  const [target, setTarget] = useState<TimelineMenuTarget | null>(null);
  const [open, setOpen] = useState(false);
  const axis = useMemo(() => createHorizontalAxis(window), [window]);

  const onContextMenuCapture = (e: React.MouseEvent) => {
    pending.current = null;
    if (!hostRef.current) return;

    const node = (e.target as HTMLElement | null)?.closest?.(
      "[data-cal-event]",
    ) as HTMLElement | null;
    const id = node?.dataset.calEvent;
    if (id) {
      const event = events.find((ev) => ev.id === id);
      if (event) pending.current = { kind: "event", event };
      return;
    }

    const row = (e.target as HTMLElement | null)?.closest?.(
      '[data-slot="timeline-row"]',
    ) as HTMLElement | null;
    const laneId = row?.dataset.lane;
    if (!row || !laneId) return;

    const rect = row.getBoundingClientRect();
    const startMin = axis.clamp(axis.pxToMinutes(e.clientX - rect.left));
    pending.current = { kind: "slot", laneId, startMin };
  };

  const onOpenChange = (next: boolean) => {
    if (next && !pending.current) return;
    if (next) setTarget(pending.current);
    setOpen(next);
  };

  const close = () => setOpen(false);

  return { open, onOpenChange, close, target, onContextMenuCapture };
}

const findNode = (host: HTMLElement | null, id: string) =>
  host?.querySelector<HTMLElement>(`[data-cal-event="${CSS.escape(id)}"]`) ??
  null;

function popIn(host: HTMLElement | null, id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const node = findNode(host, id);
      if (!node || prefersReducedMotion()) return;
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

function paintColor(node: HTMLElement, from: EventColor, to: EventColor): () => void {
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
  node.querySelectorAll<HTMLElement>("span").forEach((el) => swap(el, f.bar, t.bar));
  return () => {
    for (const undo of undos) undo();
  };
}

function Hint({ keys }: { keys: string[] }) {
  return (
    <span className="ms-auto flex shrink-0 items-center gap-1 ps-4">
      {keys.map((k, i) => (
        <Kbd key={i}>{k}</Kbd>
      ))}
    </span>
  );
}

interface TimelineMenuHostProps {
  host: React.RefObject<HTMLElement | null>;
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  close: () => void;
}

interface TimelineEventContextMenuProps extends TimelineMenuHostProps {
  event: PlacedOccurrence;
  selected: boolean;
}

export function TimelineEventContextMenu({
  event,
  selected,
  host,
  onSelect,
  close,
}: TimelineEventContextMenuProps) {
  const store = useKloqStore();
  const g = useKloqSettings();
  const selection = useKloqSelection();
  const askScope = useRecurrenceScope();
  const restore = useRef<(() => void) | null>(null);
  const [active, setActive] = useState<EventColor>(event.color);
  const [forId, setForId] = useState(event.id);
  if (forId !== event.id) {
    setForId(event.id);
    setActive(event.color);
  }

  const bulk =
    selection && selection.count > 1 && selection.has(event.id) ? selection : null;
  const n = bulk?.count ?? 0;

  const clearPreview = () => {
    restore.current?.();
    restore.current = null;
  };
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

  const readOnly = !bulk && event.readOnly === true;

  const commitColor = (color: EventColor) => {
    if (readOnly) return close();
    restore.current = null;
    if (bulk) bulk.recolor(color);
    else if (color !== event.color) store.update(event.source.id, { color });
    close();
  };

  // Lane-appropriate duplicate: the source already carries its real instants
  // and its own lane assignment, so the copy needs no day/column lookup at
  // all — just shift by its own duration, landing right after the original
  // on the same lane.
  const duplicate = () => {
    if (bulk) {
      bulk.duplicate();
      close();
      return;
    }
    const id = g.makeId();
    const src = event.source;
    const detach = src.rrule
      ? { rrule: undefined, exdates: undefined, recurrenceId: undefined }
      : {};
    const durationMs = parseInstant(event.end) - parseInstant(event.start);
    const startMs = parseInstant(event.end);
    store.add({
      ...src,
      id,
      start: formatInstant(new Date(startMs)),
      end: formatInstant(new Date(startMs + durationMs)),
      ...detach,
    });
    popIn(host.current, id);
    onSelect?.(id);
    close();
  };

  const copyICS = () => {
    const ics = toICS(event);
    void navigator.clipboard?.writeText(ics).catch(() => {});
  };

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
    if (readOnly) return close();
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

    const occurrence = event.occurrence;
    if (occurrence && askScope) {
      const master = event.source;
      close();
      void askScope({ action: "delete", event: master, occurrence }).then((scope) => {
        if (!scope) return;
        if (selected) onSelect?.(null);
        applyPlan(store, deleteOccurrence(master, occurrence, scope));
      });
      return;
    }

    if (!node || prefersReducedMotion()) {
      drop();
      return;
    }
    const animation = node.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "scale(0.96)" },
      ],
      { duration: ms(130), easing: "ease-in", fill: "forwards" },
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
        <div className="px-2 py-1.5 text-xs text-muted-foreground">
          {n} events selected
        </div>
      ) : (
        <ContextMenuItem onClick={() => onSelect?.(event.id)} disabled={!onSelect}>
          <Pencil />
          Edit
        </ContextMenuItem>
      )}
      <ContextMenuItem onClick={duplicate}>
        <CopyPlus />
        {bulk ? `Duplicate ${n} events` : "Duplicate"}
        {bulk ? <Hint keys={["⌘", "D"]} /> : null}
      </ContextMenuItem>

      <ContextMenuSeparator />

      <ContextMenuItem onClick={copy} disabled={!selection}>
        <Clipboard />
        {bulk ? `Copy ${n} events` : "Copy"}
        <Hint keys={["⌘", "C"]} />
      </ContextMenuItem>
      <ContextMenuItem onClick={cut} disabled={!selection || readOnly}>
        <Scissors />
        {bulk ? `Cut ${n} events` : "Cut"}
        <Hint keys={["⌘", "X"]} />
      </ContextMenuItem>

      <ContextMenuSeparator />

      <ContextMenuItem
        className="gap-3"
        aria-label={`Event color — ${active}`}
        disabled={readOnly}
        onClick={() => commitColor(active)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            clearPreview();
            setActive(event.color);
            return;
          }
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          e.stopPropagation();
          const i = COLOR_KEYS.indexOf(active);
          const next =
            COLOR_KEYS[(i + (e.key === "ArrowRight" ? 1 : COLOR_KEYS.length - 1)) % COLOR_KEYS.length];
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
                e.stopPropagation();
                commitColor(key);
              }}
              className={cn(
                "size-3.5 rounded-full transition-[transform,box-shadow] duration-150 hover:scale-110",
                active === key && "ring-2 ring-ring/40 ring-offset-2 ring-offset-popover",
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

      <ContextMenuItem variant="destructive" onClick={remove} disabled={readOnly}>
        <Trash2 />
        {bulk ? `Delete ${n} events` : "Delete"}
        <Hint keys={["⌫"]} />
      </ContextMenuItem>
    </ContextMenuPopup>
  );
}

interface TimelineSlotContextMenuProps extends TimelineMenuHostProps {
  slot: Extract<TimelineMenuTarget, { kind: "slot" }>;
  window: TimelineWindow;
  commitCreate: (input: TimelineCreateInput) => string;
}

export function TimelineSlotContextMenu({
  slot,
  window,
  commitCreate,
  host,
  onSelect,
  close,
}: TimelineSlotContextMenuProps) {
  const create = () => {
    const { startMin, endMin } = defaultBookingSpan(window, slot.startMin);
    const start = instantAtMinute(window, startMin);
    const end = instantAtMinute(window, endMin);
    const id = commitCreate({ laneId: slot.laneId, startMin, endMin, start, end });
    popIn(host.current, id);
    onSelect?.(id, { isNew: true });
    close();
  };

  return (
    <ContextMenuPopup className={POPUP_MOTION}>
      <ContextMenuItem onClick={create}>
        <CalendarPlus />
        New booking here
        <Hint keys={["dbl-click"]} />
      </ContextMenuItem>
    </ContextMenuPopup>
  );
}
