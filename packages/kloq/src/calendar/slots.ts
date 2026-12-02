"use client";

/**
 * Component slots — every visual piece of the calendar can be swapped via
 * <Kloq components={{ ... }}>. The engine, grid math, and craft-bus stay
 * fixed; overrides plug into them through these contracts.
 *
 * Every contract documents the data-attributes and imperative hooks the
 * drag engine requires. Skip them and the physics break — honor them and a
 * custom component inherits the full interaction model for free.
 *
 * The core ships defaults for its own slots only. The rest are filled by the
 * piece that draws them (the event panel, the timeline), which registers its
 * components through a plugin; without that piece the slot is simply empty.
 *
 * Engine contract summary:
 *  - EventBlock root:  data-cal-event={id}, registerNode(id, node),
 *    onPointerDown forwarding, a [data-slot="event-time"] text node for live
 *    label updates, [data-resize-edge="start" | "end"] resize zones.
 *  - AllDayChip root:  data-cal-event={id}, registerNode + pointerdown
 *    forwarding, [data-lane-edge="left" | "right"] resize zones.
 *  - TimeGutter: position labels with the provided minutesToPx — never a
 *    re-derived scale.
 *  - MenuHost: render the `render` element itself as the surface — the drag
 *    engine measures against it (see `menu-host.tsx`).
 *  - JumpToNow, Tooltip: presentation only, no engine hooks.
 *  - Scroller: render the `render` element itself as the element that scrolls —
 *    the engine scrolls, measures and listens through it (see `scroller.tsx`).
 *  - SlotPreview: stay pointer-transparent (`pointer-events: none`, which the
 *    provided `style` carries) — it sits over the time a click is about to land on.
 *  - TimelineBlock root: data-cal-event={id}, registerNode(id, node),
 *    onPointerDown forwarding, a [data-slot="event-time"] text node, and
 *    [data-resize-edge="start" | "end"] resize zones — the timeline's own
 *    bar, mirroring EventBlock's contract exactly (see `../timeline/timeline-block.tsx`).
 *  - ResourceGutter: the sticky row label beside `TimelineRow`; no engine hooks.
 *  - TimelineHeader: the tick strip above the rows; no engine hooks.
 *  - TimelineRow: one lane's strip of canvas — the drag engine's horizontal
 *    origin is read off its own root (`use-timeline-drag.ts`'s `trackRef`),
 *    so an override must keep that root as the outermost positioned element.
 */

import { createContext, useContext } from "react";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { AllDayChip, type AllDayChipProps } from "./all-day-chip";
import { DayHeader, type DayHeaderProps } from "./day-header";
import { EventBlock, type EventBlockProps } from "./event-block";
import { JumpToNow, type JumpToNowProps } from "./jump-to-now";
import { PlainMenuHost, type MenuHostProps } from "./menu-host";
import { NowIndicator, type NowIndicatorProps } from "./now-indicator";
import { PlainScroller, type ScrollerProps } from "./scroller";
import { NoSlotPreview, type SlotPreviewProps } from "./slot-preview";
import { TimeGutter, type TimeGutterProps } from "./time-gutter";
import type {
  EventPanelProps,
  ResourceGutterProps,
  TimelineBlockProps,
  TimelineHeaderProps,
  TimelineRowProps,
} from "./slot-types";

export type {
  AllDayChipProps,
  DayHeaderProps,
  EventBlockProps,
  EventPanelProps,
  JumpToNowProps,
  MenuHostProps,
  NowIndicatorProps,
  ScrollerProps,
  SlotPreviewProps,
  TimeGutterProps,
  ResourceGutterProps,
  TimelineHeaderProps,
  TimelineRowProps,
  TimelineBlockProps,
};

export interface TooltipSlotProps {
  /** what the tip says */
  label: ReactNode;
  /** the one element the tip describes */
  children: ReactElement;
}

/** The slots the core draws itself. */
export interface KloqCoreComponents {
  EventBlock: ComponentType<EventBlockProps>;
  AllDayChip: ComponentType<AllDayChipProps>;
  TimeGutter: ComponentType<TimeGutterProps>;
  DayHeader: ComponentType<DayHeaderProps>;
  NowIndicator: ComponentType<NowIndicatorProps>;
  /** The pill that scrolls the grid back to the now-line. */
  JumpToNow: ComponentType<JumpToNowProps>;
  /** A hover/focus tip on one of the core's own controls. The default shows none. */
  Tooltip: ComponentType<TooltipSlotProps>;
  /** Wraps a grid surface so a right-click menu can open on it. The default opens none. */
  MenuHost: ComponentType<MenuHostProps>;
  /** The box the time grid scrolls in. The default scrolls natively, with the browser's scrollbar. */
  Scroller: ComponentType<ScrollerProps>;
  /** The slot a click would report, under a resting mouse or pen. The default draws none. */
  SlotPreview: ComponentType<SlotPreviewProps>;
}

/** The slots an optional piece fills. */
export interface KloqOptionalComponents {
  EventPanel: ComponentType<EventPanelProps>;
  ResourceGutter: ComponentType<ResourceGutterProps>;
  TimelineHeader: ComponentType<TimelineHeaderProps>;
  TimelineRow: ComponentType<TimelineRowProps>;
  TimelineBlock: ComponentType<TimelineBlockProps>;
}

/** Every slot. `<Kloq components>` takes any subset. */
export type KloqComponents = KloqCoreComponents & KloqOptionalComponents;

/** What is actually mounted: the core's slots, plus whichever optional ones a plugin or the host supplied. */
export type KloqSlots = KloqCoreComponents & Partial<KloqOptionalComponents>;

function PlainTooltip({ children }: TooltipSlotProps) {
  return children;
}

export const CORE_COMPONENTS: KloqCoreComponents = {
  EventBlock,
  AllDayChip,
  TimeGutter,
  DayHeader,
  NowIndicator,
  JumpToNow,
  Tooltip: PlainTooltip,
  MenuHost: PlainMenuHost,
  Scroller: PlainScroller,
  SlotPreview: NoSlotPreview,
};

const SlotsContext = createContext<KloqSlots>(CORE_COMPONENTS);

export const SlotsProvider = SlotsContext.Provider;

/** Resolved slot map — core defaults, then plugin slots, then the host's overrides. */
export function useSlots(): KloqSlots {
  return useContext(SlotsContext);
}
