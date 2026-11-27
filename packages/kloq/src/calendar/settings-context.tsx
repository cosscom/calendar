"use client";

/** The resolved `KloqSettings`, shared by context; the drag engine reads it from its options ref instead. */

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createSettings, DEFAULT_SETTINGS, type KloqSettings } from "../lib/calendar-config";
import type { KloqMessages, KloqTranslator } from "../lib/i18n";

const SettingsContext = createContext<KloqSettings>(DEFAULT_SETTINGS);

export const SettingsProvider = SettingsContext.Provider;

/** The active geometry + formatting settings. */
export function useKloqSettings(): KloqSettings {
  return useContext(SettingsContext);
}

export interface KloqLocaleProps {
  /** BCP 47 tag for dates, times, numbers and plural rules. */
  locale?: string;
  /** Overrides for the calendar's strings. Pass a stable object. */
  messages?: KloqMessages;
  /** Your i18n library's own lookup. Pass a stable function. */
  t?: KloqTranslator;
  /** Force a 12- or 24-hour clock; omit and the locale decides. */
  hour12?: boolean;
  children: ReactNode;
}

/**
 * Language for a piece rendered outside `<Kloq>` — a `SettingsDialog` or a
 * `CalendarList` in your own sidebar. Inside `<Kloq>` they follow its
 * `locale`, `messages` and `t` and need none of this.
 */
export function KloqLocale({ locale, messages, t, hour12, children }: KloqLocaleProps) {
  const settings = useMemo(
    () => createSettings({ locale, messages, t, hour12 }),
    [locale, messages, t, hour12],
  );
  return <SettingsProvider value={settings}>{children}</SettingsProvider>;
}
