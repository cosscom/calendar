/**
 * move-to — "move this event to…" in plain language.
 *
 * Quick add answers "what event should exist?"; this answers the narrower
 * "where should *this* event go?", which is a different problem in one
 * important way: **everything unspecified is inherited, not defaulted.**
 *
 *   "next tuesday"   → same time of day, new date
 *   "3pm"            → same date, new time
 *   "next tue 3pm"   → both
 *   "+2h" / "2 hours later" / "30 min earlier" → a relative shift
 *
 * Duration is always preserved. Moving a 90-minute review to "tuesday" gives
 * you a 90-minute review on Tuesday — an event's length is not something you
 * were asking to change.
 *
 * `parseQuickAdd` does the natural-language work; the value added here is
 * reading its `tokens` to tell "the user said 3pm" apart from "the parser
 * defaulted to the next half hour", which is the whole difference between a
 * move and a reset.
 */

import { parseQuickAdd, type QuickAddOptions, type QuickAddToken } from "./quick-add";
import { MS_PER_MINUTE } from "./date-math";

export interface MoveTarget {
  /** the new start */
  start: Date;
  /** the new end — always `start + originalDuration` */
  end: Date;
  /** which parts of the original the input actually replaced */
  changed: { date: boolean; time: boolean };
  /** true when the input was a relative shift rather than an absolute target */
  relative: boolean;
  /** understood spans, for a live highlight; offsets index `input` */
  tokens: QuickAddToken[];
}

export interface MoveToOptions extends QuickAddOptions {
  /** treat a bare number as hours rather than minutes in "+2" (default false) */
  bareUnitIsHours?: boolean;
}

/**
 * Relative shifts. Deliberately narrow: an unrecognised phrase should fall
 * through to the absolute parser rather than being coerced into a guess.
 *
 * Handles "+1h", "-30m", "2 hours later", "30 minutes earlier", "a day later",
 * "next week" is NOT here — that's an absolute weekday phrase quick add
 * already understands.
 */
const RELATIVE =
  /^\s*(?:([+-])\s*)?(a|an|\d+(?:\.\d+)?)\s*(minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w)\s*(later|earlier|ago|back|forward)?\s*$/i;

function parseRelative(input: string, opts: MoveToOptions): number | null {
  const m = RELATIVE.exec(input);
  if (!m) return null;
  const [, sign, qtyRaw, unitRaw, direction] = m;

  const qty = /^an?$/i.test(qtyRaw) ? 1 : Number(qtyRaw);
  if (!Number.isFinite(qty) || qty <= 0) return null;

  const unit = unitRaw.toLowerCase();
  const perUnit = unit.startsWith("w")
    ? 7 * 24 * 60
    : unit.startsWith("d")
      ? 24 * 60
      : unit.startsWith("h")
        ? 60
        : unit === "m" && opts.bareUnitIsHours
          ? 60
          : 1;

  // A bare "-" or an "earlier"/"ago"/"back" word moves backwards. Both may
  // appear ("-30m earlier"); two negatives are a typo, not a double negative,
  // so backwards wins rather than cancelling out.
  const backwards =
    sign === "-" || /^(earlier|ago|back)$/i.test(direction ?? "");
  const magnitude = qty * perUnit;
  return backwards ? -magnitude : magnitude;
}

/** Copy the y/m/d of `date` onto `base`, keeping base's time of day. */
function withDateOf(base: Date, date: Date): Date {
  const out = new Date(base);
  out.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  return out;
}

/** Copy the h/m of `time` onto `base`, keeping base's calendar date. */
function withTimeOf(base: Date, time: Date): Date {
  const out = new Date(base);
  out.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return out;
}

/**
 * Resolve a move instruction against the event you're moving.
 *
 * Returns `null` when nothing was understood — the caller should then leave
 * the event alone rather than moving it somewhere arbitrary.
 */
export function parseMoveTarget(
  input: string,
  current: { start: Date; end: Date },
  now: Date,
  opts: MoveToOptions = {},
): MoveTarget | null {
  const text = input.trim();
  if (!text) return null;

  const durationMs = Math.max(0, current.end.getTime() - current.start.getTime());

  const shiftMin = parseRelative(text, opts);
  if (shiftMin !== null) {
    const start = new Date(current.start.getTime() + shiftMin * MS_PER_MINUTE);
    return {
      start,
      end: new Date(start.getTime() + durationMs),
      // a shift of a whole day or more moves the date; anything less is a
      // time change from the user's point of view, even if it crosses midnight
      changed: {
        date: Math.abs(shiftMin) >= 24 * 60,
        time: Math.abs(shiftMin) < 24 * 60,
      },
      relative: true,
      tokens: [{ text, start: 0, end: text.length, kind: "duration" }],
    };
  }

  const parsed = parseQuickAdd(text, now, opts);
  const gaveDate = parsed.tokens.some((t) => t.kind === "date");
  const gaveTime = parsed.tokens.some((t) => t.kind === "time");
  // Nothing temporal understood — "lunch" is not a destination.
  if (!gaveDate && !gaveTime) return null;
  if (!parsed.start) return null;

  // Inherit whatever wasn't named. This is the crux: quick add always returns
  // a complete slot (it has to — it creates events), so using its start
  // wholesale would silently reset the half the user never mentioned.
  let start = new Date(current.start);
  if (gaveDate) start = withDateOf(start, parsed.start);
  if (gaveTime) start = withTimeOf(start, parsed.start);

  return {
    start,
    end: new Date(start.getTime() + durationMs),
    changed: { date: gaveDate, time: gaveTime },
    relative: false,
    tokens: parsed.tokens.filter((t) => t.kind === "date" || t.kind === "time"),
  };
}

/** One-line summary of a resolved move, for a preview row. */
export function describeMove(
  target: MoveTarget,
  format: (d: Date) => string,
): string {
  return format(target.start);
}
