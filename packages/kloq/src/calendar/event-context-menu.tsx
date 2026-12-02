"use client";

/**
 * event-context-menu — the right-click layer: the `MenuHost` that opens a menu
 * on a grid's surface, plus the event menu and the empty-surface menu it shows.
 */

import { CalendarPlus, ClipboardPaste, LocateFixed } from "lucide-react";
import { useRef, useState } from "react";
import type React from "react";
import { newEventCalendarId } from "../lib/calendar-sources";
import type { PlacedOccurrence } from "../lib/projection";
import {
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  instantPlus,
  wallMinutesBetween,
  type KloqView,
  type PlacedEvent,
} from "../lib/calendar-types";
import { useKloqSettings } from "./settings-context";
import {
  ContextMenu,
  ContextMenuGroupLabel,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "../ui/context-menu";
import type { CalendarMenuTarget, MenuHostProps } from "./menu-host";
import { useKloqStore } from "./store-context";
import { useKloqSelection } from "./use-selection";
import { prefersReducedMotion } from "../lib/springs";
import {
  EventMenuItems,
  Hint,
  popIn,
  POPUP_MOTION,
} from "./context-menu-shared";
import { VIEW_META, viewLabel } from "./view-meta";
import { clamp } from "../lib/date-math";

function springScrollTo(scroller: HTMLElement, target: number) {
  const to = clamp(target, 0, scroller.scrollHeight - scroller.clientHeight);
  if (prefersReducedMotion()) {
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

interface CalendarMenuHostProps {
  host: React.RefObject<HTMLElement | null>;
  /** Real date per visible column (`view.days`); see `fallbackDays`. */
  days: Date[];
  /** Select an event (opens the panel); `isNew` marks a draft Escape discards. */
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  close: () => void;
}


interface EventContextMenuProps extends CalendarMenuHostProps {
  event: PlacedEvent;
  /** Whether this is the selected event (the 1–5 colour hints only apply then). */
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

  const duplicate = () => {
    const id = g.makeId();
    const src = event.source;
    // duplicating one occurrence copies that occurrence, not the series
    const detach = src.rrule
      ? { rrule: undefined, exdates: undefined, recurrenceId: undefined }
      : {};
    if (src.allDay) {
      store.add({ ...src, id, ...detach });
    } else if (event.segment.n > 1) {
      // a cross-midnight block is one day's slice; copy the occurrence's own instants
      const own = event as Partial<PlacedOccurrence>;
      store.add({
        ...src,
        id,
        start: own.start ?? src.start,
        end: own.end ?? src.end,
        ...detach,
      });
    } else {
      // wall-clock duration, never elapsed ms
      const duration = wallMinutesBetween(src.start, src.end);
      // directly under the original, or on top if the day has no room below
      const startMin =
        event.endMin + duration <= g.dayEndMin ? event.endMin : event.startMin;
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

  return (
    <ContextMenuPopup className={POPUP_MOTION}>
      <EventMenuItems
        event={event}
        selected={selected}
        host={host}
        onSelect={onSelect}
        close={close}
        onDuplicate={duplicate}
        duplicateHint={["⌥", "drag"]}
      />
    </ContextMenuPopup>
  );
}

interface GridContextMenuProps extends CalendarMenuHostProps {
  slot: Extract<CalendarMenuTarget, { kind: "slot" }>;
  /** Column showing today, or -1. */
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

  // Write the right-clicked slot into the hover ref so paste's hovered-slot rule applies.
  const paste = () => {
    if (!selection) return;
    selection.hover.current = slot.allDay
      ? null
      : { col: slot.col, startMin: slot.startMin };
    selection.paste();
    close();
  };

  const create = () => {
    const id = g.makeId();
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
            // one day, exclusive end
            end: dateOnlyAfter({ days }, slot.col),
          }
        : {
            id,
            title: "",
            ...on,
            start: instantAt({ days }, slot.col, slot.startMin),
            // the double-click quick-create length
            end: instantAt({ days }, slot.col, slot.startMin + g.defaultEventMinutes),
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
      {g.creatable ? (
        <>
          <ContextMenuItem onClick={create}>
            <CalendarPlus />
            {slot.allDay ? g.t("menu_new_all_day_event") : g.t("menu_new_event")}
            {slot.allDay ? null : <Hint keys={["dbl-click"]} />}
          </ContextMenuItem>

          <ContextMenuItem onClick={paste} disabled={!selection}>
            <ClipboardPaste />
            {g.t("menu_paste")}
            <Hint keys={["⌘", "V"]} />
          </ContextMenuItem>
        </>
      ) : null}

      {slot.allDay ? null : (
        <>
          {g.creatable ? <ContextMenuSeparator /> : null}
          <ContextMenuItem onClick={jumpToNow} disabled={todayIndex < 0}>
            <LocateFixed />
            {g.t("menu_jump_to_now")}
          </ContextMenuItem>
        </>
      )}

      {onSwitchView ? (
        <>
          <ContextMenuSeparator />
          {/* Label must live inside the radio group: base-ui's GroupLabel throws outside one. */}
          <ContextMenuRadioGroup
            value={String(viewSetting)}
            onValueChange={(value) => {
              const next = VIEW_META.find((o) => String(o.key) === value);
              if (next) onSwitchView(next.key);
              close();
            }}
          >
            <ContextMenuGroupLabel>{g.t("menu_view")}</ContextMenuGroupLabel>
            {VIEW_META.map((opt) => (
              <ContextMenuRadioItem key={String(opt.key)} value={String(opt.key)}>
                <span className="flex items-center gap-2">
                  <opt.icon className="size-4 opacity-80" />
                  {viewLabel(opt.key, g.t)}
                </span>
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        </>
      ) : null}
    </ContextMenuPopup>
  );
}

/**
 * The `MenuHost` slot with a menu on it. The target is resolved in the capture
 * phase, before Base UI's bubble-phase trigger opens the menu; a ref carries it
 * across that gap.
 */
export function CalendarMenuHost({
  render,
  children,
  resolveTarget,
  host,
  days,
  todayIndex,
  isSelected,
  viewSetting,
  onSwitchView,
  onSelect,
}: MenuHostProps) {
  const g = useKloqSettings();
  const pending = useRef<CalendarMenuTarget | null>(null);
  const [target, setTarget] = useState<CalendarMenuTarget | null>(null);
  const [open, setOpen] = useState(false);
  // with nothing creatable, an all-day slot's menu is its view switcher or nothing
  const hasItems = (t: CalendarMenuTarget | null) =>
    t?.kind !== "slot" || g.creatable || !t.allDay || Boolean(onSwitchView);

  const onOpenChange = (next: boolean) => {
    if (next && !pending.current) return;
    if (next) setTarget(pending.current);
    setOpen(next);
  };
  const close = () => setOpen(false);

  return (
    <ContextMenu open={open} onOpenChange={onOpenChange}>
      <ContextMenuTrigger
        onContextMenuCapture={(e) => {
          const at = resolveTarget(e);
          pending.current = hasItems(at) ? at : null;
        }}
        render={render}
      >
        {children}
      </ContextMenuTrigger>

      {target?.kind === "event" ? (
        <EventContextMenu
          event={target.event}
          selected={isSelected(target.event)}
          host={host}
          days={days}
          onSelect={onSelect}
          close={close}
        />
      ) : target ? (
        <GridContextMenu
          slot={target}
          host={host}
          days={days}
          todayIndex={todayIndex}
          viewSetting={viewSetting}
          onSwitchView={onSwitchView}
          onSelect={onSelect}
          close={close}
        />
      ) : null}
    </ContextMenu>
  );
}
