// Screenshots the demo, landing and docs at every breakpoint, then stitches
// per-viewport contact sheets. Needs a dev server on :3000 (or KLOQ_URL).
//
//   node scripts/responsive-sweep.mjs
//   → screenshots/responsive/<viewport>/<state>.png
//   → screenshots/responsive/_sheets/<viewport>.png

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3000";
const OUT = path.resolve("screenshots/responsive");
const VIEWPORTS = [
  { name: "320-xs-phone", w: 320, h: 568, dpr: 2 },
  { name: "375-phone", w: 375, h: 812, dpr: 2 },
  { name: "430-phone-lg", w: 430, h: 932, dpr: 2 },
  { name: "640-sm", w: 640, h: 900, dpr: 1 },
  { name: "768-md-tablet", w: 768, h: 1024, dpr: 1 },
  { name: "1024-lg", w: 1024, h: 768, dpr: 1 },
  { name: "1280-xl", w: 1280, h: 800, dpr: 1 },
  { name: "1536-2xl", w: 1536, h: 960, dpr: 1 },
  { name: "1920-fhd", w: 1920, h: 1080, dpr: 1 },
];

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const dir = `${OUT}/${vp.name}`;
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: vp.dpr,
    hasTouch: vp.w < 640,
  });
  const page = await ctx.newPage();
  const errors = new Set();
  page.on("pageerror", (e) => errors.add(e.message));
  await page.addInitScript(() => {
    localStorage.setItem("kloq-demo-onboarded", "1");
    localStorage.removeItem("kloq:design-panel:v1");
    localStorage.removeItem("kloq:events:v2");
  });
  const shot = (n) => page.screenshot({ path: `${dir}/${n}.png` });
  const key = async (k) => {
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
    await page.keyboard.press(k);
    await page.waitForTimeout(500);
  };
  const overflows = () =>
    page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

  await page.goto(`${BASE}/demo`);
  await page.waitForSelector("[data-cal-event]", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(700);
  await shot("1-week");
  const demoOverflow = await overflows();
  await key("d");
  await shot("2-day");
  await key("m");
  await shot("3-month");
  await key("a");
  await shot("4-agenda");
  await key("y");
  await shot("5-year");
  await key("w");
  const ev = page.locator("[data-cal-event]").first();
  if (await ev.count()) {
    await ev.click({ force: true });
    await page.waitForTimeout(600);
  }
  await shot("6-event-panel");
  await page.keyboard.press("Escape");
  await key("Meta+k");
  await shot("7-command");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByRole("button", { name: /design mode/i }).click({ force: true }).catch(() => {});
    await page.waitForTimeout(700);
    if (await page.evaluate(() => document.documentElement.hasAttribute("data-design-mode"))) break;
  }
  await page.waitForTimeout(400);
  await shot("8-design-panel");
  await page.goto(`${BASE}/`);
  await page.waitForTimeout(800);
  await shot("9-landing");
  const landingOverflow = await overflows();
  await page.goto(`${BASE}/docs/quick-start`);
  await page.waitForTimeout(800);
  await shot("10-docs");
  const docsOverflow = await overflows();
  console.log(
    `${vp.name.padEnd(16)} overflow: demo=${demoOverflow} landing=${landingOverflow} docs=${docsOverflow}` +
      (errors.size ? ` errors: ${[...errors].join(" | ")}` : ""),
  );
  await ctx.close();
}

// contact sheets
fs.mkdirSync(`${OUT}/_sheets`, { recursive: true });
const page = await browser.newPage({ viewport: { width: 2000, height: 1000 } });
for (const vp of VIEWPORTS) {
  const files = fs
    .readdirSync(`${OUT}/${vp.name}`)
    .filter((f) => f.endsWith(".png"))
    .sort((a, b) => parseInt(a) - parseInt(b));
  const w = vp.w < 640 ? 380 : 640;
  const figures = files.map((f) => {
    const src = fs.readFileSync(`${OUT}/${vp.name}/${f}`).toString("base64");
    return `<figure style="margin:0;width:${w}px"><figcaption style="color:#fff;padding:2px 4px">${vp.name} · ${f.replace(".png", "")}</figcaption><img src="data:image/png;base64,${src}" style="width:${w}px;display:block;background:#fff"></figure>`;
  });
  await page.setContent(
    `<body style="margin:0;background:#666;font:13px system-ui;display:flex;flex-wrap:wrap;gap:8px;padding:8px;width:1960px">${figures.join("")}</body>`,
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/_sheets/${vp.name}.png`, fullPage: true });
}
await browser.close();
