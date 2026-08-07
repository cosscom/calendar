/**
 * event-search — find an event anywhere in the store, not just on screen.
 *
 * This only became possible when `CalEvent` started carrying real instants:
 * a week-relative event had nothing to navigate *to*. So the search is
 * deliberately unbounded by the visible range — that is the entire point —
 * and the ranking leans on the one thing a calendar always has, which is a
 * date: among equally good text matches, the one nearest *now* wins.
 *
 * Pure: no React, no DOM, `now` is a parameter.
 */

import {
  addDays,
  formatMinutes,
  isDateOnly,
  minutesOfDate,
  parseInstant,
  type CalEvent,
} from "./calendar-types";
import { normalizeQuery } from "./command-model";

/* -------------------------------------------------------------------------- */
/* Search                                                                     */
/* -------------------------------------------------------------------------- */

export interface EventSearchResult {
  event: CalEvent;
  /** Higher is better. Only meaningful relative to other results. */
  score: number;
  /** Epoch ms of the event's start — the tie-breaker, exposed for callers. */
  start: number;
}

export interface EventSearchOptions {
  /** Clock for the recency tie-break. Defaults to `new Date()`. */
  now?: Date;
  /** Max results. Defaults to 8 — a ⌘K group, not a results page. */
  limit?: number;
}

/**
 * Field weights. Title beats everything because that's what people remember;
 * a description match is the weakest signal and mostly exists so pasting a
 * meeting link finds the meeting.
 */
const FIELD_SCORE = {
  titleExact: 8,
  titlePrefix: 6,
  titleWord: 5,
  title: 4,
  location: 3,
  attendee: 2,
  description: 1,
} as const;

/** Best score any field of this event gives for a single token, or 0. */
function scoreToken(event: CalEvent, token: string): number {
  const title = normalizeQuery(event.title ?? "");
  if (title) {
    if (title === token) return FIELD_SCORE.titleExact;
    if (title.startsWith(token)) return FIELD_SCORE.titlePrefix;
    if (title.split(" ").some((w) => w.startsWith(token)))
      return FIELD_SCORE.titleWord;
    if (title.includes(token)) return FIELD_SCORE.title;
  }
  if (normalizeQuery(event.location ?? "").includes(token))
    return FIELD_SCORE.location;
  for (const a of event.attendees ?? []) {
    if (
      normalizeQuery(a.email).includes(token) ||
      normalizeQuery(a.name ?? "").includes(token)
    )
      return FIELD_SCORE.attendee;
  }
  if (normalizeQuery(event.description ?? "").includes(token))
    return FIELD_SCORE.description;
  return 0;
}

/**
 * Rank events against a query.
 *
 * Every token must land somewhere on the event (AND), and the event's score
 * is the sum of each token's best field. Ties break on distance from `now`,
 * then on the earlier start, then on id — so the order is total and stable
 * across renders, which matters when the list is a keyboard target.
 */
export function searchEvents(
  events: readonly CalEvent[],
  query: string,
  opts: EventSearchOptions = {},
): EventSearchResult[] {
  const tokens = normalizeQuery(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const nowMs = (opts.now ?? new Date()).getTime();
  const limit = opts.limit ?? 8;

  const hits: EventSearchResult[] = [];
  for (const event of events) {
    let score = 0;
    let matched = true;
    for (const token of tokens) {
      const s = scoreToken(event, token);
      if (s === 0) {
        matched = false;
        break;
      }
      score += s;
    }
    if (!matched) continue;
    const start = parseInstant(event.start);
    hits.push({ event, score, start: Number.isNaN(start) ? nowMs : start });
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const da = Math.abs(a.start - nowMs);
    const db = Math.abs(b.start - nowMs);
    if (da !== db) return da - db;
    if (a.start !== b.start) return a.start - b.start;
    return a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0;
  });

  return limit >= 0 ? hits.slice(0, limit) : hits;
}

/* -------------------------------------------------------------------------- */
/* Formatting — shared by search rows and the quick-add preview               */
/* -------------------------------------------------------------------------- */

/** `90` → `"1h 30m"`. Whole hours drop the minutes; under an hour is bare. */
export function formatDurationShort(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

/**
 * "Fri, 8 Aug" — the year is only shown when it isn't the one we're standing
 * in, which is the difference between a date that reads as information and
 * one that reads as noise.
 */
export function formatDayLabel(date: Date, now: Date): string {
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * The one-line "when" string: `"Fri, 8 Aug · 1:00 PM – 2:00 PM · 1h"` for a
 * timed event, `"Fri, 8 Aug · All day"` for a one-day banner, and a day span
 * for a multi-day one.
 *
 * `end` is INCLUSIVE-as-displayed for all-day input here — callers holding a
 * store event pass `allDayDisplayEnd()` to convert the exclusive stored end
 * once, at the boundary, rather than sprinkling ±1 day through the UI.
 */
export function formatWhen(
  start: Date,
  end: Date,
  allDay: boolean,
  now: Date,
): string {
  const day = formatDayLabel(start, now);
  if (allDay) {
    return sameDay(start, end)
      ? `${day} · All day`
      : `${day} – ${formatDayLabel(end, now)} · All day`;
  }
  const startMin = minutesOfDate(start);
  // Minutes past the START day, so an event running to 1am reads "1:00 AM"
  // on the same line rather than sprouting a second date for 60 minutes.
  const endMin = minutesOfDate(end);
  const durationMin = Math.round((end.getTime() - start.getTime()) / 60000);
  const crossesDay = !sameDay(start, end);
  const range = `${formatMinutes(startMin)} – ${formatMinutes(endMin)}${
    crossesDay ? ` (${formatDayLabel(end, now)})` : ""
  }`;
  return `${day} · ${range} · ${formatDurationShort(durationMin)}`;
}

/**
 * The last day an all-day event visually covers. The store keeps an
 * EXCLUSIVE end (RFC 5545); every label wants the inclusive one.
 */
export function allDayDisplayEnd(startMs: number, endMs: number): Date {
  const end = new Date(endMs);
  const back = addDays(end, -1);
  // A malformed zero-length span would run backwards past its own start.
  return back.getTime() < startMs ? new Date(startMs) : back;
}

/** `formatWhen` for a store event, handling the exclusive all-day end. */
export function formatEventWhen(event: CalEvent, now: Date): string {
  const startMs = parseInstant(event.start);
  const endMs = parseInstant(event.end);
  if (Number.isNaN(startMs)) return "";
  const allDay = event.allDay === true || isDateOnly(event.start);
  const start = new Date(startMs);
  if (allDay) {
    const end = Number.isNaN(endMs)
      ? start
      : allDayDisplayEnd(startMs, endMs);
    return formatWhen(start, end, true, now);
  }
  return formatWhen(start, Number.isNaN(endMs) ? start : new Date(endMs), false, now);
}
