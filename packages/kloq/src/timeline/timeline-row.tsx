"use client";

/** timeline-row — one lane's strip of canvas, with its bars stacked into sub-rows. */

import { useMemo, useState } from "react";
import type React from "react";
import type { KloqAxis } from "../lib/axis";
import type { PlacedEvent } from "../lib/calendar-types";
import type { Lane } from "../lib/lane";
import { layoutLane, maxSubRows } from "../lib/timeline-layout";
import type { PlacedOccurrence } from "../lib/projection";
import { useSlots } from "../calendar/slots";
import { useKloqSettings } from "../calendar/settings-context";
import type { WorkingHours } from "../calendar/time-shade";
import { ticksOf, type TimelineWindow } from "../lib/timeline-window";
import { DEFAULT_WORKING_HOURS, offHoursBands } from "./timeline-shade";
import { rovingTab } from "../lib/roving";
import { cn } from "../lib/utils";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { EVENT_COLORS } from "../lib/event-palette";
import { eventTitle, plural } from "../lib/event-text";

export interface TimelineRowProps {
  lane: Lane;
  events: PlacedOccurrence[];
  axis: KloqAxis;
  /** the window `events`' `startMin`/`endMin` are measured from — needed to draw ticks, shading, and to format bar times */
  window: TimelineWindow;
  rowHeight: number;
  barHeight: number;
  selectedId: string | null;
  /** false = no working-hours tint, mirroring `WeekGrid`'s `workingHours` prop */
  workingHours?: WorkingHours | false;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onEventPointerDown?: (
    e: React.PointerEvent<HTMLElement>,
    event: PlacedEvent,
  ) => void;
  onEventActivate?: (event: PlacedEvent) => void;
  /** the one event carrying `tabIndex={0}` — see `lib/roving.ts` */
  rovingId?: string | null;
  /**
   * the drag engine's horizontal origin (`TimelineDragOpts.trackRef`) — every
   * row's own left edge lines up with every other's (a fixed-width gutter
   * precedes each one), so any one row can stand in for "the track". Passed
   * only on the first rendered row.
   */
  trackRef?: React.RefObject<HTMLDivElement | null>;
}

export function TimelineRow({
  lane,
  events,
  axis,
  window,
  rowHeight,
  barHeight,
  selectedId,
  workingHours = DEFAULT_WORKING_HOURS,
  registerNode,
  onEventPointerDown,
  onEventActivate,
  rovingId,
  trackRef,
}: TimelineRowProps) {
  const C = useSlots();
  const g = useKloqSettings();
  const height = lane.height ?? rowHeight;
  const cap = maxSubRows(lane, rowHeight, barHeight);
  const layout = useMemo(() => layoutLane(events, cap), [events, cap]);
  const hiddenEvents = useMemo(
    () => events.filter((e) => layout.get(e.id)?.hidden),
    [events, layout],
  );

  const ticks = useMemo(() => ticksOf(window, g.locale), [window, g.locale]);
  const bands = useMemo(
    () => (workingHours ? offHoursBands(window, workingHours) : []),
    [window, workingHours],
  );

  return (
    <div
      ref={trackRef}
      className="relative border-b border-border"
      style={{ width: axis.extentPx, height }}
      data-slot="timeline-row"
      data-lane={lane.id}
    >
      {/* working-hours tint, drawn beneath the tick grid and every bar */}
      {bands.map((b) => (
        <div
          key={`${b.startMin}:${b.endMin}`}
          aria-hidden
          className="cal-offhours pointer-events-none absolute inset-y-0 z-0"
          style={{ left: axis.toPx(b.startMin), width: axis.toPx(b.endMin) - axis.toPx(b.startMin) }}
        />
      ))}

      {/* tick grid — same major/minor weight distinction as the header */}
      {ticks.map((tick) => (
        <div
          key={tick.min}
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-0 z-0 border-l",
            tick.major ? "border-border" : "border-border/40",
          )}
          style={{ left: axis.toPx(tick.min) }}
        />
      ))}

      {events.map((event) => {
        const slot = layout.get(event.id);
        if (!slot || slot.hidden) return null;
        return (
          <C.TimelineBlock
            key={event.id}
            event={event}
            window={window}
            left={axis.toPx(event.startMin)}
            width={Math.max(2, axis.durationToPx(event.endMin - event.startMin))}
            top={slot.row * barHeight}
            height={barHeight - 2}
            selected={event.id === selectedId}
            tabIndex={rovingTab(rovingId, event.id)}
            registerNode={registerNode}
            onPointerDown={onEventPointerDown}
            onActivate={onEventActivate}
          />
        );
      })}
      {hiddenEvents.length > 0 ? (
        <TimelineMoreButton hidden={hiddenEvents} onSelect={onEventActivate} />
      ) : null}
    </div>
  );
}

/**
 * The lane's overflow control — same treatment as `all-day-lane.tsx`'s own
 * `LaneMoreButton` (itself "the same treatment as the month view's"): a real
 * `data-cal-more` trigger with an accessible name, not a bare count, that
 * opens a popover listing what the cap hid.
 */
function TimelineMoreButton({
  hidden,
  onSelect,
}: {
  hidden: PlacedOccurrence[];
  onSelect?: (event: PlacedEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const n = hidden.length;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-cal-more
        className="absolute right-1 bottom-1 z-20 cursor-pointer rounded-[4px] px-1 text-[11px] leading-none text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
        aria-label={`Show ${plural(n, "more booking")}`}
      >
        +{n} more
      </PopoverTrigger>
      <PopoverPopup className="w-56" side="top" align="end">
        <div className="flex flex-col gap-1">
          <div className="px-1 pb-1 text-xs font-medium text-muted-foreground">
            {plural(n, "more booking")}
          </div>
          {hidden.map((event) => {
            const c = EVENT_COLORS[event.color];
            return (
              <button
                key={event.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSelect?.(event);
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", c.bar)} />
                <span className="truncate font-medium">{eventTitle(event)}</span>
              </button>
            );
          })}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
