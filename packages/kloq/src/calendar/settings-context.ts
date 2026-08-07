"use client";

/**
 * The resolved configuration, shared by context.
 *
 * `<Kloq>` builds a `KloqSettings` once per render (a `useMemo` over the
 * individual config props) and provides it here; the grid, gutter, lane,
 * month/agenda views and every slot read it with `useKloqSettings()`. There
 * is deliberately no prop-drilling: a host swapping in a custom `TimeGutter`
 * or `EventBlock` gets the same geometry the engine is using without being
 * handed it.
 *
 * The default value is `DEFAULT_SETTINGS` — the historical constants — so a
 * slot component rendered outside a `<Kloq>` (a story, a unit test) still
 * measures the same as it always did.
 *
 * The drag engine does NOT use this hook. It reads the same object out of its
 * options ref so a frame never touches React.
 */

import { createContext, useContext } from "react";
import { DEFAULT_SETTINGS, type KloqSettings } from "../lib/calendar-config";

const SettingsContext = createContext<KloqSettings>(DEFAULT_SETTINGS);

export const SettingsProvider = SettingsContext.Provider;

/** The active geometry + formatting settings. */
export function useKloqSettings(): KloqSettings {
  return useContext(SettingsContext);
}
