/**
 * quick-add-view — the pure shape of what the quick-add field draws.
 *
 * Two things the input needs and neither React nor the parser should own:
 *
 * 1. **The highlight walk.** `parseQuickAdd` guarantees its tokens are
 *    sorted, disjoint and in bounds, with `input.slice(t.start, t.end) ===
 *    t.text`. That turns "underline what we understood" into a single
 *    left-to-right interleave with no searching, no regex, and no chance of
 *    highlighting the wrong "at" — which is exactly why the parser reports
 *    offsets instead of just values.
 * 2. **The preview line.** One string for the resolved when, plus the title
 *    and the extras we picked up, so the component renders and never derives.
 */

import { formatWhen } from "./event-search";
import type { QuickAddResult, QuickAddTokenKind, QuickAddToken } from "./quick-add";

/** A run of the input: understood (`kind` set) or plain title text. */
export interface QuickAddSegment {
  text: string;
  kind: QuickAddTokenKind | null;
}

/**
 * Interleave the input with its tokens.
 *
 * Concatenating every segment's text always reproduces the input exactly —
 * the property the caret alignment of the highlight overlay depends on, and
 * the one the tests pin.
 *
 * `confidence === "none"` is the caller's cue to skip this entirely and treat
 * the string as a title; passing no tokens here does the same thing.
 */
export function highlightSegments(
  input: string,
  tokens: readonly QuickAddToken[],
): QuickAddSegment[] {
  const out: QuickAddSegment[] = [];
  let cursor = 0;
  for (const t of tokens) {
    // Defensive, not expected: a token that overlaps or runs backwards would
    // otherwise duplicate text and silently desync the overlay from the input.
    if (t.start < cursor || t.end > input.length || t.end <= t.start) continue;
    if (t.start > cursor)
      out.push({ text: input.slice(cursor, t.start), kind: null });
    out.push({ text: input.slice(t.start, t.end), kind: t.kind });
    cursor = t.end;
  }
  if (cursor < input.length)
    out.push({ text: input.slice(cursor), kind: null });
  return out;
}

/** What the preview line under the field says. */
export interface QuickAddPreview {
  /** The title as it will be saved; never blank. */
  title: string;
  /** Resolved date/time/duration, or `null` when there is nothing to show. */
  when: string | null;
  /** Everything else we understood — location, attendees. */
  chips: string[];
  /** Straight through from the parse, so the UI can tone itself down. */
  confidence: QuickAddResult["confidence"];
}

/** Title used when the input is all metadata and no name. */
export const UNTITLED = "New event";

export function quickAddPreview(
  result: QuickAddResult,
  now: Date,
): QuickAddPreview {
  const chips: string[] = [];
  if (result.location) chips.push(result.location);
  for (const a of result.attendees) chips.push(a);
  return {
    title: result.title.trim() || UNTITLED,
    when:
      result.start && result.end
        ? // The parser's all-day `end` is the INCLUSIVE last day (it mirrors
          // the lane's convention, not the store's exclusive one), so it goes
          // straight into `formatWhen` without a ±1.
          formatWhen(result.start, result.end, result.allDay, now)
        : null,
    chips,
    confidence: result.confidence,
  };
}
