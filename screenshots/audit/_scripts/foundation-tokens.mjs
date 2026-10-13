// Foundation token probe: resolves every semantic token under each theme x scheme in a real
// browser and reports (a) tokens a theme leaves at the base value while it moves --background,
// (b) text/surface pairs under WCAG AA, (c) @theme-inline variables that never reach runtime.
//   ROUND=1 node screenshots/audit/_scripts/foundation-tokens.mjs
// Writes screenshots/audit/round-$ROUND/foundation/token-probe.json. Read-only against the dev server.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const ROUND = process.env.ROUND ?? "1";
const BASE = process.env.BASE_URL ?? "http://localhost:3217";
const OUT = join(ROOT, `screenshots/audit/round-${ROUND}/foundation`);

const css = readFileSync(join(ROOT, "packages/kloq/src/styles/kloq.css"), "utf8");
const themes = ["", ...new Set([...css.matchAll(/data-kloq-theme="([^"]+)"/g)].map((m) => m[1]))];

const TOKENS = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary", "primary-foreground",
  "secondary", "secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground", "border", "input", "ring",
  "destructive", "destructive-foreground", "success", "success-foreground", "warning", "warning-foreground", "info", "info-foreground",
  "code", "code-foreground", "code-highlight", "sidebar", "sidebar-foreground", "sidebar-border", "sidebar-accent",
  "sidebar-accent-foreground", "sidebar-primary", "sidebar-primary-foreground", "sidebar-ring", "brand", "brand-foreground",
];
// the same matrix as packages/kloq/src/lib/theme-contrast.test.ts: [text, surfaces bottom-up]
const PAIRS = [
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
  ...["destructive", "success", "warning", "info", "brand"].flatMap((status) => [
    [`${status}-foreground`, ["background"]],
    [`${status}-foreground`, ["background", "card"]],
  ]),
  ["kloq-draft-ink", ["background", "color-mix(in oklab, var(--kloq-draft) 16%, transparent)"]],
];
// non-text indicators: 3:1 is the bar
const INDICATORS = [
  ["ring", ["background"]],
  ["ring", ["background", "card"]],
  ["kloq-now", ["background"]],
  ["brand", ["background"]],
];
const RUNTIME_VARS = ["--color-input", "--color-primary", "--color-background", "--color-ring", "--color-foreground", "--color-blue-500", "--radius-lg", "--shadow-xs", "--font-mono", "--font-heading", "--font-sans"];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(`${BASE}/pricing`, { waitUntil: "domcontentloaded", timeout: 90_000 });
await page.waitForSelector("body[data-kloq-root]", { timeout: 60_000 });

const result = { themes: {}, unthemed: {}, low_contrast: [], runtime_vars: {} };
const rawByKey = {};

for (const theme of themes) {
  for (const scheme of ["light", "dark"]) {
    const data = await page.evaluate(
      ({ theme, scheme, TOKENS, PAIRS, INDICATORS, RUNTIME_VARS }) => {
        const html = document.documentElement;
        html.classList.toggle("dark", scheme === "dark");
        if (theme) html.setAttribute("data-kloq-theme", theme);
        else html.removeAttribute("data-kloq-theme");
        const probe = document.createElement("div");
        document.body.appendChild(probe);
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        ctx.canvas.width = ctx.canvas.height = 1;
        const computedExpr = (expr) => {
          probe.style.backgroundColor = "";
          probe.style.backgroundColor = expr;
          return getComputedStyle(probe).backgroundColor;
        };
        const computed = (token) => {
          probe.style.backgroundColor = "";
          probe.style.backgroundColor = `var(--${token})`;
          return getComputedStyle(probe).backgroundColor;
        };
        // paint the layers bottom-up over `ground` and read the opaque result: no alpha maths of our own
        const paint = (ground, ...layers) => {
          ctx.globalCompositeOperation = "source-over";
          ctx.fillStyle = ground;
          ctx.fillRect(0, 0, 1, 1);
          for (const l of layers) {
            ctx.fillStyle = l;
            ctx.fillRect(0, 0, 1, 1);
          }
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const lum = (c) => {
          const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
        };
        const ratio = (a, b) => {
          const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
          return (hi + 0.05) / (lo + 0.05);
        };
        const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
        const raw = Object.fromEntries(TOKENS.map((t) => [t, computed(t)]));
        const values = Object.fromEntries(
          TOKENS.map((t) => {
            const onWhite = paint("#fff", raw[t]);
            const onBlack = paint("#000", raw[t]);
            const opaque = onWhite.every((v, i) => v === onBlack[i]);
            // translucent tokens are shown as they land on --background
            return [t, opaque ? hex(onWhite) : `${hex(paint("#fff", raw.background, raw[t]))} (translucent, over background)`];
          }),
        );
        const layer = (x) => (x.includes("(") ? computedExpr(x) : (raw[x] ?? computed(x)));
        const score = ([mark, surfaces]) => {
          const stack = surfaces.map(layer);
          const s = paint("#fff", ...stack);
          const t = paint("#fff", ...stack, layer(mark));
          const on = surfaces.slice(1).map((x) => (x.includes("(") ? "draft fill" : x)).join(" > ") || "background";
          return { pair: `${mark} on ${on}`, ratio: Math.round(ratio(t, s) * 100) / 100, text: hex(t), surface: hex(s) };
        };
        const pairs = PAIRS.map(score);
        const indicators = INDICATORS.map(score);
        const cs = getComputedStyle(document.body);
        const runtime = Object.fromEntries(RUNTIME_VARS.map((v) => [v, cs.getPropertyValue(v).trim()]));
        probe.remove();
        // rules and inline styles that read a `--color-*` theme variable instead of the runtime token
        const sw = document.createElement("input");
        sw.type = "checkbox";
        sw.className = "dm-switch";
        sw.style.transition = "none";
        document.body.appendChild(sw);
        const off = getComputedStyle(sw).backgroundColor;
        sw.checked = true;
        const on = getComputedStyle(sw).backgroundColor;
        sw.remove();
        const box = document.createElement("div");
        document.body.appendChild(box);
        box.style.outline = "2px solid var(--color-ring)";
        const viaThemeVar = getComputedStyle(box).outlineStyle;
        box.style.outline = "2px solid var(--ring)";
        const viaToken = getComputedStyle(box).outlineStyle;
        box.remove();
        const themeVarUse = { dm_switch_off: off, dm_switch_on: on, outline_via_color_ring: viaThemeVar, outline_via_ring: viaToken };
        return { values, raw, pairs, indicators, runtime, themeVarUse };
      },
      { theme, scheme, TOKENS, PAIRS, INDICATORS, RUNTIME_VARS },
    );
    const key = `${theme || "coss"}:${scheme}`;
    result.themes[key] = data.values;
    rawByKey[key] = data.raw;
    if (!theme) {
      result.runtime_vars[scheme] = data.runtime;
      (result.theme_var_use ??= {})[scheme] = data.themeVarUse;
    }
    for (const p of data.pairs) if (p.ratio < 4.5) result.low_contrast.push({ theme: key, ...p });
    for (const p of data.indicators) if (p.ratio < 3) result.low_contrast.push({ theme: key, bar: 3, ...p });
  }
}

// tokens a theme never moves, although it does move --background
for (const [key, values] of Object.entries(result.themes)) {
  const [theme, scheme] = key.split(":");
  if (theme === "coss") continue;
  const base = rawByKey[`coss:${scheme}`];
  const mine = rawByKey[key];
  if (mine.background === base.background) continue;
  // same declared colour as the unthemed base, and opaque (a translucent wash adapts on its own)
  const same = TOKENS.filter((t) => mine[t] === base[t] && !values[t].includes("translucent"));
  if (same.length) result.unthemed[key] = same;
}

await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "token-probe.json"), `${JSON.stringify(result, null, 2)}\n`);

console.log(`themes probed: ${themes.length} x 2 schemes`);
console.log("\nruntime variables on <body> (light):");
for (const [k, v] of Object.entries(result.runtime_vars.light)) console.log(`  ${k.padEnd(20)} ${v || "(empty: not defined at runtime)"}`);
console.log("\n.dm-switch and `var(--color-ring)` as the browser resolves them:");
for (const [scheme, v] of Object.entries(result.theme_var_use)) console.log(`  ${scheme.padEnd(6)} ${JSON.stringify(v)}`);
console.log("\nopaque tokens left at the base value while the theme moves --background:");
const tally = {};
for (const list of Object.values(result.unthemed)) for (const t of list) tally[t] = (tally[t] ?? 0) + 1;
for (const [t, n] of Object.entries(tally).sort((a, b) => b[1] - a[1])) console.log(`  ${t.padEnd(28)} ${n} of ${Object.keys(result.themes).length - 2} theme x scheme`);
console.log(`\ntext pairs under 4.5:1 and indicators under 3:1 (${result.low_contrast.length}):`);
for (const p of result.low_contrast.sort((a, b) => a.ratio - b.ratio)) console.log(`  ${String(p.ratio).padEnd(5)} ${p.theme.padEnd(20)} ${p.pair.padEnd(36)} ${p.text} on ${p.surface}`);
