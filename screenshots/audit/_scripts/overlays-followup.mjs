// kloq-overlays follow-up probe: quick-add phrases, move-to offsets, clipboard flavours.
//   node screenshots/audit/_scripts/overlays-followup.mjs
// Writes screenshots/audit/round-3/kloq-overlays/followup-*.png and _followup.json

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, "screenshots/audit/round-3/kloq-overlays");
const MOD = process.platform === "darwin" ? "Meta" : "Control";
fs.mkdirSync(OUT, { recursive: true });
const out = {};
const browser = await chromium.launch();

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  await ctx.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem("kloq-demo-onboarded", "1");
    } catch {}
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(s);
    });
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/demo`, { timeout: 120_000, waitUntil: "domcontentloaded" });
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 120_000 });
  await page.waitForTimeout(900);
  return { ctx, page };
}

const lunch = (page) => page.locator('[data-cal-event^="seed-lunch"]').first();
const panel = (page) => page.locator("[data-event-panel]");
const cmd = (page) => page.getByRole("dialog", { name: /command menu/i });
const cmdItem = (page, re) =>
  cmd(page).locator("[data-slot=command-item]").filter({ hasText: re }).first();
const slug = (s) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
const safe = async (name, fn) => {
  try {
    out[name] = await fn();
  } catch (e) {
    out[name] = { error: String(e?.message ?? e).split("\n")[0] };
  }
};

const PHRASES = [
  "dinner at 7",
  "standup 7:30",
  "dinner 7-9",
  "drinks 8",
  "1 hour 30 minutes sync",
  "review 1-2pm for 1 hour 30 minutes",
];

await safe("quick add", async () => {
  const { ctx, page } = await open();
  const res = { now: await page.evaluate(() => new Date().toString()) };
  for (const phrase of PHRASES) {
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
    await page.keyboard.press(`${MOD}+k`);
    await cmd(page).waitFor();
    await page.keyboard.type("quick add");
    await cmdItem(page, /^Quick add…/).click();
    await page.keyboard.type(phrase);
    await page.waitForTimeout(400);
    const typed = await cmd(page).evaluate((el) => ({
      highlighted: [...el.querySelectorAll("[aria-hidden] span.underline")].map((s) => s.textContent),
      ignored: [...el.querySelectorAll("[data-ignored]")].map((s) => s.textContent),
      preview: el.querySelector("[id][class*=h-17]")?.innerText.replace(/\s+/g, " ").trim() ?? null,
    }));
    await cmd(page).screenshot({ path: path.join(OUT, `followup-quick-add-${slug(phrase)}.png`) });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);
    const created = await page.evaluate(() => {
      const p = document.querySelector("[data-event-panel]");
      const title = p?.getAttribute("aria-label")?.split(" — ")[0] ?? "";
      const blocks = [...document.querySelectorAll("[data-cal-event]")]
        .filter((b) => !b.getAttribute("data-cal-event").startsWith("seed-") && b.textContent.includes(title))
        .map((b) => (b.getAttribute("aria-label") ?? b.textContent).replace(/\s+/g, " ").trim());
      return { panel: p?.innerText.replace(/\s+/g, " ").trim().slice(0, 140) ?? null, blocks: blocks.slice(-1) };
    });
    res[phrase] = { ...typed, created };
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
  await ctx.close();
  return res;
});

await safe("move to", async () => {
  const { ctx, page } = await open();
  const res = { now: await page.evaluate(() => new Date().toString()) };
  await lunch(page).click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  await page.keyboard.press(`${MOD}+k`);
  await cmd(page).waitFor();
  await page.keyboard.type("move");
  await cmdItem(page, /^Move/).click();
  for (const phrase of ["in 2 hours", "3pm", "in 30 hours"]) {
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.type(phrase);
    await page.waitForTimeout(400);
    res[phrase] = (await cmd(page).innerText()).replace(/\s+/g, " ").trim().slice(0, 220);
    if (phrase === "in 2 hours")
      await cmd(page).screenshot({ path: path.join(OUT, "followup-move-to-in-2-hours.png") });
  }
  await ctx.close();
  return res;
});

// an all-day event moves by day and refuses a no-op (the demo's own all-day events are read-only)
await safe("move to, all-day", async () => {
  const { ctx, page } = await open();
  const res = { now: await page.evaluate(() => new Date().toString()) };
  await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
  await page.keyboard.press(`${MOD}+k`);
  await cmd(page).waitFor();
  await page.keyboard.type("quick add");
  await cmdItem(page, /^Quick add…/).click();
  await page.keyboard.type("offsite thursday");
  await page.keyboard.press("Enter");
  await panel(page).waitFor();
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await page.keyboard.press(`${MOD}+k`);
  await cmd(page).waitFor();
  await page.keyboard.type("move");
  await cmdItem(page, /^Move/).click();
  for (const phrase of ["in 2 hours", "3pm", "thursday", "tomorrow 3pm"]) {
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.type(phrase);
    await page.waitForTimeout(400);
    res[phrase] = (await cmd(page).innerText()).replace(/\s+/g, " ").trim().slice(0, 220);
    if (phrase === "thursday") {
      await cmd(page).screenshot({ path: path.join(OUT, "followup-move-to-all-day-same-day.png") });
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      res["Enter on a no-op keeps the menu open"] = await cmd(page).isVisible();
    }
  }
  await ctx.close();
  return res;
});

await safe("clipboard", async () => {
  const { ctx, page } = await open({ permissions: ["clipboard-read", "clipboard-write"] });
  await lunch(page).click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  await page.keyboard.press(`${MOD}+a`);
  await page.waitForTimeout(300);
  await lunch(page).click({ button: "right", position: { x: 10, y: 6 } });
  const menu = page.getByRole("menu");
  await menu.waitFor();
  const copyRow = menu.getByRole("menuitem", { name: /^Copy/ });
  const res = { copyLabel: (await copyRow.innerText()).replace(/\s+/g, " ").trim() };
  await page.screenshot({ path: path.join(OUT, "followup-copy-n-events-menu.png") });
  await copyRow.click();
  await page.waitForTimeout(500);
  Object.assign(
    res,
    await page.evaluate(async () => {
      const items = await navigator.clipboard.read();
      const flavours = {};
      for (const i of items)
        for (const t of i.types) {
          const text = await (await i.getType(t)).text();
          flavours[t] = {
            length: text.length,
            head: text.slice(0, 90),
            isICS: text.startsWith("BEGIN:VCALENDAR"),
            vevents: (text.match(/BEGIN:VEVENT/g) ?? []).length,
          };
        }
      return {
        supports: {
          "text/calendar": ClipboardItem.supports?.("text/calendar") ?? null,
          "web text/calendar": ClipboardItem.supports?.("web text/calendar") ?? null,
        },
        flavours,
      };
    }),
  );

  // paste must come from the system clipboard's calendar flavour, not kloq's own buffer:
  // replace the clipboard with a calendar that only exists there
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//probe//EN", "BEGIN:VEVENT", "UID:probe-1",
      `DTSTART:${day}T100000Z`, `DTEND:${day}T110000Z`, "SUMMARY:Clipboard probe", "END:VEVENT", "END:VCALENDAR", "",
    ].join("\r\n");
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": new Blob(["not a calendar"], { type: "text/plain" }),
        "web text/calendar": new Blob([ics], { type: "web text/calendar" }),
      }),
    ]);
  });
  await lunch(page).hover();
  await page.keyboard.press(`${MOD}+v`);
  await page.waitForTimeout(800);
  res.pastedFromCalendarFlavour = await page.locator("[data-cal-event]").filter({ hasText: "Clipboard probe" }).count();
  await page.screenshot({ path: path.join(OUT, "followup-paste-from-calendar-flavour.png") });
  await ctx.close();
  return res;
});

await browser.close();
fs.writeFileSync(path.join(OUT, "_followup.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
