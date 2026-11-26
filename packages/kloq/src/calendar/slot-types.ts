/**
 * Prop contracts for the slots an optional piece fills. They live in the core
 * so `<Kloq components>` stays typed without the core importing those pieces;
 * the pieces re-export their own contract from here.
 */

import type React from "react";
import type { KloqAxis } from "../lib/axis";
import type { PlacedEvent } from "../lib/calendar-types";
import type { Lane } from "../lib/lane";
import type { PlacedOccurrence } from "../lib/projection";
import type { TimelineWindow } from "../lib/timeline-window";

export interface EventPanelProps {
  /** The selected placement; `event.id` is the placement key, `event.source.id` the store id. */
  event: PlacedOccurrence;
  /** per-column labels from the view descriptor */
  dayNamesLong: string[];
  dayNamesShort: string[];
  /** true right after drag-create; focuses the title */
  isNew: boolean;
  /** The viewer's address; enables the RSVP control and attendee-aware conflicts. */
  currentUserEmail?: string;
  getAnchor: (id: string) => HTMLElement | null;
  onClose: () => void;
  /** Escape handler; the host discards an `isNew` event. Falls back to `onClose`. */
  onCancel?: () => void;
  /** Promote to / demote from the all-day lane. Omit and the control doesn't render. */
  onToggleAllDay?: (allDay: boolean) => void;
  /** Select another placement (`id` is a placement id). Omit and the stepper doesn't render. */
  onSelectOccurrence?: (id: string, date: Date) => void;
  /** Commit a time range in minutes from the event's own start day; `endMin` > 1440 is next day. */
  onEditTime?: (startMin: number, endMin: number) => void;
}

export interface ResourceGutterProps {
  lane: Lane;
  height: number;
  width: number;
  /** a squeezed gutter: the name wraps to two lines and the sublabel moves to the tooltip */
  narrow?: boolean;
}

export interface TimelineHeaderProps {
  window: TimelineWindow;
  locale?: string;
  /** px width of the sticky resource gutter, so the ticks line up with the canvas */
  gutterWidth: number;
  /** the rows' own px↔minute axis; `<Kloq>` always passes it, a header rendered on its own may leave it out */
  axis?: KloqAxis;
}

export interface TimelineRowProps {
  lane: Lane;
  events: PlacedOccurrence[];
  axis: KloqAxis;
  /** the window `events`' `startMin`/`endMin` are measured from */
  window: TimelineWindow;
  rowHeight: number;
  barHeight: number;
  selectedId: string | null;
  /** every selected bar, when several can be; omit and `selectedId` alone decides */
  selectedIds?: ReadonlySet<string>;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onEventPointerDown?: (
    e: React.PointerEvent<HTMLElement>,
    event: PlacedEvent,
  ) => void;
  onEventActivate?: (event: PlacedEvent) => void;
  /** the one event carrying `tabIndex={0}` — see `lib/roving.ts` */
  rovingId?: string | null;
  /** the drag engine's horizontal origin; passed only on the first rendered row */
  trackRef?: React.RefObject<HTMLDivElement | null>;
}

export interface TimelineBlockProps {
  event: PlacedEvent;
  /** the window the bar's `startMin`/`endMin` are measured from (window origin, not midnight) */
  window: TimelineWindow;
  left: number;
  width: number;
  top: number;
  height: number;
  selected: boolean;
  /** part of a selection of several bars */
  multi?: boolean;
  /** roving tabindex from the owning grid; defaults to -1 (no default focus stop) */
  tabIndex?: number;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
  /** keyboard/AT activation — Enter, Space, synthesised clicks; never pointer gestures */
  onActivate?: (event: PlacedEvent) => void;
}
