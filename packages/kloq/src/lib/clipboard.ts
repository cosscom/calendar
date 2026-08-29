/**
 * clipboard — copy/cut/paste as real interchange, not a private variable.
 *
 * An internal buffer would have been ten lines and would have been wrong.
 * Copying an event out of a calendar and pasting it into an email should
 * produce something a human can read; pasting a `.ics` snippet a colleague
 * mailed you should produce an event. So the copy path writes TWO flavours —
 *
 *   - `text/calendar` — a real multi-`VEVENT` `VCALENDAR` from `toICS`
 *   - `text/plain`    — a human summary (title, day, range, place, link)
 *
 * — and the paste path sniffs for iCalendar in whatever it gets back and runs
 * it through `parseICS`. The internal buffer still exists, as the *fallback*:
 * the async Clipboard API is unavailable on insecure origins, absent in some
 * browsers, and permission-gated for reads in others. When any of that bites,
 * kloq→kloq copy/paste still works and only the interchange is lost.
 *
 * Everything above the IO boundary is pure and unit-tested: the two
 * serialisers, the sniffer, and `rebaseEvents` — the "where does a paste
 * land" arithmetic, which is the part with real bugs in it (DST, all-day
 * spans, multi-event relative offsets).
 */

import {
  addDays,
  daysBetween,
  formatInstant,
  instantPlus,
  isDateOnly,
  DEFAULT_EVENT_COLOR,
  minutesOfDate,
  parseInstant,
  startOfLocalDay,
  toDateOnlyString,
  wallMinutesBetween,
  type CalEvent,
  type Instant,
  type PlacedEvent,
  asPlacementId,
} from "./calendar-types";
import { newEventId } from "./calendar-store";
import { toICS, type ToICSOptions } from "./ics";
import { parseICS } from "./ics-import";
import { eventTitle } from "./event-text";

/** The interchange type. Read and written verbatim where the browser allows. */
export const ICS_MIME = "text/calendar";

/**
 * Chrome only permits a small allow-list of MIME types in `ClipboardItem`,
 * with `"web "`-prefixed custom formats as the documented escape hatch. We
 * write both: the real type for anything that honours it, the web-custom one
 * so a kloq→kloq paste is lossless even in Chrome.
 */
export const ICS_WEB_MIME = "web text/calendar";

/* ── serialisation (pure) ──────────────────────────────────────────── */

/**
 * `toICS` takes a `PlacedEvent` because every caller in the UI is holding one
 * — but it reads nothing off the placement except `id`, `title` and
 * `description`, and takes every date off `source`. The clipboard is holding
 * STORE events, so this is the adapter: real identity, zeroed geometry, and a
 * comment so nobody mistakes the zeros for a placement.
 */
function asPlaced(e: CalEvent): PlacedEvent {
  return {
    id: asPlacementId(e.id),
    title: e.title,
    description: e.description,
    color: e.color ?? DEFAULT_EVENT_COLOR,
    location: e.location,
    meetingUrl: e.meetingUrl,
    attendees: e.attendees,
    busy: e.busy,
    readOnly: e.readOnly,
    calendarId: e.calendarId,
    allDay: e.allDay === true,
    // geometry is unused by `toICS`; it reads dates off `source`
    dayIndex: 0,
    endDayIndex: 0,
    startMin: 0,
    endMin: 0,
    segment: { i: 0, n: 1 },
    source: e,
  };
}

const VEVENT_OPEN = "BEGIN:VEVENT";
const VEVENT_CLOSE = "END:VEVENT";

/**
 * One `VCALENDAR` carrying every copied event.
 *
 * Built by splicing the `VEVENT` blocks out of per-event `toICS` output rather
 * than by reimplementing it: `toICS` owns escaping, folding, the exclusive
 * all-day `DTEND` and the whole attendee/RRULE/TRANSP surface, and a second
 * copy of that would rot. Folding is per content line, so slicing whole lines
 * out of a folded document is safe.
 *
 * An empty selection yields `""`, not an empty calendar — there is nothing to
 * put on the clipboard, and writing a zero-event `VCALENDAR` would make a
 * "paste" that quietly does nothing.
 */
export function eventsToICS(
  events: readonly CalEvent[],
  opts: ToICSOptions = {},
): string {
  if (events.length === 0) return "";
  const blocks: string[] = [];
  for (const e of events) {
    const doc = toICS(asPlaced(e), opts);
    const lines = doc.split("\r\n");
    const from = lines.indexOf(VEVENT_OPEN);
    const to = lines.lastIndexOf(VEVENT_CLOSE);
    if (from < 0 || to < from) continue;
    blocks.push(...lines.slice(from, to + 1));
  }
  if (blocks.length === 0) return "";
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      `PRODID:-//${opts.prodId ?? "kloq"}//EN`,
      ...blocks,
      "END:VCALENDAR",
    ].join("\r\n") + "\r\n"
  );
}

export interface ClipboardTextOptions {
  /** BCP 47 tag for the date/time formatting; defaults to the runtime's. */
  locale?: string;
  /** 12- vs 24-hour clock; defaults to the locale's own preference. */
  hour12?: boolean;
  /**
   * Replace the whole per-event block. The default renders title, day+range,
   * location and meeting link; a host with its own i18n can take it over.
   */
  formatEvent?: (event: CalEvent) => string;
}

const dayFmt = (locale?: string) =>
  new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const timeFmt = (locale?: string, hour12?: boolean) =>
  new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    ...(hour12 === undefined ? {} : { hour12 }),
  });

/**
 * The human-readable flavour — what lands when you paste into an email.
 *
 * One block per event, blank-line separated:
 *
 * ```
 * Design review
 * Fri, 8 Aug 2026 · 13:00 – 14:00
 * Room 4 — Blackfriars
 * https://meet.example/abc
 * ```
 *
 * All-day events say so and print their INCLUSIVE last day, because the
 * exclusive `end` the model stores is a serialisation detail nobody wants to
 * read in an email.
 */
export function eventsToText(
  events: readonly CalEvent[],
  opts: ClipboardTextOptions = {},
): string {
  if (events.length === 0) return "";
  const day = dayFmt(opts.locale);
  const time = timeFmt(opts.locale, opts.hour12);
  const one =
    opts.formatEvent ??
    ((e: CalEvent): string => {
      const lines: string[] = [eventTitle(e)];
      const startMs = parseInstant(e.start);
      const endMs = parseInstant(e.end);
      if (Number.isNaN(startMs)) {
        lines.push(e.start);
      } else if (e.allDay) {
        const start = new Date(startMs);
        // exclusive end → inclusive last day, and never before the start
        const last = Number.isNaN(endMs)
          ? start
          : (() => {
              const d = addDays(new Date(endMs), -1);
              return d.getTime() < start.getTime() ? start : d;
            })();
        lines.push(
          daysBetween(start, last) === 0
            ? `${day.format(start)} · all day`
            : `${day.format(start)} – ${day.format(last)} · all day`,
        );
      } else {
        const start = new Date(startMs);
        const end = Number.isNaN(endMs) ? start : new Date(endMs);
        lines.push(
          daysBetween(start, end) === 0
            ? `${day.format(start)} · ${time.format(start)} – ${time.format(end)}`
            : `${day.format(start)} ${time.format(start)} – ${day.format(end)} ${time.format(end)}`,
        );
      }
      if (e.location) lines.push(e.location);
      if (e.meetingUrl) lines.push(e.meetingUrl);
      return lines.join("\n");
    });
  return events.map(one).join("\n\n");
}

/** Does this text look like an iCalendar document we should try to parse? */
export function looksLikeICS(text: string): boolean {
  return /BEGIN:\s*VCALENDAR/i.test(text) || /BEGIN:\s*VEVENT/i.test(text);
}

/**
 * Parse pasted text into store events.
 *
 * Anything that isn't iCalendar returns `[]` rather than guessing. Turning a
 * stray paragraph on the clipboard into an event is the kind of "helpful" that
 * makes people stop using ⌘V — quick-add (`lib/quick-add`) is the deliberate
 * route for natural language, and it asks first.
 */
export function parseClipboardEvents(
  text: string,
  opts: { color?: CalEvent["color"] } = {},
): CalEvent[] {
  if (!text || !looksLikeICS(text)) return [];
  try {
    // a pasted UID must not collide with the event already on the grid —
    // that is what makes "copy this, paste it back" a duplicate rather than a
    // silent no-op update
    return parseICS(text, {
      color: opts.color,
      uidToId: () => newEventId(),
    }).events;
  } catch {
    return [];
  }
}

/* ── paste placement (pure) ────────────────────────────────────────── */

export interface RebaseOptions {
  /**
   * Where the EARLIEST copied event's start lands. A date-only target ("paste
   * onto this day", from month view or the day header) keeps every event's
   * time of day and moves only the date.
   */
  target: Instant;
  /** Fresh id per pasted event. Defaults to `newEventId`. */
  newId?: (source: CalEvent) => string;
  /** Appended to every pasted title, e.g. `" (copy)"`. Default: unchanged. */
  titleSuffix?: string;
}

/**
 * Move a copied set onto a new anchor, preserving the shape of the set.
 *
 * The rule, once: **the earliest event's start goes to `target`, and every
 * other event keeps its offset from it.** Copy a 9am standup and an 11am
 * review, paste at 2pm, and you get 2pm and 4pm — not two events at 2pm, and
 * not a set that silently reorders.
 *
 * Three arithmetic rules earn their keep here:
 *  - durations are WALL-CLOCK minutes (`wallMinutesBetween`), never elapsed
 *    ms, so a 1h event pasted across a DST boundary is still 1h
 *  - `instantPlus` steps from the materialised start, so a spring-forward gap
 *    is skipped once rather than twice
 *  - all-day events shift by whole CALENDAR days, and their exclusive `end`
 *    is recomputed from the span rather than translated, so a 2-day OOO stays
 *    2 days across a 23-hour day
 */
export function rebaseEvents(
  events: readonly CalEvent[],
  { target, newId = () => newEventId(), titleSuffix }: RebaseOptions,
): CalEvent[] {
  if (events.length === 0) return [];
  const parsed = events
    .map((e) => ({ e, ms: parseInstant(e.start) }))
    .filter((x) => !Number.isNaN(x.ms))
    .sort((a, b) => a.ms - b.ms);
  if (parsed.length === 0) return [];

  const baseInstant = parsed[0]!.e.start;
  const baseDate = new Date(parsed[0]!.ms);
  const targetMs = parseInstant(target);
  if (Number.isNaN(targetMs)) return [];
  const targetDate = new Date(targetMs);
  const targetDay = startOfLocalDay(targetDate);
  const dayAnchored = isDateOnly(target);

  return parsed.map(({ e, ms }) => {
    const id = newId(e);
    const title = titleSuffix ? `${e.title}${titleSuffix}` : e.title;
    const startDate = new Date(ms);

    if (e.allDay) {
      const dayOffset = daysBetween(baseDate, startDate);
      const endMs = parseInstant(e.end);
      const span = Number.isNaN(endMs)
        ? 1
        : Math.max(1, daysBetween(startDate, new Date(endMs)));
      const from = addDays(targetDay, dayOffset);
      return {
        ...e,
        id,
        title,
        allDay: true,
        start: toDateOnlyString(from),
        end: toDateOnlyString(addDays(from, span)),
      } as CalEvent;
    }

    const duration = wallMinutesBetween(e.start, e.end);
    if (dayAnchored) {
      // pasted onto a DAY: keep the clock time, move the date
      const d = addDays(targetDay, daysBetween(baseDate, startDate));
      d.setMinutes(minutesOfDate(startDate));
      const start = formatInstant(d);
      return { ...e, id, title, allDay: false, start, end: instantPlus(start, duration) } as CalEvent;
    }

    const offset = wallMinutesBetween(baseInstant, e.start);
    const start = instantPlus(target, offset);
    return { ...e, id, title, allDay: false, start, end: instantPlus(start, duration) } as CalEvent;
  });
}

/* ── the internal buffer (the fallback, never the plan) ────────────── */

export interface ClipboardPayload {
  events: CalEvent[];
  ics: string;
  text: string;
}

let internal: ClipboardPayload | null = null;

export const setInternalClipboard = (p: ClipboardPayload | null): void => {
  internal = p;
};
export const getInternalClipboard = (): ClipboardPayload | null => internal;

/* ── IO ────────────────────────────────────────────────────────────── */

/** Which route a copy actually took — surfaced for tests and design mode. */
export type ClipboardWriteResult =
  /** `text/calendar` + `text/plain` both landed on the system clipboard */
  | "rich"
  /** only `text/plain` landed (the browser rejected the calendar type) */
  | "text"
  /** the system clipboard refused us entirely; the internal buffer has it */
  | "internal";

export function buildClipboardPayload(
  events: readonly CalEvent[],
  opts: ClipboardTextOptions & ToICSOptions = {},
): ClipboardPayload {
  return {
    events: [...events],
    ics: eventsToICS(events, opts),
    text: eventsToText(events, opts),
  };
}

const blob = (type: string, data: string) => new Blob([data], { type });

/**
 * Copy a selection to the system clipboard, degrading in documented steps.
 *
 * The internal buffer is ALWAYS written first, so every later failure is a
 * loss of interchange rather than a loss of the copy.
 */
export async function writeEventsToClipboard(
  events: readonly CalEvent[],
  opts: ClipboardTextOptions & ToICSOptions = {},
): Promise<ClipboardWriteResult> {
  const payload = buildClipboardPayload(events, opts);
  setInternalClipboard(payload.events.length ? payload : null);
  if (payload.events.length === 0) return "internal";

  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const CI = (globalThis as { ClipboardItem?: typeof ClipboardItem })
    .ClipboardItem;
  if (nav?.clipboard?.write && CI) {
    try {
      await nav.clipboard.write([
        new CI({
          "text/plain": blob("text/plain", payload.text),
          [ICS_MIME]: blob(ICS_MIME, payload.ics),
          [ICS_WEB_MIME]: blob(ICS_MIME, payload.ics),
        }),
      ]);
      return "rich";
    } catch {
      // Chrome throws on unsupported types rather than dropping them, so the
      // whole write fails if `text/calendar` isn't allowed. Retry plain-only.
    }
  }
  try {
    await nav?.clipboard?.writeText(payload.text);
    return "text";
  } catch {
    return "internal";
  }
}

export interface ClipboardReadResult {
  events: CalEvent[];
  /** where they came from — `"internal"` means the system clipboard failed */
  source: "system" | "internal" | "none";
}

/**
 * Read events back.
 *
 * Order of preference: a real `text/calendar` flavour, then our web-custom
 * one, then plain text that *looks* like iCalendar, then the internal buffer.
 * Reading is permission-gated in Chrome and unimplemented in Firefox's
 * `read()`, so the fallback chain is the normal path as often as not.
 */
export async function readEventsFromClipboard(
  opts: { color?: CalEvent["color"] } = {},
): Promise<ClipboardReadResult> {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const fromText = (text: string) => parseClipboardEvents(text, opts);

  if (nav?.clipboard?.read) {
    try {
      const items = await nav.clipboard.read();
      for (const item of items) {
        for (const type of [ICS_MIME, ICS_WEB_MIME]) {
          if (!item.types.includes(type)) continue;
          const events = fromText(await (await item.getType(type)).text());
          if (events.length) return { events, source: "system" };
        }
      }
    } catch {
      // no permission / unimplemented — fall through
    }
  }
  try {
    const text = await nav?.clipboard?.readText();
    if (text) {
      const events = fromText(text);
      if (events.length) return { events, source: "system" };
    }
  } catch {
    // no permission — fall through
  }
  const buffered = getInternalClipboard();
  if (buffered && buffered.events.length)
    // fresh ids: pasting the buffer twice must give two events, not one
    return {
      events: buffered.events.map((e) => ({ ...e, id: newEventId() })),
      source: "internal",
    };
  return { events: [], source: "none" };
}
