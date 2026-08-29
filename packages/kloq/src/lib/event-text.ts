import { formatDate } from "./date-format";

export const eventTitle = (e: { title?: string | null }): string =>
  e.title?.trim() || "Untitled";

export const plural = (n: number, noun: string): string =>
  `${n} ${noun}${n === 1 ? "" : "s"}`;

const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
};

/** "Monday, 3 March 2026" — the accessible-name date. Cached formatter. */
export const fullDate = (d: Date, locale?: string): string =>
  formatDate(d, locale, FULL_DATE);
