"use client";

/** The calendar's live view state and navigation actions, as `useKloq()` hands them out. */

import { createContext, useContext } from "react";
import type { KloqView, ViewDescriptor } from "../lib/calendar-types";
import type { StepDirection } from "../lib/navigation";
import type { Keymap } from "../lib/keymap";

export interface KloqChrome {
  /** the resolved EFFECTIVE view (a narrow box may force day view) */
  view: ViewDescriptor;
  /** the effective view SETTING (`"week"`, `3`, `"month"`…), not the shape */
  viewSetting: KloqView;
  /** true when a narrow box is overriding the consumer's view */
  collapsed?: boolean;
  /** true below the narrow breakpoint (phone width); `undefined` until the box has been measured */
  narrow?: boolean;
  /**
   * False on the server and during hydration when the calendar was given no `date`/`defaultDate`
   * plus `locale` to render from: `date` and `view` are placeholders until it turns true.
   */
  ready?: boolean;
  /** true when the host passed `lanes` and the timeline is installed, so a Timeline view exists to switch to */
  timeline?: boolean;
  /** whether a view can be drawn at all: the time grids always, the rest when their piece is installed */
  hasView: (view: KloqView) => boolean;
  /** whether a view fits the box at its current width */
  fits?: (view: KloqView) => boolean;
  /** anchor date the view is resolved around */
  date: Date;
  /** true when today is inside the visible range */
  atToday: boolean;
  /** direction of the last range step, for directional animation */
  lastStep: StepDirection | null;
  /** step the range by one of the current view's units */
  step: (dir: StepDirection) => void;
  /** move the range back onto today */
  goToday: () => void;
  /** request a view change (reports through `onViewChange`) */
  switchView: (view: KloqView) => void;
  /** move the anchor date and switch to the day view */
  jumpToDay: (date: Date) => void;
  /** move the anchor date, leaving the view alone */
  goToDate: (date: Date) => void;
  reset: () => void;
  /** toggle ⌘K; a no-op under `commandPalette: false` */
  openCommand: () => void;
  openShortcuts: () => void;
  /** keymap overrides, so advertised keys show the live binding */
  keymap?: Keymap;
}

const ChromeContext = createContext<KloqChrome | null>(null);

export const ChromeProvider = ChromeContext.Provider;

/** The calendar's live view state and navigation actions. Throws outside `<Kloq>`. */
export function useKloq(): KloqChrome {
  const chrome = useContext(ChromeContext);
  if (!chrome)
    throw new Error("useKloq must be used inside <Kloq> (as a child of it)");
  return chrome;
}
