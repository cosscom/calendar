"use client";

/**
 * Component slots — every visual piece of the calendar can be swapped via
 * <Chrono components={{ ... }}>. The engine, grid math, and craft-bus stay
 * fixed; overrides plug into them through these contracts.
 *
 * Every contract documents the data-attributes and imperative hooks the
 * drag engine requires. Skip them and the physics break — honor them and a
 * custom component inherits the full interaction model for free.
 *
 * Engine contract summary:
 *  - EventBlock root:  data-cal-event={id}, registerNode(id, node),
 *    onPointerDown forwarding, a [data-slot="event-time"] text node for live
 *    label updates, [data-resize-edge="start" | "end"] resize zones.
 *  - AllDayChip root:  data-cal-event={id}, registerNode + pointerdown
 *    forwarding, [data-lane-edge="left" | "right"] resize zones.
 *  - TimeGutter: position labels with the provided minutesToPx — never a
 *    re-derived scale.
 */

import { createContext, useContext } from "react";
import type { ComponentType } from "react";
import { AllDayChip, type AllDayChipProps } from "./all-day-chip";
import { DayHeader, type DayHeaderProps } from "./day-header";
import { EventBlock, type EventBlockProps } from "./event-block";
import { EventPanel, type EventPanelProps } from "./event-panel";
import { NowIndicator, type NowIndicatorProps } from "./now-indicator";
import { TimeGutter, type TimeGutterProps } from "./time-gutter";

export type {
  AllDayChipProps,
  DayHeaderProps,
  EventBlockProps,
  EventPanelProps,
  NowIndicatorProps,
  TimeGutterProps,
};

export interface ChronoComponents {
  EventBlock: ComponentType<EventBlockProps>;
  AllDayChip: ComponentType<AllDayChipProps>;
  EventPanel: ComponentType<EventPanelProps>;
  TimeGutter: ComponentType<TimeGutterProps>;
  DayHeader: ComponentType<DayHeaderProps>;
  NowIndicator: ComponentType<NowIndicatorProps>;
}

export const DEFAULT_COMPONENTS: ChronoComponents = {
  EventBlock,
  AllDayChip,
  EventPanel,
  TimeGutter,
  DayHeader,
  NowIndicator,
};

const SlotsContext = createContext<ChronoComponents>(DEFAULT_COMPONENTS);

export const SlotsProvider = SlotsContext.Provider;

/** Resolved slot map — defaults merged with any overrides. */
export function useSlots(): ChronoComponents {
  return useContext(SlotsContext);
}
