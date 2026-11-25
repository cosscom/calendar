/**
 * The contrast matrix — every event colour, on every theme, in both schemes.
 *
 * The audit's finding was that event text was a hardcoded Tailwind step over a
 * theme-token background with "no contrast guarantee across 5 colours × 19
 * themes × 2 modes". This is that guarantee, and it is a real one: the test
 * reads the SHIPPED stylesheet, resolves the theme tokens the way a browser
 * would (`var()`, `color-mix()`, Tailwind's oklch palette), paints the tint
 * the block actually paints, and scores the text the block actually renders.
 *
 * Nothing here is a fixture. If someone edits a theme's `--foreground`, or
 * nudges a tint alpha in `EVENT_COLORS`, or changes `EVENT_INK_MIX`, this
 * fails — which is the whole point.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AA_LARGE_TEXT,
  AA_NORMAL_TEXT,
  contrastRatio,
  mixOklab,
  mixSrgb,
  over,
  parseColor,
  type RGB,
  type RGBA,
} from "./color";
import {
  EVENT_COLORS,
  EVENT_COLOR_KEYS,
  EVENT_INK_MIX,
  EVENT_INK_STEPS,
  EVENT_TIME_KEEP,
  parseInk,
  parseTint,
} from "./event-palette";

/* ── reading the real stylesheets ──────────────────────────────────── */

const here = dirname(fileURLToPath(import.meta.url));
// the default tokens and the named themes, in the order the built stylesheet has them
const KLOQ_CSS = ["../styles/kloq.css", "../styles/themes.css"].map((file) => resolve(here, file));
const TAILWIND_CSS = createRequire(import.meta.url).resolve(
  "tailwindcss/theme.css",
);

const css = KLOQ_CSS.map((file) => readFileSync(file, "utf8")).join("\n");
const tailwind = readFileSync(TAILWIND_CSS, "utf8");

type Vars = Map<string, string>;

/** Every `--x: value;` inside the block whose selector matches `selector`. */
function block(source: string, selector: string): Vars {
  const vars: Vars = new Map();
  const i = source.indexOf(selector + " {");
  if (i === -1) throw new Error(`no block for selector: ${selector}`);
  const body = source.slice(i + selector.length + 2, source.indexOf("}", i));
  for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
    vars.set(name, value.trim());
  return vars;
}

/** Tailwind's `--color-*` ramp — the leaves every theme token bottoms out in. */
const PALETTE: Vars = (() => {
  const vars: Vars = new Map();
  for (const [, name, value] of tailwind.matchAll(
    /(--color-[\w-]+)\s*:\s*([^;]+);/g,
  ))
    vars.set(name, value.trim());
  return vars;
})();

/** Every `[data-kloq-theme="x"]` block in the sheet, plus the built-in default. */
function themeIds(): string[] {
  const ids = new Set<string>();
  for (const [, id] of css.matchAll(/\[data-kloq-theme="([\w-]+)"\]\[data-kloq-root\]/g))
    ids.add(id);
  return [...ids];
}

/** Token scope for a (theme, scheme): the base block with the theme layered on. */
function scope(theme: string | null, scheme: "light" | "dark"): Vars {
  // tokens are scoped to [data-kloq-root]; `block` keys on the selector that ends each list
  const base = block(css, scheme === "dark" ? "[data-kloq-root].dark" : "[data-kloq-root]");
  const vars = new Map(base);
  if (theme)
    for (const [k, v] of block(
      css,
      scheme === "dark"
        ? `[data-kloq-theme="${theme}"][data-kloq-root].dark`
        : `[data-kloq-theme="${theme}"][data-kloq-root]`,
    ))
      vars.set(k, v);
  return vars;
}

/* ── resolving a value the way a browser would ─────────────────────── */

/** Split `color-mix(...)`'s arguments on top-level commas. */
function topLevelSplit(src: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of src) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/**
 * A CSS colour expression → RGBA. Handles the three forms the themes use:
 * `var(--x)`, `color-mix(in <space>, A p%, B)` and a literal colour.
 */
function resolve_(value: string, vars: Vars, depth = 0): RGBA {
  const v = value.trim();
  if (depth > 12) throw new Error(`var() cycle at: ${value}`);

  const varMatch = /^var\((--[\w-]+)(?:\s*,\s*(.+))?\)$/.exec(v);
  if (varMatch) {
    const [, name, fallback] = varMatch;
    const next = vars.get(name) ?? PALETTE.get(name) ?? fallback;
    if (next === undefined) throw new Error(`unresolved token: ${name}`);
    return resolve_(next, vars, depth + 1);
  }

  if (v.startsWith("color-mix(")) {
    const parts = topLevelSplit(v.slice("color-mix(".length, -1));
    const space = parts[0].replace(/^in\s+/, "").trim();
    const [aSrc, pct] = splitWeight(parts[1]);
    const [bSrc] = splitWeight(parts[2]);
    const a = resolve_(aSrc, vars, depth + 1);
    const b = resolve_(bSrc, vars, depth + 1);
    const w = pct ?? 0.5;
    return space === "oklab" ? mixOklab(a, b, w) : mixSrgb(a, b, w);
  }

  const parsed = parseColor(v);
  if (!parsed) throw new Error(`cannot parse colour: ${v}`);
  return parsed;
}

/** `var(--x) 92%` → [`var(--x)`, 0.92]. */
function splitWeight(arg: string): [string, number | null] {
  const m = /^(.*?)\s+(\d+(?:\.\d+)?)%$/.exec(arg.trim());
  return m ? [m[1], Number(m[2]) / 100] : [arg.trim(), null];
}

const opaque = (c: RGBA): RGB => ({ r: c.r, g: c.g, b: c.b });

/* ── the model of what an event block paints ───────────────────────── */

interface Surface {
  /** the composited background behind the block's text */
  bg: RGB;
  /** the title colour */
  text: RGB;
  /** the time-label colour */
  time: RGB;
}

function paint(
  vars: Vars,
  scheme: "light" | "dark",
  color: (typeof EVENT_COLOR_KEYS)[number],
  opts: { hover: boolean; offHours: boolean },
): Surface {
  const background = opaque(resolve_("var(--background)", vars));
  const foreground = resolve_("var(--foreground)", vars);

  // the off-hours wash sits under the block: `--foreground` at 2.5%
  const backdrop = opts.offHours
    ? over({ ...foreground, a: 0.025 }, background)
    : background;

  const tint = parseTint(EVENT_COLORS[color].tint)[scheme];
  const layer = opts.hover ? tint.hover : tint.rest;
  const ramp = PALETTE.get(`--color-${layer.ramp}`);
  if (!ramp) throw new Error(`no Tailwind colour --color-${layer.ramp}`);
  const bg = over({ ...resolve_(ramp, vars), a: layer.alpha }, backdrop);

  // the shipped strings, evaluated numerically:
  //   text = color-mix(in oklab, var(--kloq-event-ink) 70%, var(--foreground))
  //   time = color-mix(in oklab, <text> 90%, var(--background))
  const inkRamp = parseInk(EVENT_COLORS[color].ink)[scheme];
  const inkValue = PALETTE.get(`--color-${inkRamp}`);
  if (!inkValue) throw new Error(`no Tailwind colour --color-${inkRamp}`);
  const text = mixOklab(resolve_(inkValue, vars), foreground, EVENT_INK_MIX);
  const time = mixOklab(text, { ...background, a: 1 }, EVENT_TIME_KEEP);
  return { bg, text: opaque(text), time: opaque(time) };
}

/* ── the matrix ────────────────────────────────────────────────────── */

const THEMES: (string | null)[] = [null, ...themeIds()];
const SCHEMES = ["light", "dark"] as const;

describe("event text contrast", () => {
  it("covers every theme the stylesheet ships", () => {
    // 18 named themes + the built-in default = 19
    expect(THEMES.length).toBe(19);
  });

  for (const theme of THEMES) {
    for (const scheme of SCHEMES) {
      const vars = scope(theme, scheme);
      const name = `${theme ?? "default"} / ${scheme}`;

      for (const color of EVENT_COLOR_KEYS) {
        for (const hover of [false, true]) {
          for (const offHours of [false, true]) {
            const state = [
              hover ? "hover" : "rest",
              offHours ? "off-hours" : "working",
            ].join(", ");

            it(`${name} — ${color} title (${state})`, () => {
              const { bg, text } = paint(vars, scheme, color, {
                hover,
                offHours,
              });
              expect(contrastRatio(text, bg)).toBeGreaterThanOrEqual(
                AA_NORMAL_TEXT,
              );
            });

            it(`${name} — ${color} time label (${state})`, () => {
              const { bg, time } = paint(vars, scheme, color, {
                hover,
                offHours,
              });
              expect(contrastRatio(time, bg)).toBeGreaterThanOrEqual(
                AA_NORMAL_TEXT,
              );
            });
          }
        }
      }
    }
  }
});

describe("the ink classes", () => {
  // The classes are literal strings (Tailwind's scanner reads source text, so
  // they cannot be generated) — which means nothing but this stops one of them
  // pointing at the wrong ramp or the wrong step.
  for (const color of EVENT_COLOR_KEYS)
    it(`${color} uses its own ramp at ${EVENT_INK_STEPS.light}/${EVENT_INK_STEPS.dark}`, () => {
      const ink = parseInk(EVENT_COLORS[color].ink);
      expect(ink.light).toBe(`${color}-${EVENT_INK_STEPS.light}`);
      expect(ink.dark).toBe(`${color}-${EVENT_INK_STEPS.dark}`);
    });
});

describe("the theme foregrounds this all rests on", () => {
  // The derivation only works because `--foreground` is legible on
  // `--background` in every theme. That is an assumption, so it is asserted:
  // a theme that broke it would fail here rather than 40 assertions later.
  for (const theme of THEMES)
    for (const scheme of SCHEMES)
      it(`${theme ?? "default"} / ${scheme} foreground on background`, () => {
        const vars = scope(theme, scheme);
        const fg = opaque(resolve_("var(--foreground)", vars));
        const bg = opaque(resolve_("var(--background)", vars));
        // NOT AA: two of the editor ports (solarized light at 4.13:1,
        // tokyo-night light at 4.52:1) ship upstream palettes that only just
        // clear — or miss — 4.5, and fidelity to the published palette is the
        // point of those themes. What the derivation actually needs is that
        // body text is separated from the page at all; the event text clears
        // AA on its own by anchoring at the 950/100 ink end. If a theme ever
        // fell below this, `EVENT_INK_MIX` would have to rise to compensate.
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(AA_LARGE_TEXT);
      });
});
