/**
 * Natural-language quick add — pure, no React, no DOM, no imports.
 *
 * `parseQuickAdd("lunch with sam@acme.com tomorrow 1pm for 90 minutes")` turns
 * one line of typing into a draft event plus the metadata a live preview needs:
 * the leftover title, the resolved start/end, and — the part that makes it feel
 * magic rather than guessy — the exact source offsets of every phrase we
 * consumed, so the input can underline what it understood as you type.
 *
 * Design rules, all deliberate:
 *
 * - **`now` is a parameter.** Nothing here calls `new Date()`. Every relative
 *   phrase ("tomorrow", "next friday", "at 3") resolves against the caller's
 *   clock, which makes the whole thing deterministic and testable.
 * - **Local time, always.** Dates are built with `new Date(y, m, d, h, min)` and
 *   day arithmetic goes through the constructor's overflow (`d + 7`), never
 *   `+ 86400000`. That is what keeps it correct across DST and identical in
 *   every timezone.
 * - **One left-to-right claim table.** Passes run in a fixed priority order and
 *   each one may only claim source ranges no earlier pass took. That is how
 *   `at 3pm` beats the location rule, and how an email that happens to contain
 *   `3pm` never gets read as a time.
 */

import { MS_PER_DAY, MS_PER_MINUTE, MINUTES_PER_DAY } from "./date-math";
/* -------------------------------------------------------------------------- */
/* Public surface                                                             */
/* -------------------------------------------------------------------------- */

export type QuickAddTokenKind =
  | "date"
  | "time"
  | "duration"
  | "location"
  | "attendee";

export interface QuickAddToken {
  /** Exact source text claimed, including connectors like `at` / `on` / `with`. */
  text: string;
  /** Inclusive start offset into the original input. */
  start: number;
  /** Exclusive end offset into the original input. */
  end: number;
  kind: QuickAddTokenKind;
}

export interface QuickAddOptions {
  /**
   * How to read an all-numeric date like `12/08` when both halves could be a
   * month. Defaults to `"month-first"` (en-US). If either half is > 12 the
   * unambiguous reading wins regardless of this setting.
   */
  dateOrder?: "month-first" | "day-first";
  /** Fallback length for a start with no end. Defaults to 30, matching quick-create. */
  defaultDurationMin?: number;
}

export interface QuickAddResult {
  /** The input with every consumed phrase stripped and the seams tidied. */
  title: string;
  /** `null` only for blank input — otherwise there is always a usable draft. */
  start: Date | null;
  end: Date | null;
  allDay: boolean;
  /** Length in minutes; `null` for all-day. */
  durationMin: number | null;
  /** Bare emails found anywhere in the input, deduped case-insensitively. */
  attendees: string[];
  location: string | null;
  /**
   * `"none"` — nothing at all was recognised; the UI should treat the whole
   * string as a title. `"full"` — we know *when*: a day and a time, or a day
   * and an explicit all-day. `"partial"` — something landed, but not both.
   */
  confidence: "none" | "partial" | "full";
  /** Every claimed span, sorted by source offset. */
  tokens: QuickAddToken[];
}

/* -------------------------------------------------------------------------- */
/* Small date helpers — all local-time, all DST-safe                          */
/* -------------------------------------------------------------------------- */

interface Day {
  y: number;
  m: number;
  d: number;
}

const dayOf = (date: Date): Day => ({
  y: date.getFullYear(),
  m: date.getMonth(),
  d: date.getDate(),
});

/** Day arithmetic through the Date constructor, so DST never eats an hour. */
const addDays = (day: Day, delta: number): Day => {
  const d = new Date(day.y, day.m, day.d + delta);
  return dayOf(d);
};

const at = (day: Day, hour: number, minute: number) =>
  new Date(day.y, day.m, day.d, hour, minute, 0, 0);

const startOfDay = (day: Day) => at(day, 0, 0);

const dayIndex = (day: Day) => new Date(day.y, day.m, day.d).getDay();

/** Serial day number, for comparing two calendar days without time-of-day noise. */
const daySerial = (day: Day) => Math.round(new Date(day.y, day.m, day.d).getTime() / MS_PER_DAY);

/**
 * Next :00 or :30 strictly after `now`. "Strictly" matters: typing at exactly
 * 10:30 should propose 11:00, not the minute you are already standing on.
 */
function nextHalfHour(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0, 0);
  const mins = now.getMinutes();
  d.setMinutes(mins < 30 ? 30 : 60);
  return d;
}

/* -------------------------------------------------------------------------- */
/* Claim table                                                                */
/* -------------------------------------------------------------------------- */

class Claims {
  readonly tokens: QuickAddToken[] = [];
  private readonly input: string;
  private readonly taken: boolean[];

  constructor(input: string) {
    this.input = input;
    this.taken = new Array(input.length).fill(false);
  }

  free(start: number, end: number): boolean {
    if (start >= end || start < 0 || end > this.input.length) return false;
    for (let i = start; i < end; i++) if (this.taken[i]) return false;
    return true;
  }

  /** Claim `[start, end)`, trimming surrounding whitespace off the token span. */
  claim(start: number, end: number, kind: QuickAddTokenKind): QuickAddToken | null {
    let s = start;
    let e = end;
    while (s < e && /\s/.test(this.input[s])) s++;
    while (e > s && /\s/.test(this.input[e - 1])) e--;
    if (!this.free(s, e)) return null;
    for (let i = s; i < e; i++) this.taken[i] = true;
    const token: QuickAddToken = { text: this.input.slice(s, e), start: s, end: e, kind };
    this.tokens.push(token);
    return token;
  }

  isTaken(i: number): boolean {
    return i >= 0 && i < this.taken.length && this.taken[i];
  }

  /** First claimed offset at or after `from`, else the input length. */
  nextClaimFrom(from: number): number {
    for (let i = from; i < this.taken.length; i++) if (this.taken[i]) return i;
    return this.taken.length;
  }

  /** Does a `date` token end exactly where the run of whitespace before `i` begins? */
  dateTokenEndsBefore(i: number): boolean {
    let j = i;
    while (j > 0 && /\s/.test(this.input[j - 1])) j--;
    return this.tokens.some((t) => t.kind === "date" && t.end === j);
  }
}

/* -------------------------------------------------------------------------- */
/* Time atoms                                                                 */
/* -------------------------------------------------------------------------- */

interface Atom {
  hour: number;
  minute: number;
  /** Explicit am/pm in the source, or `null` when the writer left it off. */
  meridiem: "am" | "pm" | null;
  /** `noon` / `midnight` — already unambiguous, never re-interpreted. */
  named: boolean;
}

const ATOM_SRC = String.raw`(?:noon|midday|midnight|\d{1,2}(?::\d{2})?(?:\s*(?:a\.m\.|p\.m\.|am|pm))?)`;

function parseAtom(raw: string): Atom | null {
  const text = raw.trim().toLowerCase();
  if (text === "noon" || text === "midday") return { hour: 12, minute: 0, meridiem: null, named: true };
  if (text === "midnight") return { hour: 0, minute: 0, meridiem: null, named: true };

  const m = /^(\d{1,2})(?::(\d{2}))?\s*(a\.m\.|p\.m\.|am|pm)?$/.exec(text);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const mer = m[3] ? (m[3][0] === "a" ? "am" : "pm") : null;
  if (minute > 59) return null;
  if (mer) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (mer === "pm" ? 12 : 0);
  } else if (hour > 23) {
    return null;
  }
  return { hour, minute, meridiem: mer, named: false };
}

/**
 * Resolve a bare hour with no am/pm. The calendar heuristic: 1–6 reads as
 * afternoon, 7–11 as morning, everything else literally. So `at 3` is 3pm and
 * `at 9` is 9am — which is what people mean when they type a naked number into
 * a work calendar. `13:00` and above are already 24-hour and pass through.
 */
function daytime(atom: Atom): { hour: number; minute: number } {
  if (atom.meridiem || atom.named) return { hour: atom.hour, minute: atom.minute };
  const h = atom.hour;
  if (h >= 1 && h <= 6) return { hour: h + 12, minute: atom.minute };
  return { hour: h, minute: atom.minute };
}

/* -------------------------------------------------------------------------- */
/* Vocabulary                                                                 */
/* -------------------------------------------------------------------------- */

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};
const MONTH_SRC = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tues: 2, tue: 2,
  wednesday: 3, weds: 3, wed: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};
const WEEKDAY_SRC = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");

/** Words that cannot, alone, constitute a place name. */
const LOCATION_STOP = new Set(["", "at", "on", "in", "to", "the", "a", "an", "and", "with", "for", "from"]);

/* The longest inverted range read as crossing midnight rather than as a
   typo. 18 hours admits every real overnight shape (`11pm-5am`, `5pm-9am`,
   a 7pm-7am shift) while `2pm-1pm` — 23 hours — still falls through. */
const MAX_OVERNIGHT_MIN = 18 * 60;

/** Implied hour for a part-of-day word, used only when no clock time is given. */
const PART_OF_DAY: Record<string, number> = {
  morning: 9,
  afternoon: 14,
  evening: 19,
  night: 19,
  tonight: 19,
};

/* -------------------------------------------------------------------------- */
/* Weekday resolution                                                         */
/* -------------------------------------------------------------------------- */

/**
 * The two rules every NL parser gets wrong, decided explicitly:
 *
 * 1. **Bare `friday` (and `this friday`) means the next Friday at or after
 *    today — so on a Friday it means *today*.** People type "friday 3pm" on a
 *    Friday morning meaning this afternoon; forcing them a week out would be
 *    surprising, and if they really meant the far one they have a word for it.
 *    (Time-of-day is never consulted here: `friday 9am` typed on Friday at 5pm
 *    still resolves to today, and the preview shows a past slot rather than
 *    silently jumping a week. Quick add proposes; it does not outsmart.)
 *
 * 2. **`next friday` is always exactly one week after the bare reading.** This
 *    is the only rule under which `friday` and `next friday` can never denote
 *    the same day — and disambiguating from the bare form is the entire reason
 *    someone typed the word "next". Concretely, on Monday `friday` is 4 days
 *    out and `next friday` is 11.
 *
 * `last friday` is the mirror: bare reading minus a week, which lands on the
 * most recent past Friday from any day of the week.
 */
function resolveWeekday(now: Day, target: number, qualifier: "next" | "last" | null): Day {
  const delta = (target - dayIndex(now) + 7) % 7; // 0 when today is that weekday
  const base = addDays(now, delta);
  if (qualifier === "next") return addDays(base, 7);
  if (qualifier === "last") return addDays(base, -7);
  return base;
}

/* -------------------------------------------------------------------------- */
/* Parser                                                                     */
/* -------------------------------------------------------------------------- */

interface Found {
  day: Day | null;
  /** Set by explicit clock times and ranges. */
  hour: number | null;
  minute: number;
  endHour: number | null;
  endMinute: number;
  /** End belongs to the day after start (a range that crossed midnight). */
  endNextDay: boolean;
  /** Weak time from "tonight" / "this afternoon" — used only if no clock time. */
  impliedHour: number | null;
  durationMin: number | null;
  allDay: boolean;
  location: string | null;
  attendees: string[];
}

export function parseQuickAdd(
  input: string,
  now: Date,
  opts: QuickAddOptions = {},
): QuickAddResult {
  const dateOrder = opts.dateOrder ?? "month-first";
  const defaultDurationMin = opts.defaultDurationMin ?? 30;

  if (!input || !input.trim()) {
    return {
      title: "",
      start: null,
      end: null,
      allDay: false,
      durationMin: null,
      attendees: [],
      location: null,
      confidence: "none",
      tokens: [],
    };
  }

  const claims = new Claims(input);
  const today = dayOf(now);
  const found: Found = {
    day: null,
    hour: null,
    minute: 0,
    endHour: null,
    endMinute: 0,
    endNextDay: false,
    impliedHour: null,
    durationMin: null,
    allDay: false,
    location: null,
    attendees: [],
  };

  /**
   * Run a global regex, handing every match whose span is still unclaimed to
   * `fn`. When a match is rejected — overlapping an earlier claim, or `fn`
   * declining it — the cursor rewinds to just past the match start so a
   * shorter overlapping reading still gets its turn ("tomorrow morning" fails
   * because "tomorrow" is taken, then "morning" alone matches).
   */
  const scan = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(input))) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const before = claims.tokens.length;
      if (claims.free(m.index, m.index + m[0].length)) fn(m);
      if (claims.tokens.length === before) re.lastIndex = m.index + 1;
    }
  };

  /* --- 1. attendees ----------------------------------------------------- */
  // First, so an address like `sam+3pm@acme.com` can never be mined for a time.
  // A leading `with ` / `w/ ` is swallowed into the token: it is part of the
  // phrase the user wrote, and leaving it behind would litter the title.
  const seen = new Set<string>();
  scan(
    /(\bwith\s+|\bw\/\s*)?([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g,
    (m) => {
      const email = m[2];
      const key = email.toLowerCase();
      if (!claims.claim(m.index, m.index + m[0].length, "attendee")) return;
      if (!seen.has(key)) {
        seen.add(key);
        found.attendees.push(email);
      }
    },
  );

  /* --- 2. explicit all-day --------------------------------------------- */
  scan(/\ball[-\s]?day\b/gi, (m) => {
    if (claims.claim(m.index, m.index + m[0].length, "date")) found.allDay = true;
  });

  /* --- 3. duration ------------------------------------------------------ */
  // Anchored on "for" on purpose: a bare "30 min" in a title ("30 min standup")
  // is a name, not an instruction. See the "deliberately not parsed" note.
  scan(
    /\bfor\s+(half\s+an?|an?|\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/gi,
    (m) => {
      const word = m[1].toLowerCase();
      const qty = word.startsWith("half") ? 0.5 : word === "a" || word === "an" ? 1 : Number(m[1]);
      if (!Number.isFinite(qty) || qty <= 0) return;
      const unit = m[2].toLowerCase();
      const minutes = Math.round(unit.startsWith("h") ? qty * 60 : qty);
      if (minutes <= 0) return;
      if (claims.claim(m.index, m.index + m[0].length, "duration")) found.durationMin = minutes;
    },
  );

  // Bare durations — "1 hour meeting", "90 minutes", "30min standup", "1h".
  //
  // The `for`-anchored form above is unambiguous, but almost nobody types it.
  // People write the duration adjectivally, so this pass accepts it without
  // the preposition — carefully, because the failure mode is eating part of a
  // title:
  //   - a SPACED number only counts with a spelled-out unit ("90 minutes",
  //     "2 hrs"). "3 m" and "4 h" stay title text.
  //   - an ATTACHED number takes the short units too ("90m", "1h", "45min"),
  //     because that form is only ever written as a duration.
  //   - `\b` before the number keeps "Q1 hours" and "v2 hours" out of it.
  // The `for` pass has already claimed its span, so an explicit "for 1h"
  // still wins and this can't double-count it.
  if (found.durationMin === null) {
    scan(
      /\b(?:(half\s+an?|an?|a\s+half)\s+(hours?|hrs?)|(\d+(?:\.\d+)?)\s+(hours?|hrs?|minutes?|mins?)|(\d+(?:\.\d+)?)(hours?|hrs?|h|minutes?|mins?|m))\b/gi,
      (m) => {
        const worded = m[1]?.toLowerCase();
        const qty = worded
          ? worded.startsWith("half") || worded.endsWith("half")
            ? 0.5
            : 1
          : Number(m[3] ?? m[5]);
        const unit = (m[2] ?? m[4] ?? m[6] ?? "").toLowerCase();
        if (!Number.isFinite(qty) || qty <= 0 || !unit) return;
        const minutes = Math.round(unit.startsWith("h") ? qty * 60 : qty);
        // a "duration" longer than a day is a date range someone mistyped
        if (minutes <= 0 || minutes > 24 * 60) return;
        if (claims.claim(m.index, m.index + m[0].length, "duration"))
          found.durationMin = minutes;
      },
    );
  }

  /* --- 4. explicit dates ------------------------------------------------ */
  // Numeric first (`12/08`), then month-name forms in both orders.
  scan(/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/gi, (m) => {
    const a = Number(m[1]);
    const b = Number(m[2]);
    // An out-of-range half settles the order by itself; otherwise trust `opts`.
    let month: number;
    let dayNum: number;
    if (a > 12 && b <= 12) {
      dayNum = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      dayNum = b;
    } else if (dateOrder === "day-first") {
      dayNum = a;
      month = b;
    } else {
      month = a;
      dayNum = b;
    }
    if (month < 1 || month > 12 || dayNum < 1 || dayNum > 31) return;
    const year = m[3] ? normaliseYear(Number(m[3])) : null;
    const day = resolveYear(today, month - 1, dayNum, year);
    if (!day) return;
    if (claims.claim(m.index, m.index + m[0].length, "date")) found.day = day;
  });

  const dayMonth = new RegExp(
    String.raw`\b(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(${MONTH_SRC})\b\.?(?:,?\s+(\d{4}))?`,
    "gi",
  );
  const monthDay = new RegExp(
    String.raw`\b(?:on\s+)?(${MONTH_SRC})\b\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?`,
    "gi",
  );
  const takeMonthDay = (monthWord: string, dayWord: string, yearWord: string | undefined, m: RegExpExecArray) => {
    const month = MONTHS[monthWord.toLowerCase()];
    const dayNum = Number(dayWord);
    if (month === undefined || dayNum < 1 || dayNum > 31) return;
    const day = resolveYear(today, month, dayNum, yearWord ? normaliseYear(Number(yearWord)) : null);
    if (!day) return;
    if (claims.claim(m.index, m.index + m[0].length, "date")) found.day = day;
  };
  scan(dayMonth, (m) => takeMonthDay(m[2], m[1], m[3], m));
  scan(monthDay, (m) => takeMonthDay(m[1], m[2], m[3], m));

  /* --- 5. relative days ------------------------------------------------- */
  scan(
    /\b(today|tonight|tomorrow|tomorow|tmrw|tmw|tmr|yesterday|next\s+week|next\s+weekend|this\s+weekend)\b/gi,
    (m) => {
      const word = m[1].toLowerCase().replace(/\s+/g, " ");
      let day: Day;
      let implied: number | null = null;
      if (word === "today") day = today;
      else if (word === "tonight") {
        day = today;
        implied = PART_OF_DAY.tonight;
      } else if (word === "yesterday") day = addDays(today, -1);
      else if (word === "next week") day = addDays(today, 7);
      else if (word === "this weekend") day = resolveWeekday(today, 6, null);
      else if (word === "next weekend") day = resolveWeekday(today, 6, "next");
      else day = addDays(today, 1); // tomorrow and its typos
      if (!claims.claim(m.index, m.index + m[0].length, "date")) return;
      found.day = day;
      if (implied !== null) found.impliedHour = implied;
    },
  );

  /* --- 6. weekdays ------------------------------------------------------ */
  scan(
    new RegExp(String.raw`\b(?:(next|this|last|coming|on)\s+)?(${WEEKDAY_SRC})\b`, "gi"),
    (m) => {
      const qualWord = m[1]?.toLowerCase();
      const qualifier: "next" | "last" | null =
        qualWord === "next" ? "next" : qualWord === "last" ? "last" : null;
      const target = WEEKDAYS[m[2].toLowerCase()];
      if (target === undefined) return;
      const day = resolveWeekday(today, target, qualifier);
      if (claims.claim(m.index, m.index + m[0].length, "date")) found.day = day;
    },
  );

  /* --- 7. part of day --------------------------------------------------- */
  // "this afternoon" stands alone; a bare "morning" only counts when it trails
  // a day we already understood ("tomorrow morning"), so titles keep their words.
  scan(/\b(?:(this|tomorrow)\s+)?(morning|afternoon|evening|night)\b/gi, (m) => {
    const prefix = m[1]?.toLowerCase();
    if (!prefix && !claims.dateTokenEndsBefore(m.index)) return;
    const hour = PART_OF_DAY[m[2].toLowerCase()];
    if (hour === undefined) return;
    if (!claims.claim(m.index, m.index + m[0].length, "date")) return;
    if (prefix === "tomorrow") found.day = addDays(today, 1);
    found.day ??= today;
    found.impliedHour = hour;
  });

  /* --- 8. ranges -------------------------------------------------------- */
  // Before single times, so `1-2pm` is never shredded into `1` and `2pm`.
  scan(
    new RegExp(
      String.raw`\b(from\s+)?(${ATOM_SRC})\s*(?:-|–|—|\bto\b|\buntil\b|\btill\b)\s*(${ATOM_SRC})(?!\w)`,
      "gi",
    ),
    (m) => {
      if (found.hour !== null) return;
      const left = parseAtom(m[2]);
      const right = parseAtom(m[3]);
      if (!left || !right) return;
      // Require a strong signal before believing two bare numbers are a range:
      // an explicit `from`, a meridiem, a named hour, or a colon. Without one,
      // "sprint 2 to 4" is prose, not a booking.
      const strong =
        Boolean(m[1]) ||
        left.meridiem !== null ||
        right.meridiem !== null ||
        left.named ||
        right.named ||
        m[2].includes(":") ||
        m[3].includes(":");
      if (!strong) return;
      if (!claims.claim(m.index, m.index + m[0].length, "time")) return;

      let s = { hour: left.hour, minute: left.minute };
      let e = { hour: right.hour, minute: right.minute };
      const asMin = (t: { hour: number; minute: number }) => t.hour * 60 + t.minute;

      if (left.meridiem === null && !left.named && right.meridiem !== null) {
        // `1-2pm`: the left borrows the right's meridiem, unless that inverts
        // the range — "11-1pm" is 11am to 1pm, not 11pm to 1pm.
        const borrowed = left.hour % 12 + (right.meridiem === "pm" ? 12 : 0);
        s = { hour: left.hour <= 12 ? borrowed : left.hour, minute: left.minute };
        if (asMin(s) >= asMin(e) && left.hour <= 12) {
          s = { hour: left.hour % 12 + (right.meridiem === "pm" ? 0 : 12), minute: left.minute };
        }
      } else if (left.meridiem === null && !left.named) {
        s = daytime(left);
      }

      if (right.meridiem === null && !right.named) {
        if (left.meridiem !== null || left.named || right.hour <= 12) {
          // `9am to 10:30` / `from 2 to 4`: carry the start's half of the day,
          // then push forward one meridiem if that would end before it starts.
          const sameHalf = right.hour % 12 + (s.hour >= 12 ? 12 : 0);
          e = { hour: right.hour <= 12 ? sameHalf : right.hour, minute: right.minute };
          if (asMin(e) <= asMin(s) && right.hour <= 12) {
            e = { hour: (right.hour % 12) + 12, minute: right.minute };
          }
        } else {
          e = daytime(right);
        }
      }

      // Still inverted after all that? Believe it crossed midnight when the
      // overnight reading is a plausible length. The old rule was a shape
      // test (evening start or early-hours end) and dropped real shifts like
      // `5pm-9am`; the length test keeps those and still treats `2pm-1pm`
      // (a 23-hour "event") as the typo it is — quietly booking most of a
      // day is worse than falling back to the default length.
      const inverted = asMin(e) <= asMin(s);
      found.hour = s.hour;
      found.minute = s.minute;
      const overnightMin = MINUTES_PER_DAY - asMin(s) + asMin(e);
      if (inverted && overnightMin > MAX_OVERNIGHT_MIN) return; // keep the start, drop the end
      found.endHour = e.hour;
      found.endMinute = e.minute;
      found.endNextDay = inverted;
    },
  );

  /* --- 9. single times -------------------------------------------------- */
  const takeTime = (atom: Atom | null, m: RegExpExecArray) => {
    if (!atom || found.hour !== null) return;
    if (!claims.claim(m.index, m.index + m[0].length, "time")) return;
    const t = daytime(atom);
    found.hour = t.hour;
    found.minute = t.minute;
  };
  // `1pm`, `1:30 pm`, `at 3pm`, `@3pm`
  scan(/(?:\bat\s+|@\s*|\b)(\d{1,2})(?::(\d{2}))?\s*(a\.m\.|p\.m\.|am|pm)(?!\w)/gi, (m) =>
    takeTime(parseAtom(`${m[1]}${m[2] ? `:${m[2]}` : ""}${m[3]}`), m),
  );
  // `at 3`, `at 3:30` — the bare-number case has to be introduced by `at`.
  scan(/\bat\s+(\d{1,2})(?::(\d{2}))?\b/gi, (m) =>
    takeTime(parseAtom(`${m[1]}${m[2] ? `:${m[2]}` : ""}`), m),
  );
  // `13:00`
  scan(/\b(\d{1,2}):(\d{2})\b/g, (m) => takeTime(parseAtom(`${m[1]}:${m[2]}`), m));
  // `noon`, `midnight`
  scan(/\b(noon|midday|midnight)\b/gi, (m) => takeTime(parseAtom(m[1]), m));

  /* --- 10. location ----------------------------------------------------- */
  // Runs dead last, and that ordering *is* the disambiguation rule: every
  // time-shaped use of `at` (`at 3`, `at 3pm`, `at noon`) has already been
  // claimed by the time passes above, so any `at` still standing here is a
  // preposition of place. Two extra guards: the text after it may not start
  // with a digit, and it stops at the first phrase we already understood — so
  // "lunch at Padella tomorrow 1pm" yields exactly "Padella".
  if (!found.location) {
    const conn = /(^|\s)(at|@)(\s+|(?=\S))/gi;
    let cm: RegExpExecArray | null;
    while ((cm = conn.exec(input))) {
      const connStart = cm.index + cm[1].length;
      const textStart = cm.index + cm[0].length;
      if (!claims.free(connStart, textStart) || claims.isTaken(textStart)) continue;
      let stop = claims.nextClaimFrom(textStart);
      const cut = input.slice(textStart, stop).search(/[,;]|\s(?:with|at)\s|\s@\s/i);
      if (cut >= 0) stop = textStart + cut;
      const raw = input.slice(textStart, stop);
      const value = raw.replace(/[\s.,;]+$/, "");
      if (!value || /^\d/.test(value)) continue;
      // "at at at" is not a venue. A candidate made of nothing but connectives
      // has no content word to be a place name.
      if (!value.split(/\s+/).some((w) => !LOCATION_STOP.has(w.toLowerCase().replace(/[^a-z]/g, ""))))
        continue;
      const token = claims.claim(connStart, textStart + value.length, "location");
      if (token) {
        found.location = value.trim();
        break;
      }
    }
  }

  /* --- assemble --------------------------------------------------------- */

  claims.tokens.sort((a, b) => a.start - b.start);

  const hasDate = found.day !== null || found.allDay;
  const hasTime = found.hour !== null || found.impliedHour !== null;
  // All-day is either said outright, or implied by a day with no clock on it.
  const allDay = found.allDay || (found.day !== null && !hasTime && found.durationMin === null);

  let start: Date;
  let end: Date;

  if (allDay) {
    const day = found.day ?? today;
    start = startOfDay(day);
    // Inclusive end day, matching the store's `endDayIndex` convention: a
    // one-day all-day event starts and ends on the same date.
    end = startOfDay(day);
  } else if (found.hour !== null || found.impliedHour !== null) {
    const hour = found.hour ?? found.impliedHour!;
    const minute = found.hour !== null ? found.minute : 0;
    // A time with no day means today — unless today's version has already
    // gone, in which case the only reading that helps anyone is tomorrow.
    let day = found.day;
    if (!day) {
      day = today;
      if (at(day, hour, minute).getTime() < now.getTime()) day = addDays(today, 1);
    }
    start = at(day, hour, minute);
    if (found.endHour !== null) {
      const endDay = found.endNextDay ? addDays(day, 1) : day;
      end = at(endDay, found.endHour, found.endMinute);
    } else {
      end = new Date(start.getTime() + (found.durationMin ?? defaultDurationMin) * MS_PER_MINUTE);
    }
  } else {
    // Nothing temporal at all: propose the next round half-hour.
    start = nextHalfHour(now);
    end = new Date(start.getTime() + (found.durationMin ?? defaultDurationMin) * MS_PER_MINUTE);
  }

  // Belt and braces — a start may never sit after its end.
  if (!allDay && end.getTime() <= start.getTime()) {
    end = new Date(start.getTime() + defaultDurationMin * MS_PER_MINUTE);
  }

  const confidence: QuickAddResult["confidence"] =
    claims.tokens.length === 0
      ? "none"
      : (hasDate && hasTime) || (hasDate && allDay)
        ? "full"
        : "partial";

  return {
    title: stripTitle(input, claims.tokens),
    start,
    end,
    allDay,
    durationMin: allDay ? null : Math.round((end.getTime() - start.getTime()) / MS_PER_MINUTE),
    attendees: found.attendees,
    location: found.location,
    confidence,
    tokens: claims.tokens,
  };
}

/* -------------------------------------------------------------------------- */
/* Title + year helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Two-digit years read as this century; anything else is taken literally. */
const normaliseYear = (n: number) => (n < 100 ? 2000 + n : n);

/**
 * Pick the year for a bare `12 Aug`. With no year written, the useful reading
 * is the next occurrence: this year if it hasn't passed, next year if it has.
 * Today itself counts as "not passed".
 */
function resolveYear(today: Day, month: number, dayNum: number, year: number | null): Day | null {
  const build = (y: number): Day | null => {
    const d = new Date(y, month, dayNum);
    // Rejects 31 Feb and friends, which JS would silently roll forward.
    return d.getMonth() === month && d.getDate() === dayNum ? dayOf(d) : null;
  };
  if (year !== null) return build(year);
  const thisYear = build(today.y);
  if (!thisYear) return null;
  return daySerial(thisYear) >= daySerial(today) ? thisYear : build(today.y + 1);
}

/**
 * Cut every claimed span out of the input and tidy the seams: collapsed
 * whitespace, no orphaned connectors ("lunch with" → "lunch"), no dangling
 * punctuation. Casing inside the title is preserved exactly as typed.
 */
function stripTitle(input: string, tokens: QuickAddToken[]): string {
  // Nothing was consumed, so nothing can be an orphan: the input *is* the
  // title, verbatim. (Without this, "at at at" would tidy itself to nothing.)
  if (tokens.length === 0) return input.replace(/\s+/g, " ").trim();

  let out = "";
  let cursor = 0;
  for (const t of [...tokens].sort((a, b) => a.start - b.start)) {
    out += input.slice(cursor, t.start);
    out += " ";
    cursor = t.end;
  }
  out += input.slice(cursor);

  out = out.replace(/\s+/g, " ").trim();
  // Connectors whose object we just removed are noise on either edge.
  const edge = /^(?:and|with|w\/|on|at|from|for|to|in|@|[-–—,;.:])\s*/i;
  const edgeEnd = /\s*(?:and|with|w\/|on|at|from|for|to|in|@|[-–—,;.:])$/i;
  let prev: string;
  do {
    prev = out;
    out = out.replace(edge, "").replace(edgeEnd, "").trim();
  } while (out !== prev);
  return out.replace(/\s+/g, " ").trim();
}
