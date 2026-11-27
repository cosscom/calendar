import { formatDate } from "./date-format";
import { EN_T, type KloqTranslate } from "./i18n";

export const eventTitle = (
  e: { title?: string | null },
  t: KloqTranslate = EN_T,
): string => e.title?.trim() || t("event_untitled");

/** English only — `"3 events"` by adding an `s`. Translated code calls `t.n()` on a plural key instead. */
export const plural = (n: number, noun: string): string =>
  `${n} ${noun}${n === 1 ? "" : "s"}`;

const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
};

/** "Monday, 3 March 2026". */
export const fullDate = (d: Date, locale?: string): string =>
  formatDate(d, locale, FULL_DATE);

/** Compact duration: 30min, 1h, 1h 30min. */
export function formatDuration(minutes: number, t: KloqTranslate = EN_T): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return t("duration_minutes", { minutes: rest });
  return rest === 0
    ? t("duration_hours", { hours: h })
    : t("duration_hours_minutes", { hours: h, minutes: rest });
}
