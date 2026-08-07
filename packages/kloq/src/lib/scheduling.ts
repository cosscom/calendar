/**
 * Scheduling links — the "pick a time with me" model. Pure: no React, no DOM,
 * no network, and **no booking backend**.
 *
 * That last one is the whole design. A scheduling link is three separable
 * things:
 *
 *   1. a *configuration* (how long, which hours, which days, what buffers),
 *   2. the *availability* it implies, and
 *   3. a *URL* somebody else opens, and a booking that lands on a calendar.
 *
 * This file owns (1) and, through `lib/availability.ts`, computes (2). It
 * owns none of (3) and never will: minting a URL means owning a namespace,
 * and accepting a booking means owning a database, an identity model and an
 * email sender. `kloq` ships neither, for the same reason it ships no OAuth
 * flow — see `lib/calendar-sources.ts`.
 *
 * So the seam is {@link CreateSchedulingLink}: the component hands the host a
 * fully-resolved {@link SchedulingLink}, the host does whatever it does, and
 * hands back a URL (or nothing). Identical in shape to `onCommit` and
 * `registerCalendarSources` — the component is always the thing that *knows*,
 * never the thing that *stores*.
 *
 * {@link encodeSchedulingLink}/{@link decodeSchedulingLink} exist so a host
 * that would rather have no database at all can put the entire configuration
 * in the query string and still render a real booking page. That is a genuine
 * deployment, not a toy: the link is stateless, and the only thing the server
 * needs is the calendar it's computing availability against.
 */

import {
  describeWeeklyHours,
  formatDuration,
  freeSlots,
  normalizeWeeklyHours,
  weeklyMinutes,
  DEFAULT_SLOT_INTERVAL,
  DEFAULT_WEEKLY_HOURS,
  WEEKDAYS,
  type AvailabilityRules,
  type DescribeHoursOptions,
  type Slot,
  type TimeWindow,
  type Weekday,
  type WeeklyHours,
} from "./availability";
import type { CalEvent } from "./calendar-types";
import type { ConflictOptions } from "./conflicts";
import {
  instantFromWallClock,
  isValidTimeZone,
  localZone,
  toMs,
  wallClockIn,
  type InstantLike,
} from "./timezone";

/* -------------------------------------------------------------------------
 * The model
 * ---------------------------------------------------------------------- */

/**
 * What kind of link this is.
 *
 * - `"one-off"` — a single meeting. The link is meant to be consumed by its
 *   first booking, and normally carries a fixed date range ("some time in the
 *   next two weeks"). Nothing here *enforces* the single use: expiring a link
 *   requires knowing that a booking happened, which is state the host owns.
 * - `"recurring"` — an evergreen link over a rolling window ("my 30 min").
 *
 * The kind does not change how availability is computed. It's a statement of
 * intent that the host's booking flow acts on, and it's what makes the
 * default window shape (`range` vs `rolling`) the obvious one.
 */
export type SchedulingKind = "one-off" | "recurring";

/** `"2026-08-07"`. Date-only, in the link's zone. */
export type DateOnly = string;

/**
 * When the link is bookable.
 *
 * - `rolling` — the next `days` calendar days from now, ending at midnight.
 *   Re-evaluated every time it's read, which is what makes a recurring link
 *   evergreen.
 * - `range` — fixed dates. `end` is **exclusive**, matching every other
 *   date-only end in this codebase (`AllDayCalEvent.end`, ICS `DTEND`).
 */
export type SchedulingWindow =
  | { kind: "rolling"; days: number }
  | { kind: "range"; start: DateOnly; end: DateOnly };

/** A scheduling link, fully specified. */
export interface SchedulingLink {
  /** stable identity — the host's slug, or a generated one */
  id: string;
  /** what the booking page is called: "Coffee chat", "30 min with Sean" */
  title: string;
  kind: SchedulingKind;
  /** meeting length in minutes */
  duration: number;
  window: SchedulingWindow;
  /** bookable hours, per weekday, in {@link timeZone} */
  weekly: WeeklyHours;
  /** slot start granularity, minutes. Default 15. */
  slotInterval?: number;
  /** free minutes required before a booking */
  bufferBefore?: number;
  /** free minutes required after a booking */
  bufferAfter?: number;
  /** how far ahead someone must book, minutes */
  minimumNotice?: number;
  /** cap on slots offered per day */
  maxPerDay?: number;
  /** IANA zone the hours are written in. Default: the runtime's. */
  timeZone?: string;
  /** which calendar a booking should land on, if the host has several */
  calendarId?: string;
  /** free text — "Google Meet", "My office", a phone number */
  location?: string;
}

/** Everything except the parts {@link createSchedulingLink} fills in. */
export type SchedulingLinkInput = Partial<SchedulingLink>;

/** The default a fresh link starts from: a recurring 30 min, Mon–Fri 9–5. */
export const DEFAULT_SCHEDULING_LINK: Omit<SchedulingLink, "id"> = {
  title: "30 minute meeting",
  kind: "recurring",
  duration: 30,
  window: { kind: "rolling", days: 14 },
  weekly: DEFAULT_WEEKLY_HOURS,
  slotInterval: DEFAULT_SLOT_INTERVAL,
  bufferBefore: 0,
  bufferAfter: 0,
  minimumNotice: 60,
};

/** Durations the built-in picker offers. A host can pass its own. */
export const DURATION_PRESETS: readonly number[] = [15, 30, 45, 60, 90];

/** Buffer sizes the built-in picker offers, in minutes. */
export const BUFFER_PRESETS: readonly number[] = [0, 5, 10, 15, 30];

/** Notice periods the built-in picker offers, in minutes. */
export const NOTICE_PRESETS: readonly number[] = [0, 60, 120, 1440, 2880];

let linkCounter = 0;
/** A local id for a link the host hasn't named yet. Never collides in-process. */
export function newSchedulingLinkId(): string {
  linkCounter += 1;
  return `link-${Date.now().toString(36)}-${linkCounter.toString(36)}`;
}

/**
 * Fill in and normalise. Never throws: an impossible duration becomes 30, an
 * unknown zone becomes the runtime's, an inverted date range becomes empty
 * (and then yields no slots, which is the honest answer).
 */
export function createSchedulingLink(
  input: SchedulingLinkInput = {},
): SchedulingLink {
  const kind: SchedulingKind = input.kind === "one-off" ? "one-off" : "recurring";
  const link: SchedulingLink = {
    ...DEFAULT_SCHEDULING_LINK,
    // `compact` matters: the decoder writes a key for every field, present or
    // not, and `{ minimumNotice: undefined }` spread over the defaults would
    // silently turn "the URL didn't say" into "explicitly no notice".
    ...compact(input),
    id: input.id ?? newSchedulingLinkId(),
    kind,
    title: (input.title ?? DEFAULT_SCHEDULING_LINK.title).trim() ||
      DEFAULT_SCHEDULING_LINK.title,
    duration: positive(input.duration, DEFAULT_SCHEDULING_LINK.duration),
    weekly: normalizeWeeklyHours(input.weekly ?? DEFAULT_WEEKLY_HOURS),
    window: normalizeWindow(input.window),
  };
  if (link.timeZone && !isValidTimeZone(link.timeZone)) delete link.timeZone;
  return link;
}

/** Drop keys whose value is `undefined`, so a spread can't un-set a default. */
function compact<T extends object>(o: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(o))
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

const positive = (n: number | undefined, fallback: number) =>
  Number.isFinite(n) && (n as number) > 0 ? Math.round(n as number) : fallback;

const nonNegative = (n: number | undefined, fallback: number) =>
  Number.isFinite(n) && (n as number) >= 0 ? Math.round(n as number) : fallback;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Is this a well-formed `YYYY-MM-DD`? */
export const isDateOnlyString = (s: string): boolean => DATE_ONLY.test(s);

function normalizeWindow(
  window: SchedulingWindow | undefined,
): SchedulingWindow {
  if (window?.kind === "range") {
    const start = isDateOnlyString(window.start) ? window.start : "";
    const end = isDateOnlyString(window.end) ? window.end : "";
    if (start && end) return { kind: "range", start, end };
  }
  if (window?.kind === "rolling")
    return { kind: "rolling", days: positive(window.days, 14) };
  // A one-off with no usable range still needs *somewhere* to look. Two weeks
  // out is what the rolling default says, so the two kinds never silently
  // disagree about how far "soon" reaches.
  return { kind: "rolling", days: 14 };
}

/** The link's zone, resolved. Never `undefined`. */
export function linkTimeZone(link: SchedulingLink): string {
  return link.timeZone && isValidTimeZone(link.timeZone)
    ? link.timeZone
    : localZone();
}

/** The link as availability rules — the bridge into `lib/availability.ts`. */
export function schedulingRules(link: SchedulingLink): AvailabilityRules {
  return {
    duration: link.duration,
    weekly: link.weekly,
    slotInterval: link.slotInterval,
    bufferBefore: link.bufferBefore,
    bufferAfter: link.bufferAfter,
    minimumNotice: link.minimumNotice,
    maxPerDay: link.maxPerDay,
    timeZone: link.timeZone,
  };
}

/* -------------------------------------------------------------------------
 * The bookable range
 * ---------------------------------------------------------------------- */

/** Half-open epoch-ms range the link is currently offering over. */
export interface SchedulingRange {
  start: number;
  end: number;
}

/** Midnight at the start of a `YYYY-MM-DD` in `zone`, or `NaN`. */
export function dateOnlyToInstant(date: DateOnly, zone: string): number {
  const m = DATE_ONLY.exec(date);
  if (!m) return NaN;
  return instantFromWallClock(
    { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]), hour: 0, minute: 0, second: 0 },
    zone,
  );
}

/** An instant as `YYYY-MM-DD` on `zone`'s wall clock. */
export function instantToDateOnly(at: InstantLike, zone: string): DateOnly {
  const w = wallClockIn(at, zone);
  return `${String(w.year).padStart(4, "0")}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
}

/**
 * The window the link is bookable in, as instants.
 *
 * A rolling window starts at `now` — not at midnight — so "next 14 days"
 * never offers a slot that already happened. It ends at midnight `days` days
 * later, walked through the wall clock so a DST boundary inside the window
 * doesn't shorten or lengthen the last day.
 *
 * A range window is `[start 00:00, end 00:00)` with an EXCLUSIVE end, and is
 * additionally clipped to `now`: a fixed range that has partly gone by offers
 * the part that hasn't. An entirely past range yields an empty span.
 */
export function schedulingRange(
  link: SchedulingLink,
  now: InstantLike = Date.now(),
): SchedulingRange {
  const zone = linkTimeZone(link);
  const nowMs = toMs(now);
  if (link.window.kind === "rolling") {
    const w = wallClockIn(nowMs, zone);
    const end = instantFromWallClock(
      { year: w.year, month: w.month, day: w.day + link.window.days, hour: 0, minute: 0, second: 0 },
      zone,
    );
    return { start: nowMs, end: Math.max(nowMs, end) };
  }
  const start = dateOnlyToInstant(link.window.start, zone);
  const end = dateOnlyToInstant(link.window.end, zone);
  if (Number.isNaN(start) || Number.isNaN(end))
    return { start: nowMs, end: nowMs };
  const clipped = Math.max(start, nowMs);
  return { start: clipped, end: Math.max(clipped, end) };
}

/** Options for {@link schedulingSlots}. */
export interface SchedulingSlotsOptions {
  /** the calendar to work around */
  events?: readonly CalEvent[];
  /** "now" — for minimum notice and the rolling window. Default `Date.now()`. */
  now?: InstantLike;
  /** stop after this many slots */
  limit?: number;
  /** passed to `isBlocking` — e.g. `{ includeAllDay: true }` */
  conflicts?: ConflictOptions;
}

/**
 * What this link would currently offer. One call, and the only one a booking
 * page needs.
 */
export function schedulingSlots(
  link: SchedulingLink,
  opts: SchedulingSlotsOptions = {},
): Slot[] {
  const now = opts.now ?? Date.now();
  const range = schedulingRange(link, now);
  if (range.end <= range.start) return [];
  return freeSlots({
    events: opts.events ?? [],
    rules: schedulingRules(link),
    from: range.start,
    to: range.end,
    now,
    limit: opts.limit,
    conflicts: opts.conflicts,
  });
}

/**
 * Can this link ever offer anything? A cheap sanity check for the editor —
 * "you've turned every day off" is worth saying before showing an empty list
 * and letting the user wonder whose fault it is.
 */
export function schedulingProblem(link: SchedulingLink): string | null {
  if (weeklyMinutes(link.weekly) === 0)
    return "No working hours — every day is turned off.";
  const longest = Math.max(
    0,
    ...WEEKDAYS.flatMap((d) =>
      (link.weekly[d] ?? []).map((w: TimeWindow) => w.end - w.start),
    ),
  );
  if (longest < link.duration)
    return `A ${formatDuration(link.duration)} meeting doesn't fit in any of these windows.`;
  if (link.window.kind === "range") {
    const zone = linkTimeZone(link);
    const start = dateOnlyToInstant(link.window.start, zone);
    const end = dateOnlyToInstant(link.window.end, zone);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start)
      return "The date range ends before it starts.";
  }
  return null;
}

/* -------------------------------------------------------------------------
 * Serialisation — a link that round-trips through a URL
 * ---------------------------------------------------------------------- */

/*
 * The wire format is a query string with short keys, because it ends up in a
 * URL somebody pastes into Slack. Rules:
 *
 *  - **Only what differs from the default is written.** A default 30-minute
 *    Mon–Fri link is `?t=…&id=…` and nothing else, so the common URL stays
 *    short and a future default change doesn't invalidate old links in a way
 *    the reader can't detect.
 *  - **Decoding never throws.** Garbage in any field falls back to the
 *    default for that field; only a completely unparseable input returns
 *    `null`. A booking page must not 500 because somebody trimmed the URL.
 *  - **Round-trip is exact** for any link `createSchedulingLink` produced.
 */

/** Weekly hours as `1,2,3,4,5:540-1020;6:600-720`. */
export function encodeWeeklyHours(weekly: WeeklyHours): string {
  const normalized = normalizeWeeklyHours(weekly);
  const bySignature = new Map<string, Weekday[]>();
  for (const d of WEEKDAYS) {
    const list = normalized[d];
    if (!list || list.length === 0) continue;
    const sig = list.map((w) => `${w.start}-${w.end}`).join(",");
    const days = bySignature.get(sig);
    if (days) days.push(d);
    else bySignature.set(sig, [d]);
  }
  return [...bySignature.entries()]
    .map(([sig, days]) => `${days.join(",")}:${sig}`)
    .join(";");
}

/** The inverse. Unparseable groups are skipped, not fatal. */
export function decodeWeeklyHours(encoded: string): WeeklyHours {
  const out: WeeklyHours = {};
  for (const group of encoded.split(";")) {
    const [daysPart, windowsPart] = group.split(":");
    if (!daysPart || !windowsPart) continue;
    const windows: TimeWindow[] = [];
    for (const w of windowsPart.split(",")) {
      const [s, e] = w.split("-");
      const start = Number(s);
      const end = Number(e);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      windows.push({ start, end });
    }
    if (windows.length === 0) continue;
    for (const d of daysPart.split(",")) {
      const day = Number(d);
      if (!Number.isInteger(day) || day < 0 || day > 6) continue;
      out[day as Weekday] = [...(out[day as Weekday] ?? []), ...windows];
    }
  }
  return normalizeWeeklyHours(out);
}

/**
 * The link as a query string, without the leading `?`.
 *
 * Key order is fixed (not `URLSearchParams` insertion luck), so the same link
 * always produces the same string — which is what lets a host use it as a
 * cache key or compare two links for equality.
 */
export function encodeSchedulingLink(link: SchedulingLink): string {
  const p = new URLSearchParams();
  p.set("id", link.id);
  p.set("t", link.title);
  if (link.kind !== DEFAULT_SCHEDULING_LINK.kind) p.set("k", link.kind);
  if (link.duration !== DEFAULT_SCHEDULING_LINK.duration)
    p.set("d", String(link.duration));
  if (link.window.kind === "rolling") {
    if (link.window.days !== 14) p.set("w", `r${link.window.days}`);
  } else {
    p.set("w", `${link.window.start}..${link.window.end}`);
  }
  const hours = encodeWeeklyHours(link.weekly);
  if (hours !== encodeWeeklyHours(DEFAULT_WEEKLY_HOURS)) p.set("h", hours);
  if (link.slotInterval !== undefined && link.slotInterval !== DEFAULT_SLOT_INTERVAL)
    p.set("i", String(link.slotInterval));
  if (link.bufferBefore) p.set("bb", String(link.bufferBefore));
  if (link.bufferAfter) p.set("ba", String(link.bufferAfter));
  if (link.minimumNotice !== undefined &&
      link.minimumNotice !== DEFAULT_SCHEDULING_LINK.minimumNotice)
    p.set("n", String(link.minimumNotice));
  if (link.maxPerDay !== undefined) p.set("m", String(link.maxPerDay));
  if (link.timeZone) p.set("z", link.timeZone);
  if (link.calendarId) p.set("c", link.calendarId);
  if (link.location) p.set("l", link.location);
  return p.toString();
}

/**
 * Parse a query string (with or without the leading `?`) back into a link.
 *
 * `null` only when there is nothing link-shaped in it at all — no `id` and no
 * `t`. Anything else is best-effort, because a truncated URL should still
 * render a booking page rather than an error.
 */
export function decodeSchedulingLink(
  query: string,
): SchedulingLink | null {
  const p = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  if (!p.has("id") && !p.has("t")) return null;

  const num = (key: string): number | undefined => {
    const raw = p.get(key);
    if (raw === null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  };

  const rawWindow = p.get("w");
  let window: SchedulingWindow | undefined;
  if (rawWindow) {
    if (rawWindow.startsWith("r")) {
      const days = Number(rawWindow.slice(1));
      if (Number.isFinite(days)) window = { kind: "rolling", days };
    } else if (rawWindow.includes("..")) {
      const [start, end] = rawWindow.split("..");
      if (isDateOnlyString(start) && isDateOnlyString(end))
        window = { kind: "range", start, end };
    }
  }

  const hours = p.get("h");
  const kind: SchedulingKind = p.get("k") === "one-off" ? "one-off" : "recurring";

  return createSchedulingLink({
    id: p.get("id") ?? undefined,
    title: p.get("t") ?? undefined,
    kind,
    duration: num("d"),
    window,
    weekly: hours ? decodeWeeklyHours(hours) : undefined,
    slotInterval: num("i"),
    bufferBefore: nonNegative(num("bb"), 0),
    bufferAfter: nonNegative(num("ba"), 0),
    minimumNotice: num("n"),
    maxPerDay: num("m"),
    timeZone: p.get("z") ?? undefined,
    calendarId: p.get("c") ?? undefined,
    location: p.get("l") ?? undefined,
  });
}

/**
 * `base` + the encoded link. `base` may already carry a query or a hash; both
 * are preserved, and existing params the encoder owns are replaced rather
 * than duplicated.
 *
 * Relative bases work — this is string surgery, not `new URL()`, because a
 * host rendering server-side often has `/book/sean` and no origin.
 */
export function schedulingLinkUrl(base: string, link: SchedulingLink): string {
  const query = encodeSchedulingLink(link);
  const hashAt = base.indexOf("#");
  const hash = hashAt === -1 ? "" : base.slice(hashAt);
  const withoutHash = hashAt === -1 ? base : base.slice(0, hashAt);
  const queryAt = withoutHash.indexOf("?");
  if (queryAt === -1) return `${withoutHash}?${query}${hash}`;
  const path = withoutHash.slice(0, queryAt);
  const existing = new URLSearchParams(withoutHash.slice(queryAt + 1));
  for (const key of OWNED_KEYS) existing.delete(key);
  const kept = existing.toString();
  return `${path}?${kept ? `${kept}&` : ""}${query}${hash}`;
}

const OWNED_KEYS = [
  "id", "t", "k", "d", "w", "h", "i", "bb", "ba", "n", "m", "z", "c", "l",
] as const;

/** The inverse: pull a link out of a full or relative URL. */
export function parseSchedulingLinkUrl(url: string): SchedulingLink | null {
  const hashAt = url.indexOf("#");
  const withoutHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const queryAt = withoutHash.indexOf("?");
  if (queryAt === -1) return null;
  return decodeSchedulingLink(withoutHash.slice(queryAt + 1));
}

/* -------------------------------------------------------------------------
 * The seam
 * ---------------------------------------------------------------------- */

/**
 * **The seam a host implements.** Given a finished configuration, do whatever
 * "publishing a link" means in your product and optionally return the URL it
 * lives at.
 *
 * Returning `void` is fine and means "I stored it, there's no URL to show".
 * Returning a string makes the component render a copyable link. Throwing (or
 * rejecting) surfaces as an error in the UI and leaves the editor open with
 * the configuration intact — same contract as a rejected `onCommit`.
 *
 * A host with no backend at all can implement this in one line with
 * {@link schedulingLinkUrl}, and get a working stateless booking URL.
 */
export type CreateSchedulingLink = (
  link: SchedulingLink,
) => void | string | Promise<void | string>;

/* -------------------------------------------------------------------------
 * describeSchedulingLink
 * ---------------------------------------------------------------------- */

/** Injectable names — nothing here calls `toLocaleDateString`. */
export interface SchedulingDescribeOptions extends DescribeHoursOptions {
  /** `"2026-08-07"` → display string. Default: `7 Aug 2026`. */
  formatDate?: (date: DateOnly) => string;
  /** short month names, January-first. Used by the default `formatDate`. */
  monthsShort?: readonly string[];
  /** joins the clauses. Default `" · "`. */
  separator?: string;
}

const DEFAULT_MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const defaultFormatDate =
  (months: readonly string[]) =>
  (date: DateOnly): string => {
    const m = DATE_ONLY.exec(date);
    if (!m) return date;
    return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
  };

/**
 * `"30 min · Mon–Fri, 9 AM – 5 PM · next 14 days · 1 hr notice"` — the
 * one-line summary, in the style of `describeRRule`.
 *
 * Clauses that carry no information are omitted: a zero buffer, zero notice
 * and an uncapped day say nothing, so they say nothing. The result is never
 * empty — duration and hours are always present.
 */
export function describeSchedulingLink(
  link: SchedulingLink,
  opts: SchedulingDescribeOptions = {},
): string {
  const months = opts.monthsShort ?? DEFAULT_MONTHS_SHORT;
  const formatDate = opts.formatDate ?? defaultFormatDate(months);
  const parts: string[] = [formatDuration(link.duration)];

  parts.push(describeWeeklyHours(link.weekly, opts));

  if (link.window.kind === "rolling") {
    parts.push(
      link.window.days === 1 ? "today only" : `next ${link.window.days} days`,
    );
  } else {
    // the stored end is exclusive; a human range names its last day
    parts.push(
      `${formatDate(link.window.start)} – ${formatDate(previousDay(link.window.end))}`,
    );
  }

  if (link.minimumNotice) parts.push(`${formatDuration(link.minimumNotice)} notice`);

  const before = link.bufferBefore ?? 0;
  const after = link.bufferAfter ?? 0;
  if (before && after && before === after)
    parts.push(`${formatDuration(before)} buffer either side`);
  else {
    if (before) parts.push(`${formatDuration(before)} buffer before`);
    if (after) parts.push(`${formatDuration(after)} buffer after`);
  }

  if (link.maxPerDay !== undefined)
    parts.push(
      link.maxPerDay === 1 ? "1 per day max" : `${link.maxPerDay} per day max`,
    );

  if (link.kind === "one-off") parts.push("one-off");

  return parts.join(opts.separator ?? " · ");
}

/** `"2026-08-08"` → `"2026-08-07"`. Pure calendar arithmetic, zone-free. */
export function previousDay(date: DateOnly): DateOnly {
  const m = DATE_ONLY.exec(date);
  if (!m) return date;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** `"2026-08-07"` → `"2026-08-08"`. The inverse of {@link previousDay}. */
export function nextDay(date: DateOnly): DateOnly {
  const m = DATE_ONLY.exec(date);
  if (!m) return date;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
