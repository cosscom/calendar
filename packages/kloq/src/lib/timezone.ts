/**
 * timezone — the pure layer.
 *
 * No tz database ships with the component and none ever will: a calendar
 * whose selling point is craft cannot justify shipping 900kB of rules that
 * every runtime already has. Everything here goes through `Intl`, which is
 * DST-correct, half- and quarter-hour correct, and updated by the platform.
 *
 * Three ideas hold the file together.
 *
 * ## 1. Wall clock ↔ instant, both directions
 *
 * `wallClockIn(instant, zone)` reads a real moment as the clock on a wall in
 * that zone. `instantFromWallClock(parts, zone)` is the inverse, and it is the
 * hard one, because the inverse is not a function: a wall time can happen
 * **zero** times (the spring-forward *gap*) or **twice** (the fall-back
 * *overlap*). See `resolveWallClock` for the resolution rules and why.
 *
 * ## 2. The zoned proxy `Date`
 *
 * The rest of the codebase is written against a `Date`'s LOCAL getters —
 * `startOfLocalDay`, `minutesOfDate`, `resolveView`, the projection, the grid.
 * Rewriting all of it to thread a zone through every call would be a far
 * larger and far riskier change than the feature deserves.
 *
 * So `zonedDate(instant, zone)` returns a **proxy**: a `Date` whose local
 * getters read the wall clock of `zone`. `zonedDate(t, "Asia/Tokyo").getHours()`
 * is Tokyo's hour, whatever zone the browser is in. Feed a proxy to any of the
 * existing local-time helpers and they compute in the display zone with no
 * changes at all.
 *
 * A proxy is NOT a moment. `proxy.getTime()` is meaningless; the only correct
 * way back is `unzonedInstant(proxy, zone)`, which re-resolves the wall clock
 * it carries. Two consequences worth knowing:
 *
 *  - proxies are second-resolution (milliseconds are dropped), and
 *  - a wall clock that doesn't exist in the BROWSER's own zone cannot be
 *    represented by a `Date` at all, so for the one hour a year the browser
 *    springs forward, a proxy landing inside that hour normalises forward the
 *    way `new Date(y, m, d, h, …)` always has. There is no `Date` that could
 *    do better; the fix is `Temporal`, once it ships everywhere.
 *
 * When the display zone *is* the browser zone the proxy is skipped entirely
 * (`zonedDate` returns a plain `new Date(ms)`), so the default configuration
 * pays nothing and loses no precision.
 *
 * ## 3. Everything is cached
 *
 * `Intl.DateTimeFormat` construction is expensive — hundreds of microseconds
 * — and the gutter builds one label per hour per zone per render. Every
 * formatter here is memoised on `(locale, zone, shape)`.
 */

import type { Instant } from "./calendar-types";
import { MS_PER_DAY, MS_PER_MINUTE, pad2 } from "./date-math";

/** Anything that names a moment: epoch ms, a `Date`, or a parseable string. */
export type InstantLike = number | Date | string;

/** Epoch milliseconds for an `InstantLike`. `NaN` if it can't be read. */
export function toMs(t: InstantLike): number {
  if (typeof t === "number") return t;
  if (t instanceof Date) return t.getTime();
  return Date.parse(t);
}

/**
 * A wall clock reading: what a clock in some zone says at some moment.
 * `month` is 1-12 — this is a human calendar reading, not a `Date`'s
 * zero-based month, and mixing the two silently is the classic bug here.
 */
export interface ZoneWallClock {
  year: number;
  /** 1-12 */
  month: number;
  /** 1-31 */
  day: number;
  /** 0-23 */
  hour: number;
  minute: number;
  second: number;
}

/* ────────────────────────────────────────────────────────────────────
   Formatter cache
   ──────────────────────────────────────────────────────────────────── */

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(
  key: string,
  build: () => Intl.DateTimeFormat,
): Intl.DateTimeFormat {
  const hit = fmtCache.get(key);
  if (hit) return hit;
  const made = build();
  fmtCache.set(key, made);
  return made;
}

/**
 * The parts formatter for a zone — numeric everything, 24-hour.
 *
 * An id the runtime doesn't know falls back to UTC rather than throwing:
 * every entry point coerces through `coerceTimeZone` first, so reaching this
 * means someone called a helper directly with a bad id, and a calendar drawn
 * in UTC beats an exception thrown mid-render.
 */
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  return formatter(`parts:${timeZone}`, () => {
    const opts: Intl.DateTimeFormatOptions = {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      era: "short",
    };
    try {
      return new Intl.DateTimeFormat("en-US", opts);
    } catch {
      return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" });
    }
  });
}

/* ────────────────────────────────────────────────────────────────────
   Zone identity
   ──────────────────────────────────────────────────────────────────── */

/**
 * The browser's own zone, e.g. `"Europe/London"`.
 *
 * On a server this is the server's zone, which is very often `"UTC"` and
 * almost never the viewer's — which is exactly why the display zone is a
 * prop and why anything derived from this is client-only.
 */
let localZoneCache: string | null = null;

export function localZone(): string {
  if (localZoneCache !== null) return localZoneCache;
  try {
    localZoneCache = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    localZoneCache = "UTC";
  }
  return localZoneCache;
}

/**
 * Forget the memoised browser zone.
 *
 * `localZone()` is read on the hot path — `zonedDate` checks it on every
 * conversion — and constructing a formatter to answer it costs hundreds of
 * microseconds, so it is cached for the life of the module. A process only
 * changes its zone in a test (`process.env.TZ = …`), which is the one caller
 * this exists for.
 */
export function resetLocalZoneCache(): void {
  localZoneCache = null;
}

const validCache = new Map<string, boolean>();

/** Does the runtime know this IANA id? Cached — the check costs a formatter. */
export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  const hit = validCache.get(timeZone);
  if (hit !== undefined) return hit;
  let ok = true;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
  } catch {
    ok = false;
  }
  validCache.set(timeZone, ok);
  return ok;
}

/**
 * `timeZone` if the runtime knows it, otherwise `fallback`.
 *
 * Clamping rather than throwing, the same rule `createSettings` uses for
 * geometry: a calendar drawn in the wrong zone beats a white screen because
 * a stale id came out of a database.
 */
export function coerceTimeZone(
  timeZone: string | undefined,
  fallback: string = localZone(),
): string {
  return timeZone && isValidTimeZone(timeZone) ? timeZone : fallback;
}

const canonCache = new Map<string, string>();

/**
 * The runtime's own spelling of a zone id.
 *
 * IANA keeps decades of aliases alive — `Asia/Calcutta` and `Asia/Kolkata`,
 * `Europe/Kiev` and `Europe/Kyiv`, `Asia/Katmandu` and `Asia/Kathmandu` are
 * each ONE zone under two names — and which name a given ICU build hands back
 * is not something a component gets to choose (Node 24 still canonicalises
 * India to `Asia/Calcutta`). So identity comparisons go through here, and only
 * display goes through the id a host actually wrote.
 */
export function canonicalZone(timeZone: string): string {
  const hit = canonCache.get(timeZone);
  if (hit !== undefined) return hit;
  let out = timeZone;
  try {
    out =
      new Intl.DateTimeFormat("en-US", { timeZone }).resolvedOptions()
        .timeZone || timeZone;
  } catch {
    /* unknown id — it is its own canonical form */
  }
  canonCache.set(timeZone, out);
  return out;
}

/**
 * Do these two ids name the same zone? Alias-aware, so `"Asia/Kolkata"` and
 * `"Asia/Calcutta"` are the same — but two zones that merely share an offset
 * today (`Europe/London`, `Europe/Lisbon`) are not.
 */
export function sameZone(a: string | undefined, b: string | undefined): boolean {
  if ((a ?? "") === (b ?? "")) return true;
  if (!a || !b) return false;
  return canonicalZone(a) === canonicalZone(b);
}

/* ────────────────────────────────────────────────────────────────────
   Instant → wall clock
   ──────────────────────────────────────────────────────────────────── */

/**
 * What a clock in `timeZone` reads at `instant`.
 *
 * Sub-second precision is dropped: a wall clock has no milliseconds and every
 * consumer here works in minutes.
 */
export function wallClockIn(
  instant: InstantLike,
  timeZone: string,
): ZoneWallClock {
  const ms = toMs(instant);
  const parts = partsFormatter(timeZone).formatToParts(new Date(ms));
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let bc = false;
  for (const p of parts) {
    switch (p.type) {
      case "year":
        year = Number(p.value);
        break;
      case "month":
        month = Number(p.value);
        break;
      case "day":
        day = Number(p.value);
        break;
      case "hour":
        // `hourCycle: "h23"` is honoured by every modern ICU, but some older
        // builds still emit "24" for midnight — normalise rather than trust.
        hour = Number(p.value) % 24;
        break;
      case "minute":
        minute = Number(p.value);
        break;
      case "second":
        second = Number(p.value);
        break;
      case "era":
        bc = p.value !== "AD";
        break;
    }
  }
  // `Intl` counts BC years from 1; the proleptic numbering `Date` uses has a
  // year 0. Only reachable with absurd inputs, but it keeps the round-trip
  // total rather than quietly off by one.
  return { year: bc ? 1 - year : year, month, day, hour, minute, second };
}

/**
 * The zone's offset from UTC at `instant`, in minutes EAST — `+330` for
 * Asia/Kolkata, `-420` for America/Los_Angeles on a summer day.
 *
 * The sign is the one the offset in an RFC 3339 string carries, i.e. the
 * OPPOSITE of `Date.prototype.getTimezoneOffset`. That method's inverted sign
 * is the single most common source of timezone bugs, so nothing in this file
 * uses it without flipping it on the same line.
 *
 * Rounded to whole minutes. Pre-1900 local-mean-time offsets have seconds in
 * them; a calendar does not.
 */
export function zoneOffsetMinutes(
  instant: InstantLike,
  timeZone: string,
): number {
  const ms = toMs(instant);
  if (Number.isNaN(ms)) return 0;
  const w = wallClockIn(ms, timeZone);
  const asUTC = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  // Date.UTC maps years 0-99 to 1900+n; undo that for the same reason as above
  const utc =
    w.year >= 0 && w.year < 100
      ? new Date(asUTC).setUTCFullYear(w.year)
      : asUTC;
  return Math.round((utc - Math.floor(ms / 1000) * 1000) / MS_PER_MINUTE);
}

/** `"+05:45"`, `"-08:00"`, `"+00:00"` — the offset as RFC 3339 spells it. */
export function zoneOffsetLabel(
  instant: InstantLike,
  timeZone: string,
): string {
  const off = zoneOffsetMinutes(instant, timeZone);
  const sign = off < 0 ? "-" : "+";
  const abs = Math.abs(off);
  return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/* ────────────────────────────────────────────────────────────────────
   Wall clock → instant: the gap and the overlap
   ──────────────────────────────────────────────────────────────────── */

/** What kind of wall time this is, in this zone, on this day. */
export type WallClockKind =
  /** exactly one instant reads this way — the other 8758 hours of the year */
  | "unique"
  /** no instant reads this way: the clocks jumped over it (spring forward) */
  | "gap"
  /** two instants read this way: the clocks repeated it (fall back) */
  | "overlap";

export interface WallClockResolution {
  /** the chosen instant, in epoch ms, per the documented policy */
  instant: number;
  kind: WallClockKind;
  /** the earlier candidate — for an overlap, the pre-transition reading */
  earlier: number;
  /** the later candidate — equal to `earlier` when the wall time is unique */
  later: number;
}

/**
 * How to pick when a wall time is not a single instant.
 *
 *  - `"compatible"` (default) — **gap → shift forward past it, overlap → the
 *    earlier instant.** The same rule `Temporal`, ICU, java.time and every
 *    calendar server settled on, and the one users predict: 02:30 on a
 *    spring-forward morning becomes 03:30 (the meeting keeps its duration and
 *    stays on the same side of the change), and 01:30 on a fall-back morning
 *    is the first 01:30 (the one that arrives when you expected it).
 *  - `"earlier"` / `"later"` — force one side of an overlap. A gap still
 *    resolves the `"compatible"` way; there is nothing to choose between.
 *  - `"reject"` — return `NaN` for a gap or an overlap so a caller can ask.
 *    Nothing in the component uses it; a host writing a scheduling UI might.
 */
export type Disambiguation = "compatible" | "earlier" | "later" | "reject";

/**
 * Resolve a wall clock in a zone to a real instant, reporting what kind of
 * wall time it was.
 *
 * ## How
 *
 * Read the parts as if they were UTC, which gives a "naive" moment off by the
 * zone's offset. Then probe the zone's offset a day either side of it. A day
 * is comfortably wider than any offset and comfortably narrower than the gap
 * between two transitions, so the pair is exactly "the offset before" and
 * "the offset after" whenever a transition is nearby, and the same number
 * twice the rest of the year. Each offset yields a candidate instant.
 *
 * Probing ±1 day rather than at the naive moment itself is the part that is
 * easy to get wrong: on a fall-back morning the naive moment is *before* the
 * transition, so asking it (and asking again at its own correction) returns
 * the pre-transition offset both times and the overlap disappears.
 *
 * Formatting each candidate back tells us which of them actually read the way
 * we asked:
 *
 *  - two survive → the wall time happens twice: an **overlap**
 *  - one survives → unique
 *  - none survive → the wall time never happens: a **gap**
 *
 * Checking by round-trip rather than by comparing offsets is what makes this
 * correct for the zones that don't transition by a whole hour — Lord Howe
 * moves 30 minutes, and historical transitions of 20 and 40 minutes exist.
 */
export function resolveWallClock(
  parts: ZoneWallClock,
  timeZone: string,
  disambiguation: Disambiguation = "compatible",
): WallClockResolution {
  const naive = utcFromParts(parts);
  const offA = zoneOffsetMinutes(naive - MS_PER_DAY, timeZone);
  const offB = zoneOffsetMinutes(naive + MS_PER_DAY, timeZone);

  const candA = naive - offA * MS_PER_MINUTE;
  const candB = naive - offB * MS_PER_MINUTE;
  const lo = Math.min(candA, candB);
  const hi = Math.max(candA, candB);

  if (candA === candB) {
    // No transition anywhere near — the overwhelmingly common path, and the
    // only one that costs a single extra formatter call.
    return { instant: candA, kind: "unique", earlier: candA, later: candA };
  }

  const loOk = readsAs(lo, timeZone, parts);
  const hiOk = readsAs(hi, timeZone, parts);

  if (loOk && hiOk) {
    // OVERLAP — the clocks fell back and this wall time happened twice.
    const instant =
      disambiguation === "reject"
        ? NaN
        : disambiguation === "later"
          ? hi
          : lo; // "compatible" and "earlier" agree: the first one
    return { instant, kind: "overlap", earlier: lo, later: hi };
  }
  if (loOk || hiOk) {
    const instant = loOk ? lo : hi;
    return { instant, kind: "unique", earlier: instant, later: instant };
  }
  // GAP — the clocks sprang forward over this wall time. `hi` is the
  // candidate built from the PRE-transition offset, and its wall clock is the
  // one you land on by shifting forward by the size of the gap: 02:30 becomes
  // 03:30. (`hi` rather than `lo` because a smaller east offset makes a later
  // instant, and the pre-transition offset is the smaller one going forward.)
  return {
    instant: disambiguation === "reject" ? NaN : hi,
    kind: "gap",
    earlier: lo,
    later: hi,
  };
}

/** Parts read as UTC. Split out because the 0-99 year rule bites here too. */
function utcFromParts(p: ZoneWallClock): number {
  const ms = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second ?? 0,
  );
  return p.year >= 0 && p.year < 100
    ? new Date(ms).setUTCFullYear(p.year)
    : ms;
}

/** Does `instant` read as exactly these parts in this zone? */
function readsAs(
  instant: number,
  timeZone: string,
  parts: ZoneWallClock,
): boolean {
  const w = wallClockIn(instant, timeZone);
  return (
    w.year === parts.year &&
    w.month === parts.month &&
    w.day === parts.day &&
    w.hour === parts.hour &&
    w.minute === parts.minute &&
    w.second === (parts.second ?? 0)
  );
}

/**
 * The instant at which a clock in `timeZone` reads `parts`.
 *
 * The inverse of `wallClockIn`, with the gap and the overlap resolved by the
 * documented `disambiguation` policy — see {@link Disambiguation}. Returns
 * `NaN` only for `"reject"`, or for an unknown zone.
 *
 * `parts` is normalised the way `Date.UTC` normalises: month 13 is January of
 * the next year, day 0 is the last day of the previous month, minute 90 is an
 * hour and a half. That is deliberate — it's what makes "the same wall time
 * tomorrow" a `day + 1` away rather than a special case.
 */
export function instantFromWallClock(
  parts: ZoneWallClock,
  timeZone: string,
  disambiguation: Disambiguation = "compatible",
): number {
  if (!isValidTimeZone(timeZone)) return NaN;
  return resolveWallClock(parts, timeZone, disambiguation).instant;
}

/* ────────────────────────────────────────────────────────────────────
   The zoned proxy Date — see the file header
   ──────────────────────────────────────────────────────────────────── */

/**
 * A `Date` whose LOCAL getters read `timeZone`'s wall clock at `instant`.
 *
 * This is the bridge that lets `displayTimeZone` exist without threading a
 * zone through every date helper in the codebase: hand a proxy to
 * `startOfLocalDay`, `minutesOfDate`, `daysBetween` or `resolveView` and they
 * answer in the display zone.
 *
 * **A proxy is not a moment.** `getTime()` on one is a fiction; convert back
 * with `unzonedInstant`. Precision is seconds. And when `timeZone` is the
 * browser's own zone this returns a plain `new Date(ms)` — the identity, at
 * full precision, for the default configuration.
 */
export function zonedDate(instant: InstantLike, timeZone: string): Date {
  const ms = toMs(instant);
  if (Number.isNaN(ms)) return new Date(NaN);
  if (sameZone(timeZone, localZone())) return new Date(ms);
  const w = wallClockIn(ms, timeZone);
  const d = new Date(
    w.year,
    w.month - 1,
    w.day,
    w.hour,
    w.minute,
    w.second,
    0,
  );
  // the `Date(y, …)` constructor maps 0-99 to 1900+n
  if (w.year >= 0 && w.year < 100) d.setFullYear(w.year);
  return d;
}

/**
 * The inverse of `zonedDate`: the instant at which `timeZone` reads the wall
 * clock this proxy carries. Epoch milliseconds, or `NaN` for an invalid date.
 *
 * Gap and overlap resolve by {@link Disambiguation}, which is how a drag that
 * drops an event onto a nonexistent wall time still commits something sane.
 */
export function unzonedInstant(
  proxy: Date,
  timeZone: string,
  disambiguation: Disambiguation = "compatible",
): number {
  const t = proxy.getTime();
  if (Number.isNaN(t)) return NaN;
  if (sameZone(timeZone, localZone())) return t;
  return instantFromWallClock(
    {
      year: proxy.getFullYear(),
      month: proxy.getMonth() + 1,
      day: proxy.getDate(),
      hour: proxy.getHours(),
      minute: proxy.getMinutes(),
      second: proxy.getSeconds(),
    },
    timeZone,
    disambiguation,
  );
}

/**
 * An offset-qualified `Instant` for a moment, written with `timeZone`'s
 * offset — `"2026-08-07T09:00:00+01:00"`.
 *
 * Same shape `formatInstant` produces for the browser zone, and it round-trips
 * through `parseInstant` to the same moment. This is what a commit stores when
 * the calendar is being displayed in a zone other than the viewer's: the
 * moment is unambiguous either way, but the offset that comes back tells a
 * reader which clock the event was drawn against.
 */
export function formatInstantInZone(
  instant: InstantLike,
  timeZone: string,
): Instant {
  const ms = toMs(instant);
  if (Number.isNaN(ms)) return "";
  const w = wallClockIn(ms, timeZone);
  const y =
    w.year < 0
      ? `-${String(-w.year).padStart(6, "0")}`
      : w.year > 9999
        ? `+${String(w.year).padStart(6, "0")}`
        : String(w.year).padStart(4, "0");
  const off = zoneOffsetMinutes(ms, timeZone);
  const zone =
    off === 0
      ? "Z"
      : `${off < 0 ? "-" : "+"}${pad2(Math.floor(Math.abs(off) / 60))}:${pad2(Math.abs(off) % 60)}`;
  return (
    `${y}-${pad2(w.month)}-${pad2(w.day)}` +
    `T${pad2(w.hour)}:${pad2(w.minute)}:${pad2(w.second)}${zone}`
  );
}

/* ────────────────────────────────────────────────────────────────────
   Labels
   ──────────────────────────────────────────────────────────────────── */

/**
 * Short zone label for a heading — `"BST"`, `"PDT"`, `"GMT+5:30"`.
 * `Intl` already picks the DST-correct abbreviation for the instant, which is
 * the whole reason this takes one.
 *
 * The exact string is ICU-build dependent (Node renders British summer time as
 * `"GMT+1"` where browsers usually say `"BST"`), so treat it as a label, never
 * as an identifier.
 */
export function zoneAbbr(instant: InstantLike, timeZone: string): string {
  const ms = toMs(instant);
  try {
    const part = formatter(`abbr:${timeZone}`, () =>
      new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" }),
    )
      .formatToParts(new Date(ms))
      .find((p) => p.type === "timeZoneName");
    if (part) return part.value;
  } catch {
    /* unknown zone — fall through to the id */
  }
  return zoneCityLabel(timeZone);
}

/**
 * The long name — `"British Summer Time"`. Falls back to the city label,
 * because not every zone has one in every ICU build.
 */
export function zoneLongName(
  instant: InstantLike,
  timeZone: string,
  locale?: string,
): string {
  try {
    const part = formatter(`long:${locale ?? ""}:${timeZone}`, () =>
      new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "long" }),
    )
      .formatToParts(new Date(toMs(instant)))
      .find((p) => p.type === "timeZoneName");
    if (part) return part.value;
  } catch {
    /* fall through */
  }
  return zoneCityLabel(timeZone);
}

/**
 * A gutter row's label — `"9 AM"`, `"12:45 AM"`, `"09"`, `"17:45"`.
 *
 * Minutes are dropped when the row is on the hour, which is what makes a
 * whole-hour column read as an axis rather than a table. A zone offset by a
 * fraction of an hour keeps them, because that IS the answer: 5:30 PM in
 * Kolkata sits against the 12:00 rule and pretending otherwise is the bug
 * this whole file exists to avoid.
 *
 * Hand-rolled rather than routed through `Intl` on purpose: it is called once
 * per hour per zone per render, the two forms are fully specified, and the
 * legacy 12-hour output has to stay byte-identical.
 */
export function hourLabel(
  hour: number,
  minute: number,
  hour12: boolean,
): string {
  if (!hour12) {
    return minute === 0 ? pad2(hour) : `${pad2(hour)}:${pad2(minute)}`;
  }
  const period = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? `${h} ${period}` : `${h}:${pad2(minute)} ${period}`;
}

/** `"Europe/London"` → `"London"`, `"America/New_York"` → `"New York"`. */
export function zoneCityLabel(timeZone: string): string {
  const tail = timeZone.split("/").pop() ?? timeZone;
  return tail.replace(/_/g, " ");
}

/**
 * Format a moment as it reads in a zone. A thin, cached wrapper over
 * `toLocaleString` — its only job is to make "in this zone" the required
 * argument rather than an option you can forget.
 */
export function formatInZone(
  instant: InstantLike,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" },
  locale?: string,
): string {
  const ms = toMs(instant);
  if (Number.isNaN(ms)) return "";
  try {
    return formatter(
      `f:${locale ?? ""}:${timeZone}:${JSON.stringify(options)}`,
      () => new Intl.DateTimeFormat(locale, { ...options, timeZone }),
    ).format(new Date(ms));
  } catch {
    return "";
  }
}

/* ────────────────────────────────────────────────────────────────────
   Zone lists — for a picker
   ──────────────────────────────────────────────────────────────────── */

/** One row of a zone picker. */
export interface ZoneOption {
  /** IANA id — the value */
  id: string;
  /** what to show: the city, de-underscored */
  label: string;
  /** the zone's group, i.e. the part before the slash */
  region: string;
}

/**
 * A curated shortlist for a picker's default state: the zones people actually
 * pick, plus deliberate coverage of the ones that break naive arithmetic —
 * Kolkata (+5:30), Kathmandu (+5:45), Chatham (+12:45), Adelaide (+9:30 with
 * DST), Lord Howe (a 30-minute DST transition), Sydney (southern-hemisphere
 * DST), Kiritimati (+14) and Honolulu (-10) at the ends of the line.
 *
 * `listAllZones()` is the full set for a search field; this is what to show
 * before someone types.
 */
export const COMMON_ZONES: readonly string[] = [
  "UTC",
  "Pacific/Honolulu",
  "America/Anchorage",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Sao_Paulo",
  "Atlantic/Reykjavik",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Amsterdam",
  "Europe/Warsaw",
  "Europe/Athens",
  "Europe/Kyiv",
  "Europe/Istanbul",
  "Europe/Moscow",
  "Africa/Lagos",
  "Africa/Cairo",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Asia/Jerusalem",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Kathmandu",
  "Asia/Dhaka",
  "Asia/Bangkok",
  "Asia/Jakarta",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Perth",
  "Australia/Adelaide",
  "Australia/Brisbane",
  "Australia/Sydney",
  "Australia/Lord_Howe",
  "Pacific/Auckland",
  "Pacific/Chatham",
  "Pacific/Kiritimati",
];

const toOption = (id: string): ZoneOption => ({
  id,
  label: zoneCityLabel(id),
  region: id.includes("/") ? id.split("/")[0] : "Other",
});

/** The curated shortlist, as picker rows. Unknown ids are filtered out. */
export function listCommonZones(): ZoneOption[] {
  return COMMON_ZONES.filter(isValidTimeZone).map(toOption);
}

/**
 * Every zone the runtime knows, as picker rows, sorted by id.
 *
 * `Intl.supportedValuesOf` is the source when it exists (Node 18+, every
 * evergreen browser); older runtimes get the curated list, which is a
 * degraded picker rather than a broken one.
 *
 * The curated list is merged in FIRST and wins on collisions, because ICU
 * hands back whichever alias its build canonicalises to — a picker offering
 * "Calcutta" and "Kiev" in 2026 looks broken even though the zones are right.
 * Deduping is by `canonicalZone`, so no zone appears twice under two names.
 */
export function listAllZones(): ZoneOption[] {
  const byCanonical = new Map<string, string>();
  for (const id of COMMON_ZONES) {
    if (isValidTimeZone(id)) byCanonical.set(canonicalZone(id), id);
  }
  const withSupported = Intl as typeof Intl & {
    supportedValuesOf?: (key: string) => string[];
  };
  try {
    for (const id of withSupported.supportedValuesOf?.("timeZone") ?? []) {
      const key = canonicalZone(id);
      if (!byCanonical.has(key)) byCanonical.set(key, id);
    }
  } catch {
    /* no supportedValuesOf — the curated list is the whole picker */
  }
  return [...byCanonical.values()].sort().map(toOption);
}

/**
 * Zone rows matching a query, ranked: a city-name prefix first, then any
 * substring of the id. An empty query returns the curated shortlist, which is
 * what a picker should show before anyone types.
 */
export function searchZones(query: string, pool?: ZoneOption[]): ZoneOption[] {
  const q = query.trim().toLowerCase().replace(/[\s_]+/g, " ");
  if (!q) return pool ?? listCommonZones();
  const rows = pool ?? listAllZones();
  const scored: { row: ZoneOption; score: number }[] = [];
  for (const row of rows) {
    const label = row.label.toLowerCase();
    const id = row.id.toLowerCase().replace(/_/g, " ");
    if (label.startsWith(q)) scored.push({ row, score: 0 });
    else if (label.includes(q)) scored.push({ row, score: 1 });
    else if (id.includes(q)) scored.push({ row, score: 2 });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.row.label.localeCompare(b.row.label))
    .map((s) => s.row);
}

/* ────────────────────────────────────────────────────────────────────
   Gutter columns — shared by the config and the multi-tz gutter
   ──────────────────────────────────────────────────────────────────── */

/** One extra zone column in the gutter. */
export interface TimeZoneColumn {
  /** IANA zone id, e.g. `"Asia/Tokyo"` */
  timeZone: string;
  /** Override the auto-derived heading (`"BST"`, `"JST"`, …) */
  label?: string;
}

/** `"Asia/Tokyo"` or `{ timeZone: "Asia/Tokyo" }` → the object form. */
export const normalizeZoneColumn = (
  z: string | TimeZoneColumn,
): TimeZoneColumn => (typeof z === "string" ? { timeZone: z } : z);

/**
 * Normalise a zone-column list: object form, unknown zones dropped,
 * duplicates removed. Dropping rather than throwing for the same reason
 * `coerceTimeZone` does.
 */
export function normalizeZoneColumns(
  zones: readonly (string | TimeZoneColumn)[] | undefined,
): TimeZoneColumn[] {
  if (!zones?.length) return [];
  const out: TimeZoneColumn[] = [];
  const seen = new Set<string>();
  for (const z of zones) {
    const col = normalizeZoneColumn(z);
    if (!isValidTimeZone(col.timeZone) || seen.has(col.timeZone)) continue;
    seen.add(col.timeZone);
    out.push(col);
  }
  return out;
}

/* ────────────────────────────────────────────────────────────────────
   Per-event zones — what `CalEvent.timeZone` means
   ──────────────────────────────────────────────────────────────────── */

/**
 * Is this event's authored zone worth showing?
 *
 * `CalEvent.timeZone` is the zone the event's wall-clock time was AUTHORED in
 * (see the field's doc). It is provenance, not placement: the instants alone
 * decide where the block draws. So it earns UI only when it disagrees with the
 * zone the grid is currently drawn in — a London meeting shown on a London
 * grid needs no annotation, and the same meeting shown on a Tokyo grid does.
 *
 * Two zones that merely happen to share an offset today still count as
 * different: Europe/London and Europe/Lisbon agree all year and diverge the
 * moment either changes its rules.
 */
export function isForeignZone(
  eventZone: string | undefined,
  displayZone: string,
): boolean {
  return !!eventZone && isValidTimeZone(eventZone) && !sameZone(eventZone, displayZone);
}

/**
 * `"9:00 AM"` — the event's own clock, in its authored zone. What the panel
 * shows underneath the display-zone time when the two disagree.
 */
export function formatAuthoredTime(
  instant: InstantLike,
  eventZone: string,
  opts: { locale?: string; hour12?: boolean } = {},
): string {
  return formatInZone(
    instant,
    eventZone,
    {
      hour: "numeric",
      minute: "2-digit",
      ...(opts.hour12 === undefined ? {} : { hour12: opts.hour12 }),
    },
    opts.locale,
  );
}

/**
 * `"9:00 AM – 10:00 AM GMT+1 · London"` — the whole authored-zone annotation
 * as one string, for a panel row or an event's accessible name.
 *
 * Returns `""` when there is nothing to say: no authored zone, an authored
 * zone the runtime doesn't know, or one that matches the display zone.
 */
export function describeAuthoredZone(
  start: InstantLike,
  end: InstantLike,
  eventZone: string | undefined,
  displayZone: string,
  opts: { locale?: string; hour12?: boolean } = {},
): string {
  if (!isForeignZone(eventZone, displayZone)) return "";
  const zone = eventZone!;
  const a = formatAuthoredTime(start, zone, opts);
  const b = formatAuthoredTime(end, zone, opts);
  return `${a} – ${b} ${zoneAbbr(start, zone)} · ${zoneCityLabel(zone)}`;
}
