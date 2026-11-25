/**
 * Token contrast for every theme and scheme, read from the shipped stylesheet: text on the
 * surface it sits on clears 4.5:1, and the focus ring, now line and brand mark clear 3:1.
 * A new theme block that misses either bar fails here.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, mixOklab, mixSrgb, over, parseColor, type RGB, type RGBA } from "./color";

const here = dirname(fileURLToPath(import.meta.url));
// the default tokens and the named themes, in the order the built stylesheet has them
const css = ["../styles/kloq.css", "../styles/themes.css"]
  .map((file) => readFileSync(resolve(here, file), "utf8"))
  .join("\n")
  .replace(/\/\*[\s\S]*?\*\//g, "");
const tailwind = readFileSync(createRequire(import.meta.url).resolve("tailwindcss/theme.css"), "utf8");

type Vars = Map<string, string>;
type Scheme = "light" | "dark";

const declarations = (body: string): [string, string][] =>
  [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]);

const PALETTE: Vars = new Map(declarations(tailwind).filter(([name]) => name.startsWith("--color-")));

/** The rule whose selector list ends with `lastSelector`. */
function rule(lastSelector: string): [string, string][] {
  const i = css.indexOf(`${lastSelector} {`);
  if (i === -1) throw new Error(`no rule ends with: ${lastSelector}`);
  return declarations(css.slice(i + lastSelector.length + 2, css.indexOf("\n}", i)));
}

/** The cascade for one (theme, scheme), in source order: base, any-theme derivations, the theme. */
function scope(theme: string | null, scheme: Scheme): Vars {
  const layers = ["\n[data-kloq-root]"];
  if (scheme === "dark") layers.push("\n[data-kloq-root].dark");
  if (theme) {
    layers.push("\n[data-kloq-theme][data-kloq-root]");
    if (scheme === "dark") layers.push("\n[data-kloq-theme][data-kloq-root].dark");
    layers.push(`\n[data-kloq-theme="${theme}"][data-kloq-root]`);
    if (scheme === "dark") layers.push(`\n[data-kloq-theme="${theme}"][data-kloq-root].dark`);
  }
  const vars: Vars = new Map();
  for (const selector of layers) for (const [name, value] of rule(selector)) vars.set(name, value);
  return vars;
}

function splitTopLevel(src: string, separator: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of src) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === separator && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function splitWeight(arg: string): [string, number | null] {
  const m = /^(.*?)\s+(\d+(?:\.\d+)?)%$/.exec(arg);
  return m ? [m[1].trim(), Number(m[2]) / 100] : [arg, null];
}

/** `var()`, `color-mix()`, Tailwind's `--alpha()` and literals, resolved the way a browser would. */
function resolveColor(value: string, vars: Vars, depth = 0): RGBA {
  const v = value.trim();
  if (depth > 16) throw new Error(`var() cycle at: ${value}`);

  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) {
    const next = vars.get(ref[1]) ?? PALETTE.get(ref[1]);
    if (next === undefined) throw new Error(`unresolved token: ${ref[1]}`);
    return resolveColor(next, vars, depth + 1);
  }
  if (v.startsWith("--alpha(") && v.endsWith(")")) {
    const [color, alpha] = splitTopLevel(v.slice("--alpha(".length, -1), "/");
    const c = resolveColor(color, vars, depth + 1);
    return { ...c, a: c.a * (Number.parseFloat(alpha) / 100) };
  }
  if (v.startsWith("color-mix(") && v.endsWith(")")) {
    const [space, first, second] = splitTopLevel(v.slice("color-mix(".length, -1), ",");
    const [aSrc, aWeight] = splitWeight(first);
    const [bSrc, bWeight] = splitWeight(second);
    const weight = aWeight ?? (bWeight === null ? 0.5 : 1 - bWeight);
    const a = resolveColor(aSrc, vars, depth + 1);
    const b = resolveColor(bSrc, vars, depth + 1);
    return /oklab/.test(space) ? mixOklab(a, b, weight) : mixSrgb(a, b, weight);
  }
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const parsed = parseColor(v);
  if (!parsed) throw new Error(`cannot parse colour: ${v}`);
  return parsed;
}

const WHITE: RGB = { r: 1, g: 1, b: 1 };

/** Layers painted bottom-up over white, as the page would. */
function paint(vars: Vars, ...layers: string[]): RGB {
  return layers.reduce<RGB>((under, layer) => over(resolveColor(layer, vars), under), WHITE);
}

const token = (name: string) => `var(--${name})`;
const DRAFT_FILL = "color-mix(in oklab, var(--kloq-draft) 16%, transparent)";
/** `dark:bg-input/32`: what Input, Textarea and Select paint in the dark scheme (they are `bg-background` in light). */
const DARK_FIELD = "color-mix(in oklab, var(--input) 32%, transparent)";

/** [text, the surfaces under it bottom-up] */
const TEXT: [string, string[]][] = [
  ["foreground", ["background"]],
  ["foreground", ["background", "muted"]],
  ["card-foreground", ["background", "card"]],
  ["popover-foreground", ["background", "popover"]],
  ["primary-foreground", ["background", "primary"]],
  ["secondary-foreground", ["background", "secondary"]],
  ["accent-foreground", ["background", "accent"]],
  ["accent-foreground", ["background", "popover", "accent"]],
  ["muted-foreground", ["background"]],
  ["muted-foreground", ["background", "card"]],
  ["muted-foreground", ["background", "popover"]],
  ["muted-foreground", ["background", "muted"]],
  ["muted-foreground", ["background", "card", "muted"]],
  ["muted-foreground", ["background", "accent"]],
  ["muted-foreground", ["background", "popover", "accent"]],
  ["muted-foreground", ["background", "code"]],
  ["code-foreground", ["background", "code"]],
  ["sidebar-foreground", ["background", "sidebar"]],
  ...["destructive", "success", "warning", "info", "brand"].flatMap((status): [string, string[]][] => [
    [`${status}-foreground`, ["background"]],
    [`${status}-foreground`, ["background", "card"]],
  ]),
];
const INDICATORS: [string, string[]][] = [
  ["ring", ["background"]],
  ["ring", ["background", "card"]],
  ["kloq-now", ["background"]],
  ["brand", ["background"]],
];

const themes: (string | null)[] = [
  null,
  ...new Set([...css.matchAll(/\[data-kloq-theme="([\w-]+)"\]\[data-kloq-root\] \{/g)].map((m) => m[1])),
];

function shortfalls(vars: Vars, scheme: Scheme): string[] {
  const out: string[] = [];
  const check = (label: string, bar: number, mark: string, under: string[]) => {
    const surface = paint(vars, ...under);
    const ratio = contrastRatio(over(resolveColor(mark, vars), surface), surface);
    if (ratio < bar) out.push(`${label}: ${ratio.toFixed(2)} < ${bar}`);
  };
  for (const [text, surfaces] of TEXT)
    check(`${text} on ${surfaces.slice(1).join(" > ") || "background"}`, 4.5, token(text), surfaces.map(token));
  for (const [mark, surfaces] of INDICATORS)
    check(`${mark} on ${surfaces.at(-1)}`, 3, token(mark), surfaces.map(token));
  check("draft label on the draft fill", 4.5, token("kloq-draft-ink"), [token("background"), DRAFT_FILL]);
  check("destructive button text", 4.5, token("background"), [token("destructive-foreground")]);
  check("destructive-outline text on popover", 4.5, token("destructive-foreground"), [token("background"), token("popover")]);
  if (scheme === "dark") {
    check("placeholder on a field", 4.5, token("muted-foreground"), [token("background"), DARK_FIELD]);
    check("placeholder on a field in a card", 4.5, token("muted-foreground"), [token("background"), token("card"), DARK_FIELD]);
    check("destructive-outline text on a field", 4.5, token("destructive-foreground"), [token("background"), DARK_FIELD]);
  }
  return out;
}

describe("theme token contrast", () => {
  it("reads every theme the stylesheet ships", () => {
    expect(themes.length).toBe(19);
  });

  for (const theme of themes)
    for (const scheme of ["light", "dark"] as const)
      it(`${theme ?? "default"} / ${scheme}`, () => {
        expect(shortfalls(scope(theme, scheme), scheme).join("\n")).toBe("");
      });
});
