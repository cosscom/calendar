"use client";

/**
 * What a plugin's overlay reads to do its job: the pieces of the calendar's
 * state that used to be passed straight to ⌘K, the shortcuts sheet and design
 * mode when the core rendered them itself.
 */

import { createContext, useContext } from "react";
import type { CalEvent, KloqView, ViewDescriptor } from "../lib/calendar-types";
import type { Keymap } from "../lib/keymap";
import type { StepDirection } from "../lib/navigation";
import type { PlacedOccurrence } from "../lib/projection";

export interface KloqApp {
  keymap?: Keymap;
  view: ViewDescriptor;
  /** the effective view setting, after any responsive collapse */
  viewSetting: KloqView;
  /** every event in the store, not just the visible ones */
  events: CalEvent[];
  /** the selection lead's placement, when there is one */
  selected: PlacedOccurrence | null;
  hasView: (view: KloqView) => boolean;
  switchView: (view: KloqView) => void;
  jumpToDay: (date: Date) => void;
  goToday: () => void;
  step: (dir: StepDirection) => void;
  quickCreate: () => void;
  /** clear the selection and restore the store's starting events */
  reset: () => void;
  /** navigate to an event, select it and open its panel */
  revealEvent: (event: CalEvent) => void;
  /** `null` when ⌘K is switched off or not installed */
  command: {
    open: boolean;
    setOpen: (open: boolean) => void;
    /** the host's allowlist of built-in command ids */
    commands?: readonly string[];
  } | null;
  shortcuts: {
    open: boolean;
    setOpen: (open: boolean) => void;
    /** the host's "Customize shortcuts…" handler */
    onCustomize?: () => void;
  };
  /** the host's `designMode` prop, resolved */
  designMode: { enabled: boolean; hint: boolean };
}

const AppContext = createContext<KloqApp | null>(null);

export const AppProvider = AppContext.Provider;

/** The running calendar, for a plugin's overlay. Throws outside `<Kloq>`. */
export function useKloqApp(): KloqApp {
  const app = useContext(AppContext);
  if (!app) throw new Error("useKloqApp must be used inside <Kloq>");
  return app;
}

/**
 * Design mode's toggle, published by its plugin so other pieces can offer it
 * (⌘K's "Toggle design mode") without importing design mode. `null` when it
 * is not installed.
 */
export const DesignModeToggleContext = createContext<(() => void) | null>(null);

export function useDesignModeToggle(): (() => void) | null {
  return useContext(DesignModeToggleContext);
}
