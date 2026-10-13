// Keyboard probe for the command dialogs: focus goes in on open, Tab stays inside, focus returns on close,
// and the same holds on a second open.
//   node screenshots/audit/_scripts/foundation-focus.mjs

import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:3217";
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const POPUP = "[data-slot=command-dialog-popup]";

const where = () => {
  const a = document.activeElement;
  const dialog = document.querySelector("[data-slot=command-dialog-popup]");
  const name = a?.getAttribute("aria-label") ?? a?.getAttribute("placeholder") ?? a?.textContent?.trim() ?? "";
  return { el: `${a?.tagName.toLowerCase()}${a?.hasAttribute("data-base-ui-focus-guard") ? "[guard]" : ""} "${name.slice(0, 28)}"`, inside: !!dialog?.contains(a) };
};

const browser = await chromium.launch();

async function probe(name, path, focusFirst) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("kloq-demo-onboarded", "1");
    } catch {}
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForTimeout(3000);
  await focusFirst(page);
  const rounds = [];
  for (let round = 1; round <= 2; round++) {
    const before = await page.evaluate(where);
    for (let attempt = 0; attempt < 4 && !(await page.locator(POPUP).count()); attempt++) {
      await page.keyboard.press(`${MOD}+k`);
      await page.locator(POPUP).waitFor({ timeout: 5000 }).catch(() => {});
    }
    await page.waitForTimeout(400);
    const opened = await page.evaluate(where);
    const tabs = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(60);
      tabs.push(await page.evaluate(where));
    }
    await page.keyboard.press("Escape");
    await page.locator(POPUP).waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    const after = await page.evaluate(where);
    rounds.push({ round, before: before.el, focusOnOpen: opened.el, tabStaysInside: tabs.every((t) => t.inside), tabEscapedTo: tabs.find((t) => !t.inside)?.el, afterClose: after.el, restored: after.el === before.el });
  }
  await ctx.close();
  console.log(name);
  for (const r of rounds) console.log(" ", JSON.stringify(r));
  return rounds;
}

const results = [
  await probe("docs search, opened by hotkey from a focused sidebar link", "/docs", (page) => page.getByRole("link", { name: "Installation" }).first().focus()),
  await probe("demo command menu, opened by hotkey from a focused event", "/demo", async (page) => {
    await page.locator("[data-cal-event]").first().waitFor({ timeout: 60_000 });
    await page.locator("[data-cal-event][tabindex='0']").first().focus();
  }),
];

// a command that opens another dialog keeps focus there: the palette must not pull it back
async function handoff() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("kloq-demo-onboarded", "1");
    } catch {}
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/demo`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.locator("[data-cal-event]").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.locator("[data-cal-event][tabindex='0']").first().focus();
  for (let attempt = 0; attempt < 4 && !(await page.locator(POPUP).count()); attempt++) {
    await page.keyboard.press(`${MOD}+k`);
    await page.locator(POPUP).waitFor({ timeout: 5000 }).catch(() => {});
  }
  await page.keyboard.type("settings", { delay: 15 });
  await page.waitForTimeout(600);
  const item = page.locator("[data-slot=command-item]", { hasText: "Open settings" }).first();
  for (let i = 0; i < 12; i++) {
    if (await item.evaluate((e) => e.hasAttribute("data-highlighted")).catch(() => false)) break;
    await page.keyboard.press("ArrowDown");
  }
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  const inSettings = () => !!document.querySelector("[data-slot=dialog-popup]")?.contains(document.activeElement);
  const focusInside = await page.evaluate(inSettings);
  const tabs = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(60);
    tabs.push(await page.evaluate(inSettings));
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
  const after = await page.evaluate(where);
  await ctx.close();
  const out = { settingsHasFocus: focusInside, tabStaysInSettings: tabs.every(Boolean), afterSettingsClose: after.el };
  console.log("demo command menu -> Open settings");
  console.log(" ", JSON.stringify(out));
  return out;
}
const handed = await handoff();

await browser.close();
process.exit(results.flat().every((r) => r.tabStaysInside && r.restored) && handed.settingsHasFocus && handed.tabStaysInSettings ? 0 : 1);
