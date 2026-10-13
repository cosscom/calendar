// Foundation regression shots: the pages every token change touches, light + dark.
//   ROUND=2 node screenshots/audit/_scripts/foundation.mjs
// Writes PNGs and shots.json (console errors, overflow) to screenshots/audit/round-$ROUND/foundation/.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const ROUND = process.env.ROUND ?? "1";
const BASE = process.env.BASE_URL ?? "http://localhost:3217";
const OUT = join(ROOT, `screenshots/audit/round-${ROUND}/foundation`);
mkdirSync(OUT, { recursive: true });

const PAGES = [
  ["01-landing", "/", 1440],
  ["02-landing", "/", 375],
  ["03-demo", "/demo", 1440],
  ["04-docs", "/docs", 1440],
  ["05-docs-theming", "/docs/theming", 1440],
];

const browser = await chromium.launch();
const report = [];

async function open(scheme, width, path, { onboarded = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s[0]);
      if (s[1]) localStorage.setItem("kloq-demo-onboarded", "1");
    } catch {}
  }, [scheme, onboarded]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForSelector("body[data-kloq-root]", { timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
}

for (const scheme of ["light", "dark"]) {
  for (const [name, path, width] of PAGES) {
    const { ctx, page, errors } = await open(scheme, width, path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    const file = `${name}--${scheme}-${width}.png`;
    await page.screenshot({ path: join(OUT, file) });
    report.push({ file, path, errors, overflow });
    await ctx.close();
  }

  // the site Dialog over the calendar: one scrim for both primitive copies
  {
    const { ctx, page, errors } = await open(scheme, 1440, "/demo", { onboarded: false });
    await page.getByRole("dialog").waitFor({ timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(400);
    const file = `07-demo-onboarding-dialog--${scheme}-1440.png`;
    await page.screenshot({ path: join(OUT, file) });
    report.push({ file, path: "/demo", errors });
    await ctx.close();
  }

  // the view menu: full upstream Menu in the library, radio items with a shortcut
  {
    const { ctx, page, errors } = await open(scheme, 1440, "/demo");
    await page.locator("[data-kloq-root] [data-cal-event]").first().waitFor({ timeout: 30_000 }).catch(() => {});
    await page.getByRole("button", { name: "Calendar view" }).click();
    await page.waitForTimeout(400);
    const file = `06-demo-view-menu--${scheme}-1440.png`;
    await page.screenshot({ path: join(OUT, file) });
    report.push({ file, path: "/demo", errors, opened: (await page.locator('[data-slot="menu-popup"]').count()) > 0 });
    await page.keyboard.press("Escape");

    // focus fallback: a raw control with no ring classes of its own
    const outline = await page.evaluate(() => {
      const el = document.createElement("button");
      el.textContent = "raw";
      document.body.prepend(el);
      el.focus({ focusVisible: true });
      const cs = getComputedStyle(el);
      const out = { focusVisible: el.matches(":focus-visible"), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, offset: cs.outlineOffset };
      el.remove();
      return out;
    });
    report.push({ file: `focus-fallback--${scheme}`, outline });
    await ctx.close();
  }
}

await browser.close();
writeFileSync(join(OUT, "shots.json"), `${JSON.stringify(report, null, 2)}\n`);
for (const r of report) console.log(r.file.padEnd(40), r.overflow ? "OVERFLOW" : "", r.errors?.length ? `${r.errors.length} console error(s): ${r.errors[0]}` : "", r.outline ? JSON.stringify(r.outline) : "", r.opened === false ? "MENU DID NOT OPEN" : "");
