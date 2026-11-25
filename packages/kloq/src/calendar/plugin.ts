/**
 * Plugins — how an optional piece reaches the calendar without the core
 * importing it. The core draws the time grid and nothing else; a view, the
 * event panel, ⌘K, the right-click menus and design mode each arrive as a
 * plugin in `<Kloq plugins>`.
 *
 * A plugin is a plain object and should be a module-level constant: the core
 * keys its work on the array's identity.
 */

import type { ComponentType, ReactNode, RefObject } from "react";
import type { KloqView, ViewDescriptor } from "../lib/calendar-types";
import type { CommitResult } from "../lib/drag-engine/types";
import type { Keymap } from "../lib/keymap";
import type { Lane, LaneAdapter } from "../lib/lane";
import type { PlacedOccurrence } from "../lib/projection";
import type { TimelineWindow } from "../lib/timeline-window";
import type { DayLoad } from "../lib/year-grid";
import type { KloqComponents } from "./slots";
import type { WorkingHours } from "./time-shade";

/** The views a plugin can add. Day, week and n-day are the core's own. */
export type PluginViewKind = "month" | "year" | "agenda" | "timeline";

/** Everything the core knows that a view might draw from. */
export interface KloqViewContext {
  view: ViewDescriptor;
  /** the effective view setting (`"month"`, `"agenda"`…), after any responsive collapse */
  viewSetting: KloqView;
  weekStartsOn: number;
  /** the calendar's own box is phone-width */
  narrow: boolean;
  /** day-column placements for the visible range; empty for a year or a timeline */
  events: PlacedOccurrence[];
  /** per-day load for a year view; empty otherwise */
  density: ReadonlyMap<string, DayLoad>;
  selectedId: string | null;
  /** the one event in the tab order */
  rovingId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  select: (
    id: string | null,
    opts?: { isNew?: boolean; open?: boolean; click?: boolean },
  ) => void;
  jumpToDay: (date: Date) => void;
  openMonth: (month: Date) => void;
  switchView: (view: KloqView) => void;
  moveByDays: (id: string, dayDelta: number) => CommitResult;
  workingHours: WorkingHours | false;
  keymap?: Keymap;
  announce: (message: string, politeness?: "polite" | "assertive") => void;
  /** spread into a created event so it lands on the default calendar */
  onDefaultCalendar?: { calendarId?: string };
  /** set when the host asked for a display zone */
  authoredZone?: { timeZone: string };
  /** the timeline's rows, window and lane placements; `events` is `null` in any other view */
  timeline: {
    lanes: readonly Lane[];
    adapter: LaneAdapter;
    window: TimelineWindow;
    events: PlacedOccurrence[] | null;
  };
}

export interface KloqPluginProviderProps {
  /** the calendar's root element */
  rootRef: RefObject<HTMLDivElement | null>;
  /** the host's `globalShortcuts` */
  globalShortcuts: boolean;
  children: ReactNode;
}

export interface KloqPlugin {
  /** Unique. A later plugin with the same name replaces an earlier one. */
  name: string;
  /** A view this plugin draws when the calendar is switched to its kind. */
  view?: { kind: PluginViewKind; render: (context: KloqViewContext) => ReactNode };
  /** Default components for slots; the host's `components` still win. */
  slots?: Partial<KloqComponents>;
  /** Wraps the whole calendar, outside its root element. */
  Provider?: ComponentType<KloqPluginProviderProps>;
  /** Rendered inside the root after the surface. Reads `useKloqApp()` for what it needs. */
  Overlay?: ComponentType;
}

/** Later entries win, so a host can replace a preset's plugin by name. */
export function resolvePlugins(plugins: readonly KloqPlugin[]): readonly KloqPlugin[] {
  const byName = new Map<string, KloqPlugin>();
  for (const plugin of plugins) byName.set(plugin.name, plugin);
  return byName.size === plugins.length ? plugins : [...byName.values()];
}

/** Names the core itself looks for. */
export const PLUGIN = {
  command: "command",
  shortcuts: "shortcuts",
} as const;
