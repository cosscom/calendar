/**
 * event-palette — the five event colours, and the one place that decides what
 * colour an event's *text* is.
 *
 * Lives in `lib/` rather than in `event-block.tsx` for one reason: it has to be
 * importable by the node test suite, which evaluates the full
 * 5 colours × 14 themes × 2 schemes contrast matrix (`event-contrast.test.ts`).
 * `event-block.tsx` re-exports `EVENT_COLORS`, so the published entry point is
 * unchanged.
 *
 * ## Why the text colour is derived rather than picked
 *
 * It used to be a hardcoded Tailwind step per colour — `text-blue-800` in
 * light, `text-blue-200` in dark — painted over a *theme-token* background.
 * Those two things know nothing about each other: `--background` is Dracula's
 * `#fffbeb` in one theme and Nord's `#2e3440` in another, and nothing checked
 * that `blue-800` stayed legible on either. Five colours × fourteen themes ×
 * two schemes is 140 pairings, times hover and the off-hours wash, and not one
 * of them had ever been measured.
 *
 * The text is now the theme's OWN foreground pulled most of the way toward a
 * deep (light) or pale (dark) step of the event's ramp:
 *
 *     color-mix(in oklab, var(--kloq-event-ink) 70%, var(--foreground))
 *
 * Two properties fall out of that shape:
 *
 *  - the **ink** end is a 950/100 step, which is far from the mid-luminance
 *    band where a tinted foreground stops separating from a tinted background;
 *  - the **foreground** end ties the result to the live theme, so a dark theme
 *    lightens the text and a light one darkens it without a scheme branch.
 *
 * The percentages are not taste. They are the values that keep the worst case
 * in the whole matrix — `solarized` dark, emerald, hovered, off-hours — at
 * **4.95:1** for the time label and **6.03:1** for the title, both above AA's
 * 4.5. The test is the proof, and it fails if a theme, a tint alpha or one of
 * these numbers moves.
 *
 * Two themes (`solarized` light at 4.13:1 and `tokyo-night` light at 4.52:1)
 * ship body text that barely clears — or misses — AA in their own upstream
 * palettes. Deriving from `--foreground` alone would inherit that; anchoring
 * at the 950/100 end is what lets event text clear AA even there.
 */

import type { CalEvent } from "./calendar-types";

/**
 * Event tint palette — Tailwind scale colours, tuned per scheme.
 *
 * `text` is retained because `EVENT_COLORS` is a published export and removing
 * a field would break a slot override mid-minor. The built-in blocks NO LONGER
 * USE IT — see {@link EVENT_TEXT_CSS} — and it carries no contrast guarantee.
 *
 * `ink` is its replacement: it sets `--kloq-event-ink`, which the derived
 * colours below mix against. The `var(--color-*)` steps are written out
 * literally rather than generated, because Tailwind's scanner reads source
 * text and would never see a template literal.
 */
export const EVENT_COLORS: Record<
  CalEvent["color"],
  {
    tint: string;
    bar: string;
    /** @deprecated unused by the built-in blocks; no contrast guarantee */
    text: string;
    ink: string;
    solid: string;
    ring: string;
  }
> = {
  blue: {
    tint: "bg-blue-500/12 hover:bg-blue-500/18 dark:bg-blue-400/16 dark:hover:bg-blue-400/22",
    bar: "bg-blue-500 dark:bg-blue-400",
    text: "text-blue-800 dark:text-blue-200",
    ink: "[--kloq-event-ink:var(--color-blue-950)] dark:[--kloq-event-ink:var(--color-blue-100)]",
    solid: "var(--color-blue-500)",
    ring: "ring-blue-500/70 dark:ring-blue-400/70",
  },
  violet: {
    tint: "bg-violet-500/12 hover:bg-violet-500/18 dark:bg-violet-400/16 dark:hover:bg-violet-400/22",
    bar: "bg-violet-500 dark:bg-violet-400",
    text: "text-violet-800 dark:text-violet-200",
    ink: "[--kloq-event-ink:var(--color-violet-950)] dark:[--kloq-event-ink:var(--color-violet-100)]",
    solid: "var(--color-violet-500)",
    ring: "ring-violet-500/70 dark:ring-violet-400/70",
  },
  emerald: {
    tint: "bg-emerald-500/12 hover:bg-emerald-500/18 dark:bg-emerald-400/16 dark:hover:bg-emerald-400/22",
    bar: "bg-emerald-500 dark:bg-emerald-400",
    text: "text-emerald-800 dark:text-emerald-200",
    ink: "[--kloq-event-ink:var(--color-emerald-950)] dark:[--kloq-event-ink:var(--color-emerald-100)]",
    solid: "var(--color-emerald-500)",
    ring: "ring-emerald-500/70 dark:ring-emerald-400/70",
  },
  amber: {
    tint: "bg-amber-500/14 hover:bg-amber-500/20 dark:bg-amber-400/16 dark:hover:bg-amber-400/22",
    bar: "bg-amber-500 dark:bg-amber-400",
    text: "text-amber-800 dark:text-amber-200",
    ink: "[--kloq-event-ink:var(--color-amber-950)] dark:[--kloq-event-ink:var(--color-amber-100)]",
    solid: "var(--color-amber-500)",
    ring: "ring-amber-500/70 dark:ring-amber-400/70",
  },
  rose: {
    tint: "bg-rose-500/12 hover:bg-rose-500/18 dark:bg-rose-400/16 dark:hover:bg-rose-400/22",
    bar: "bg-rose-500 dark:bg-rose-400",
    text: "text-rose-800 dark:text-rose-200",
    ink: "[--kloq-event-ink:var(--color-rose-950)] dark:[--kloq-event-ink:var(--color-rose-100)]",
    solid: "var(--color-rose-500)",
    ring: "ring-rose-500/70 dark:ring-rose-400/70",
  },
};

export const EVENT_COLOR_KEYS = Object.keys(
  EVENT_COLORS,
) as CalEvent["color"][];

/* ── the derived text colours ──────────────────────────────────────── */

/** Ramp steps the `ink` classes above must use, per scheme. Asserted in the test. */
export const EVENT_INK_STEPS = { light: 950, dark: 100 } as const;

/** Share of the ink in the event's title colour; the rest is `--foreground`. */
export const EVENT_INK_MIX = 0.7;
/**
 * Share of the title colour kept in the secondary line (the time range); the
 * rest goes to `--background`.
 *
 * This replaces an `opacity-60`, which was the same intent done unsafely:
 * opacity composites against whatever happens to be behind the block — the
 * past-shade wash included — so the result was neither derived nor checkable.
 * A mix toward `--background` is a real colour the matrix can score, and 0.9
 * is as far as it can fade before the worst pairing drops under 4.5:1.
 */
export const EVENT_TIME_KEEP = 0.9;

/** The event title's colour. Tracks the live theme; no scheme branch needed. */
export const EVENT_TEXT_CSS = `color-mix(in oklab, var(--kloq-event-ink) ${Math.round(
  EVENT_INK_MIX * 100,
)}%, var(--foreground))`;

/** The secondary line (time range) — the same hue, one step quieter. */
export const EVENT_TIME_CSS = `color-mix(in oklab, ${EVENT_TEXT_CSS} ${Math.round(
  EVENT_TIME_KEEP * 100,
)}%, var(--background))`;

/* ── reading the spec back out of the classes ──────────────────────── */

/** One `bg-<ramp>/<alpha>` layer: which Tailwind colour, at what alpha. */
export interface TintLayer {
  /** e.g. `blue-500` — a key into Tailwind's `--color-*` palette */
  ramp: string;
  /** 0–1 */
  alpha: number;
}

export interface TintSpec {
  rest: TintLayer;
  hover: TintLayer;
}

const TINT_RE = /^(dark:)?(hover:)?bg-([a-z]+-\d+)\/(\d+)$/;
const INK_RE =
  /^(dark:)?\[--kloq-event-ink:var\(--color-([a-z]+-\d+)\)\]$/;

/**
 * Read the tint back out of the Tailwind class string.
 *
 * Derived rather than duplicated on purpose: the contrast matrix has to score
 * the background the block ACTUALLY paints, and a hand-maintained copy of
 * these numbers would drift from the classes the moment someone nudged one.
 */
export function parseTint(className: string): Record<"light" | "dark", TintSpec> {
  const out: Record<string, Partial<TintSpec>> = { light: {}, dark: {} };
  for (const token of className.split(/\s+/).filter(Boolean)) {
    const m = TINT_RE.exec(token);
    if (!m) continue;
    const [, dark, hover, ramp, alpha] = m;
    out[dark ? "dark" : "light"][hover ? "hover" : "rest"] = {
      ramp,
      alpha: Number(alpha) / 100,
    };
  }
  for (const scheme of ["light", "dark"] as const) {
    if (!out[scheme].rest)
      throw new Error(`tint: no rest layer for ${scheme} in "${className}"`);
    // no explicit hover variant → hover is the rest layer
    out[scheme].hover ??= out[scheme].rest;
  }
  return out as Record<"light" | "dark", TintSpec>;
}

/** The same, for the `ink` classes: which ramp step each scheme resolves to. */
export function parseInk(className: string): Record<"light" | "dark", string> {
  const out: Partial<Record<"light" | "dark", string>> = {};
  for (const token of className.split(/\s+/).filter(Boolean)) {
    const m = INK_RE.exec(token);
    if (!m) continue;
    out[m[1] ? "dark" : "light"] = m[2];
  }
  if (!out.light || !out.dark)
    throw new Error(`ink: missing a scheme in "${className}"`);
  return out as Record<"light" | "dark", string>;
}
