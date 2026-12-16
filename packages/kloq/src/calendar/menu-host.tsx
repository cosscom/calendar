"use client";

/**
 * menu-host — the seam the right-click layer plugs into. A grid wraps its
 * surface in the `MenuHost` slot and says what is under the pointer; the
 * default host renders that surface untouched, and the context-menus piece
 * swaps in one that opens a menu on it.
 */

import { cloneElement } from "react";
import type React from "react";
import type { KloqSettings } from "../lib/calendar-config";
import type { KloqView, PlacedEvent } from "../lib/calendar-types";
import { gridCellAt } from "./grid-slot";

export type CalendarMenuTarget =
  | { kind: "event"; event: PlacedEvent }
  | { kind: "slot"; col: number; startMin: number; allDay: boolean };

export interface MenuHostProps {
  /**
   * The element right-clicks land on, without its children. A host must render
   * exactly this element: the drag engine measures against it.
   */
  render: React.ReactElement;
  children?: React.ReactNode;
  /** What is under the pointer, or `null` for nothing. Called in the capture phase of `contextmenu`. */
  resolveTarget: (e: React.MouseEvent) => CalendarMenuTarget | null;
  /** The element the event blocks render in. */
  host: React.RefObject<HTMLElement | null>;
  /** The date of each column a slot target can name. */
  days: Date[];
  /** Today's column, or -1 when the surface has no hour axis to jump along. */
  todayIndex: number;
  isSelected: (event: PlacedEvent) => boolean;
  viewSetting?: KloqView;
  onSwitchView?: (view: KloqView) => void;
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
}

/** The default host: the surface as it was handed in, and no menu. */
export function PlainMenuHost({ render, children }: MenuHostProps) {
  return cloneElement(render, undefined, children);
}

/**
 * Fallback column dates for a host that doesn't pass `days`: anchored on
 * today's column, else the Monday-start week containing today.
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

interface GridTargetOptions {
  host: HTMLElement | null;
  events: PlacedEvent[];
  dayCount: number;
  /** Lane hosts have no time axis: every slot is all-day. */
  allDay?: boolean;
  settings: KloqSettings;
}

/** The event under the pointer, else the column and snap cell of the empty slot. */
export function gridMenuTarget(
  e: React.MouseEvent,
  { host, events, dayCount, allDay = false, settings: g }: GridTargetOptions,
): CalendarMenuTarget | null {
  if (!host) return null;

  const node = (e.target as HTMLElement | null)?.closest?.(
    "[data-cal-event]",
  ) as HTMLElement | null;
  const id = node?.dataset.calEvent;
  if (id) {
    const event = events.find((ev) => ev.id === id);
    return event ? { kind: "event", event } : null;
  }

  const { col, startMin } = gridCellAt(host.getBoundingClientRect(), e, dayCount, g);
  return allDay
    ? { kind: "slot", col, startMin: 0, allDay: true }
    : { kind: "slot", col, startMin, allDay: false };
}
