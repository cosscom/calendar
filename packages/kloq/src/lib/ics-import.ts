/**
 * iCalendar **import** — the inverse of `lib/ics.ts`, which could only ever
 * export.
 *
 * Pure: text in, `CalEvent[]` out — no DOM, no fetch, and no clock at all,
 * so the same bytes always produce the same events. That makes it the
 * data half of the import/sync seam — a host wires it to a file input, a
 * drop target, a subscribed URL or a webhook payload, and the component
 * never learns where the bytes came from.
 *
 * The governing rule is **skip, don't guess**. Anything this parser can't
 * represent in `CalEvent` is dropped and reported in `ICSImportResult.skipped`
 * rather than approximated into a wrong event. The one deliberate exception
 * is `TZID` (see `parseICSDateValue`), where dropping every zoned event would
 * mean refusing most real-world files.
 *
 * Times land as LOCAL wall-clock instants, the clock the grid is drawn in:
 * a UTC (`Z`) value is converted exactly, a floating value is read as local.
 */

import {
  addDays,
  formatInstant,
  instantPlus,
  parseInstant,
  toDateOnlyString,
  type AttendeeStatus,
  type CalEvent,
  type Instant,
} from "./calendar-types";
import type { CalendarColor } from "./calendar-sources";
import { MINUTES_PER_DAY } from "./date-math";

/* ────────────────────────────────────────────────────────────────────
   Lexing: unfold → content lines
   ──────────────────────────────────────────────────────────────────── */

/**
 * Undo RFC 5545 §3.1 folding — the exact inverse of `foldLine` in `ics.ts`.
 *
 * A line beginning with a space or a horizontal tab is a continuation of the
 * previous one; exactly one leading character is removed and the rest is
 * appended with no separator. Accepts CRLF, bare LF and bare CR, because
 * files arrive through copy-paste and text editors as often as over the wire.
 *
 * Blank lines are dropped, but only *after* unfolding: a folded line whose
 * continuation is a single space carries a real space.
 */
export function unfoldICS(text: string): string[] {
  // strip a UTF-8 BOM; it would otherwise become part of the first name
  const src = text.replace(/^﻿/, "");
  const out: string[] = [];
  for (const raw of src.split(/\r\n|\n|\r/)) {
    if (raw.startsWith(" ") || raw.startsWith("\t")) {
      if (out.length > 0) {
        out[out.length - 1] += raw.slice(1);
        continue;
      }
      // a continuation with nothing to continue: keep the text, lose the fold
      out.push(raw.slice(1));
      continue;
    }
    out.push(raw);
  }
  return out.filter((l) => l.trim() !== "");
}

/** One parsed content line: `NAME;PARAM=v:value`. */
export interface ICSContentLine {
  /** upper-cased property name */
  name: string;
  /** upper-cased param names → values, already caret- and quote-decoded */
  params: Record<string, string>;
  /** raw value, still TEXT-escaped */
  value: string;
}

/**
 * RFC 6868 param-value decoding: `^n` newline, `^^` caret, `^'` double quote.
 * Anything else after a caret is left alone, per the spec's own advice.
 */
function unescapeParam(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "^" || i + 1 >= s.length) {
      out += s[i];
      continue;
    }
    const next = s[++i];
    out += next === "n" ? "\n" : next === "^" ? "^" : next === "'" ? '"' : "^" + next;
  }
  return out;
}

/**
 * Split a content line into name, params and value.
 *
 * The colon and semicolons that matter are the ones OUTSIDE a quoted param
 * value — `ATTENDEE;CN="Ito, Dana":mailto:d@x` has three colons and a comma
 * that mean nothing structurally. Returns `null` for a line with no colon at
 * all, which is malformed and gets dropped by the caller.
 */
export function parseContentLine(line: string): ICSContentLine | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon === -1) return null;

  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);

  const parts: string[] = [];
  let cur = "";
  quoted = false;
  for (const c of head) {
    if (c === '"') {
      quoted = !quoted;
      cur += c;
    } else if (c === ";" && !quoted) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);

  const name = (parts.shift() ?? "").trim().toUpperCase();
  if (name === "") return null;

  const params: Record<string, string> = {};
  for (const p of parts) {
    const eq = p.indexOf("=");
    if (eq === -1) continue;
    const key = p.slice(0, eq).trim().toUpperCase();
    let v = p.slice(eq + 1).trim();
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2)
      v = v.slice(1, -1);
    params[key] = unescapeParam(v);
  }
  return { name, params, value };
}

/**
 * RFC 5545 TEXT unescaping — the inverse of `escapeText` in `ics.ts`.
 *
 * Single left-to-right pass, never a chain of `.replace()`: `\\n` is a
 * literal backslash followed by an `n`, and a naive replace order turns it
 * into a newline. `\N` is a newline too (the spec allows either case).
 */
export function unescapeText(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "\\" || i + 1 >= s.length) {
      out += s[i];
      continue;
    }
    const next = s[++i];
    out +=
      next === "n" || next === "N"
        ? "\n"
        : next === "\\" || next === ";" || next === "," || next === ":"
          ? next
          : // unknown escape: keep both characters rather than eat the backslash
            "\\" + next;
  }
  return out;
}

/* ────────────────────────────────────────────────────────────────────
   Dates
   ──────────────────────────────────────────────────────────────────── */

const DATE_VALUE = /^(\d{4})(\d{2})(\d{2})$/;
const DATE_TIME_VALUE = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/;

export interface ICSDate {
  /** the instant, in the vocabulary `CalEvent` stores */
  instant: Instant;
  /** date-only (all-day) rather than a moment */
  dateOnly: boolean;
  /** the `TZID` param, when the value carried one */
  tzid?: string;
}

/**
 * Parse a `DTSTART`/`DTEND`/`RECURRENCE-ID` value. `null` when the value
 * isn't a form the spec defines — the caller then skips the whole event
 * rather than inventing a date.
 *
 * Three forms, three treatments:
 *  - `20260807`              → a calendar day (all-day)
 *  - `20260807T090000Z`      → UTC, converted exactly to local
 *  - `20260807T090000`       → floating; read as local wall clock
 *
 * **`TZID` is the one place this file approximates.** A named zone can't be
 * resolved without a tz database, and the component doesn't ship one — but
 * dropping every zoned event would reject most files real calendars emit. So
 * the wall clock is read as local (correct whenever the file's zone is the
 * viewer's, which is the overwhelmingly common case) and the zone name is
 * preserved verbatim on `CalEvent.timeZone`, the field reserved for exactly
 * this. Every such event is reported in `ICSImportResult.warnings`.
 */
export function parseICSDateValue(
  value: string,
  params: Record<string, string> = {},
): ICSDate | null {
  const v = value.trim();
  const tzid = params.TZID;

  const d = DATE_VALUE.exec(v);
  if (d) {
    // VALUE=DATE-TIME with an 8-digit value is malformed; the value shape is
    // authoritative either way, so an all-day value stays all-day
    return {
      instant: `${d[1]}-${d[2]}-${d[3]}`,
      dateOnly: true,
      ...(tzid ? { tzid } : {}),
    };
  }

  const t = DATE_TIME_VALUE.exec(v);
  if (!t) return null;
  const [, y, mo, da, h, mi, s, z] = t;
  const parts = [y, mo, da, h, mi, s].map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  // hour 24 (`T240000`) is legal in some producers' output and normalises to
  // 00:00 the next day through either constructor
  const date = z
    ? new Date(
        Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]),
      )
    : new Date(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]);
  if (Number.isNaN(date.getTime())) return null;

  // `VALUE=DATE` on a date-time value: the param wins, and the clock is lost
  if (params.VALUE?.toUpperCase() === "DATE")
    return { instant: toDateOnlyString(date), dateOnly: true, ...(tzid ? { tzid } : {}) };

  return { instant: formatInstant(date), dateOnly: false, ...(tzid ? { tzid } : {}) };
}

const DURATION = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/**
 * RFC 5545 `DURATION` → whole minutes (seconds round to the nearest minute,
 * because the grid's unit is a minute and always has been). `null` when the
 * value isn't a duration at all.
 */
export function parseICSDuration(value: string): number | null {
  const m = DURATION.exec(value.trim());
  if (!m) return null;
  const [, sign, w, d, h, mi, s] = m;
  if (!w && !d && !h && !mi && !s) return null; // bare "P" is not a duration
  const minutes =
    Number(w ?? 0) * 7 * MINUTES_PER_DAY +
    Number(d ?? 0) * MINUTES_PER_DAY +
    Number(h ?? 0) * 60 +
    Number(mi ?? 0) +
    Math.round(Number(s ?? 0) / 60);
  return sign === "-" ? -minutes : minutes;
}

/* ────────────────────────────────────────────────────────────────────
   Import
   ──────────────────────────────────────────────────────────────────── */

/** Something the file contained and this parser refused to represent. */
export interface ICSSkip {
  /** what was dropped — a component name, a property name, or an event */
  what: string;
  /** why, in words a human can act on */
  reason: string;
  /** the `UID` it belonged to, when the drop was event-scoped */
  uid?: string;
}

export interface ICSImportOptions {
  /**
   * Colour for imported events — ICS has no colour the palette can honour.
   * Default `"blue"`. Assign per-calendar colours through
   * `calendarId` + `resolveEventColor` instead of guessing here.
   */
  color?: CalendarColor;
  /** Stamped on every imported event, so an import lands on one calendar. */
  calendarId?: string;
  /** Prepended to every generated id — namespaces one import against another. */
  idPrefix?: string;
  /**
   * `UID` → `CalEvent.id`. Default: the UID verbatim, which is what makes an
   * import idempotent and a re-import an update rather than a duplicate.
   */
  uidToId?: (uid: string) => string;
  /**
   * Minutes to use when a timed event has no `DTEND` and no `DURATION`.
   * RFC 5545 says such an event is zero-length; a zero-height block is
   * unusable, so this is a deliberate, visible default (60).
   */
  defaultDurationMinutes?: number;
}

export interface ICSImportResult {
  events: CalEvent[];
  /** everything dropped, deduped — see `ICSSkip` */
  skipped: ICSSkip[];
  /** kept, but not exactly: today only the `TZID` approximation */
  warnings: ICSSkip[];
}

/** Properties this parser reads. Anything else is reported, never guessed. */
const HANDLED = new Set([
  "UID",
  "DTSTART",
  "DTEND",
  "DURATION",
  "SUMMARY",
  "DESCRIPTION",
  "LOCATION",
  "URL",
  "ATTENDEE",
  "ORGANIZER",
  "RRULE",
  "TRANSP",
  "STATUS",
]);

/**
 * Properties that carry no information `CalEvent` is missing — bookkeeping,
 * not content. Silently ignored so the skip list stays actionable.
 */
const IGNORED = new Set([
  "DTSTAMP",
  "CREATED",
  "LAST-MODIFIED",
  "SEQUENCE",
  "PRODID",
  "VERSION",
  "CALSCALE",
  "METHOD",
  "X-WR-CALNAME",
  "X-WR-TIMEZONE",
  "X-WR-CALDESC",
]);

const PARTSTAT: Record<string, AttendeeStatus> = {
  ACCEPTED: "accepted",
  DECLINED: "declined",
  TENTATIVE: "tentative",
  "NEEDS-ACTION": "pending",
};

/** `mailto:` is case-insensitive and optional in the wild. */
const emailOf = (value: string) => value.trim().replace(/^mailto:/i, "");

/**
 * Parse an iCalendar document into store events.
 *
 * Never throws: malformed input yields fewer events and more `skipped`
 * entries. That is the contract a file input needs — a user dropping a
 * corrupt `.ics` gets a report, not a stack trace.
 */
export function parseICS(
  text: string,
  options: ICSImportOptions = {},
): ICSImportResult {
  const {
    color = "blue",
    calendarId,
    idPrefix = "",
    uidToId = (uid: string) => uid,
    defaultDurationMinutes = 60,
  } = options;

  const events: CalEvent[] = [];
  const skipped: ICSSkip[] = [];
  const warnings: ICSSkip[] = [];
  const seenSkips = new Set<string>();
  const note = (list: ICSSkip[], skip: ICSSkip) => {
    const key = `${skip.what}|${skip.reason}|${skip.uid ?? ""}`;
    if (seenSkips.has(key)) return;
    seenSkips.add(key);
    list.push(skip);
  };

  /** component stack; `[]` outside VCALENDAR */
  const stack: string[] = [];
  let current: ICSContentLine[] | null = null;
  const usedIds = new Set<string>();
  let generated = 0;

  const finish = (props: ICSContentLine[]) => {
    const built = buildEvent(props, {
      color,
      calendarId,
      idPrefix,
      uidToId,
      defaultDurationMinutes,
      note: (list, s) => note(list === "skip" ? skipped : warnings, s),
      nextGeneratedId: () => `${idPrefix}imported-${++generated}`,
      usedIds,
    });
    if (built) events.push(built);
  };

  for (const line of unfoldICS(text)) {
    const cl = parseContentLine(line);
    if (!cl) {
      note(skipped, { what: line.slice(0, 40), reason: "not a content line" });
      continue;
    }

    if (cl.name === "BEGIN") {
      const comp = cl.value.trim().toUpperCase();
      stack.push(comp);
      if (comp === "VEVENT" && current === null) current = [];
      else if (comp === "VALARM")
        note(skipped, {
          what: "VALARM",
          reason: "reminders aren't modelled yet (roadmap item 14)",
        });
      else if (comp === "VTIMEZONE")
        note(skipped, {
          what: "VTIMEZONE",
          reason: "zone rules aren't interpreted; times are read as local",
        });
      else if (comp === "VTODO" || comp === "VJOURNAL" || comp === "VFREEBUSY")
        note(skipped, {
          what: comp,
          reason: "only VEVENT maps onto CalEvent",
        });
      continue;
    }

    if (cl.name === "END") {
      const closed = stack.pop();
      if (closed === "VEVENT" && current !== null) {
        finish(current);
        current = null;
      }
      continue;
    }

    // properties of a nested component (VALARM inside VEVENT, VTIMEZONE
    // rules) must never be read as the event's own
    if (current !== null && stack[stack.length - 1] === "VEVENT")
      current.push(cl);
  }

  // an unterminated VEVENT still has usable content — take it and say so
  if (current !== null) {
    note(skipped, { what: "VEVENT", reason: "missing END:VEVENT" });
    finish(current);
  }

  return { events, skipped, warnings };
}

interface BuildContext {
  color: CalendarColor;
  calendarId?: string;
  idPrefix: string;
  uidToId: (uid: string) => string;
  defaultDurationMinutes: number;
  note: (list: "skip" | "warn", skip: ICSSkip) => void;
  nextGeneratedId: () => string;
  usedIds: Set<string>;
}

function buildEvent(
  props: ICSContentLine[],
  ctx: BuildContext,
): CalEvent | null {
  const first = (name: string) => props.find((p) => p.name === name);
  const all = (name: string) => props.filter((p) => p.name === name);

  const uid = first("UID")?.value.trim();

  const status = first("STATUS")?.value.trim().toUpperCase();
  if (status === "CANCELLED") {
    ctx.note("skip", {
      what: "VEVENT",
      reason: "STATUS:CANCELLED — a cancelled event has no block to draw",
      uid,
    });
    return null;
  }

  if (first("RECURRENCE-ID")) {
    ctx.note("skip", {
      what: "RECURRENCE-ID",
      reason:
        "per-instance overrides need instance semantics (roadmap item 11c)",
      uid,
    });
    return null;
  }

  const dtstartLine = first("DTSTART");
  if (!dtstartLine) {
    ctx.note("skip", {
      what: "VEVENT",
      reason: "no DTSTART — an event with no start can't be placed",
      uid,
    });
    return null;
  }
  const dtstart = parseICSDateValue(dtstartLine.value, dtstartLine.params);
  if (!dtstart) {
    ctx.note("skip", {
      what: "DTSTART",
      reason: `unparseable value "${dtstartLine.value.slice(0, 32)}"`,
      uid,
    });
    return null;
  }

  const dtendLine = first("DTEND");
  const dtend = dtendLine
    ? parseICSDateValue(dtendLine.value, dtendLine.params)
    : null;
  if (dtendLine && !dtend)
    ctx.note("skip", {
      what: "DTEND",
      reason: `unparseable value "${dtendLine.value.slice(0, 32)}"`,
      uid,
    });

  const durationLine = first("DURATION");
  const duration = durationLine ? parseICSDuration(durationLine.value) : null;
  if (durationLine && duration === null)
    ctx.note("skip", {
      what: "DURATION",
      reason: `unparseable value "${durationLine.value.slice(0, 32)}"`,
      uid,
    });

  if (dtstart.tzid)
    ctx.note("warn", {
      what: "TZID",
      reason: `"${dtstart.tzid}" read as local wall-clock time and preserved on CalEvent.timeZone`,
      uid,
    });

  /* ── when ── */

  let when: Pick<CalEvent, "allDay" | "start" | "end">;
  if (dtstart.dateOnly) {
    // all-day: `end` is EXCLUSIVE in both RFC 5545 and CalEvent, so a
    // date-only DTEND passes straight through untouched
    const startDay = new Date(parseInstant(dtstart.instant));
    let end: Instant;
    if (dtend?.dateOnly) end = dtend.instant;
    else if (dtend) end = toDateOnlyString(new Date(parseInstant(dtend.instant)));
    else if (duration !== null && duration > 0)
      end = toDateOnlyString(
        addDays(startDay, Math.max(1, Math.round(duration / MINUTES_PER_DAY))),
      );
    else end = toDateOnlyString(addDays(startDay, 1));

    if (parseInstant(end) <= parseInstant(dtstart.instant)) {
      ctx.note("warn", {
        what: "DTEND",
        reason: "not after DTSTART; clamped to a single day",
        uid,
      });
      end = toDateOnlyString(addDays(startDay, 1));
    }
    when = { allDay: true, start: dtstart.instant, end };
  } else {
    let end: Instant;
    if (dtend && !dtend.dateOnly) end = dtend.instant;
    else if (dtend) {
      // DTSTART is a moment but DTEND is a day: the pair is incoherent
      ctx.note("warn", {
        what: "DTEND",
        reason: "date-only DTEND on a timed DTSTART; duration defaulted",
        uid,
      });
      end = instantPlus(dtstart.instant, ctx.defaultDurationMinutes);
    } else if (duration !== null && duration > 0)
      end = instantPlus(dtstart.instant, duration);
    else {
      if (duration === null && !durationLine)
        ctx.note("warn", {
          what: "DTEND",
          reason: `absent; defaulted to ${ctx.defaultDurationMinutes} minutes`,
          uid,
        });
      end = instantPlus(dtstart.instant, ctx.defaultDurationMinutes);
    }

    if (parseInstant(end) <= parseInstant(dtstart.instant)) {
      ctx.note("warn", {
        what: "DTEND",
        reason: `not after DTSTART; defaulted to ${ctx.defaultDurationMinutes} minutes`,
        uid,
      });
      end = instantPlus(dtstart.instant, ctx.defaultDurationMinutes);
    }
    when = { allDay: false, start: dtstart.instant, end };
  }

  /* ── identity ── */

  let id = uid ? `${ctx.idPrefix}${ctx.uidToId(uid)}` : ctx.nextGeneratedId();
  if (ctx.usedIds.has(id)) {
    // duplicate UIDs happen; two events sharing an id would make selection,
    // history and persistence all ambiguous
    let n = 2;
    while (ctx.usedIds.has(`${id}-${n}`)) n++;
    ctx.note("warn", { what: "UID", reason: "duplicate; suffixed", uid });
    id = `${id}-${n}`;
  }
  ctx.usedIds.add(id);

  /* ── content ── */

  const text = (name: string) => {
    const line = first(name);
    return line ? unescapeText(line.value).trim() || undefined : undefined;
  };

  const attendees = all("ATTENDEE")
    .map((a) => {
      const email = emailOf(a.value);
      if (!email) return null;
      const name = a.params.CN?.trim();
      const status = PARTSTAT[a.params.PARTSTAT?.toUpperCase() ?? ""];
      const optional = a.params.ROLE?.toUpperCase() === "OPT-PARTICIPANT";
      return {
        email,
        ...(name ? { name } : {}),
        ...(status ? { status } : {}),
        ...(optional ? { optional: true } : {}),
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);

  // ORGANIZER is a CAL-ADDRESS like ATTENDEE — same mailto: handling.
  // `CalEvent.organizer` is a bare address, so CN is dropped rather than
  // invented into a name field that doesn't exist for organisers.
  const organizerLine = first("ORGANIZER");
  const organizer = organizerLine ? emailOf(organizerLine.value) : undefined;

  const transp = first("TRANSP")?.value.trim().toUpperCase();
  const rrule = first("RRULE")?.value.trim();
  // URL is a URI value, not TEXT — it is never backslash-escaped
  const url = first("URL")?.value.trim();

  /* ── report what we walked past ── */

  for (const p of props)
    if (!HANDLED.has(p.name) && !IGNORED.has(p.name))
      ctx.note("skip", {
        what: p.name,
        reason: p.name.startsWith("X-")
          ? "vendor extension — no CalEvent field to hold it"
          : "no CalEvent field to hold it",
      });

  const event = {
    id,
    title: text("SUMMARY") ?? "Untitled",
    color: ctx.color,
    ...when,
    ...(text("DESCRIPTION") ? { description: text("DESCRIPTION") } : {}),
    ...(text("LOCATION") ? { location: text("LOCATION") } : {}),
    ...(url ? { meetingUrl: url } : {}),
    ...(attendees.length ? { attendees } : {}),
    ...(organizer ? { organizer } : {}),
    ...(transp === "TRANSPARENT" ? { busy: false } : {}),
    ...(rrule ? { rrule } : {}),
    ...(ctx.calendarId ? { calendarId: ctx.calendarId } : {}),
    ...(dtstart.tzid ? { timeZone: dtstart.tzid } : {}),
  } as CalEvent;

  return event;
}
