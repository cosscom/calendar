// Round-2 independent re-audit probes for kloq-overlays.
//   PROBE="store|undo" node screenshots/audit/_scripts/verify-kloq-overlays.mjs
// Writes verify-probe.json + verify-*.png into screenshots/audit/round-2/kloq-overlays/.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, "screenshots/audit/round-2/kloq-overlays");
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const PROBE = process.env.PROBE ? new RegExp(process.env.PROBE) : null;
const outPath = path.join(OUT, process.env.OUTFILE ?? "verify-probe.json");
const out = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};
const browser = await chromium.launch();

const EVENTS_KEY = "kloq:events:v2";

async function open({ scheme = "light", w = 1440, h = 900, theme = null, ctxOpts = {}, query = "", keep = false, reduced = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    colorScheme: scheme,
    reducedMotion: reduced ? "reduce" : "no-preference",
    ...ctxOpts,
  });
  await ctx.addInitScript(
    ([scheme, theme, keep]) => {
      try {
        if (!keep || !sessionStorage.getItem("__seeded")) {
          localStorage.clear();
          localStorage.setItem("kloq-demo-onboarded", "1");
          localStorage.setItem("kloq-scheme", scheme);
          if (theme) localStorage.setItem("kloq-theme", theme);
          sessionStorage.setItem("__seeded", "1");
        }
      } catch {}
      document.addEventListener("DOMContentLoaded", () => {
        const s = document.createElement("style");
        s.textContent = "nextjs-portal{display:none!important}";
        document.head.appendChild(s);
      });
      window.__writes = [];
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        window.__writes.push([k, String(v).length, performance.now()]);
        return orig.call(this, k, v);
      };
    },
    [scheme, theme, keep],
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  await load(page, query);
  return { ctx, page, errors };
}

async function load(page, query = "") {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(`${BASE}/demo${query}`, { timeout: 90_000, waitUntil: "domcontentloaded" });
      await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      return;
    } catch (e) {
      if (attempt === 2) throw e;
      await page.waitForTimeout(5000);
    }
  }
}

const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `verify-${name}.png`), ...opts });
const panelOf = (page) => page.locator("[data-event-panel]");
const cmdOf = (page) => page.getByRole("dialog", { name: /command menu/i });
const block = (page, id) => page.locator(`[data-cal-event^="${id}"]`).first();
const stored = (page) =>
  page.evaluate((k) => {
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw).events : null;
  }, EVENTS_KEY);
const storedTitle = async (page, id) => (await stored(page))?.find((e) => e.id === id)?.title ?? null;
const eventWrites = (page) => page.evaluate(() => window.__writes.filter(([k]) => k.includes("events")));
const activeDesc = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a) return null;
    return `${a.tagName.toLowerCase()}${a.getAttribute("data-cal-event") ? "[event]" : ""}${a.getAttribute("data-slot") ? `{${a.getAttribute("data-slot")}}` : ""}[${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 40)}]${a.closest("[data-event-panel]") ? " inPanel" : ""}`;
  });

const save = () => fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
const safe = async (name, fn) => {
  if (PROBE && !PROBE.test(name)) return;
  const t0 = Date.now();
  try {
    out[name] = await fn();
  } catch (e) {
    out[name] = { error: String(e?.message ?? e).split("\n").slice(0, 3).join(" | ") };
  }
  save();
  console.log(`[${name}] ${Date.now() - t0}ms`, JSON.stringify(out[name]).slice(0, 2500));
};

const openPanel = async (page, id) => {
  await block(page, id).click({ position: { x: 10, y: 6 } });
  await panelOf(page).waitFor({ state: "visible", timeout: 6000 });
  await page.waitForTimeout(400);
};

// ---------------------------------------------------------------- store / undo (OVL-50)
await safe("store-typing", async () => {
  const { ctx, page } = await open();
  await openPanel(page, "seed-lunch");
  const title = panelOf(page).getByLabel("Event title");
  await title.click();
  await page.keyboard.press("End");
  await page.evaluate(() => (window.__writes = []));
  await page.keyboard.type(" and the team!!", { delay: 30 });
  const immediately = (await eventWrites(page)).length;
  const storedBeforeFlush = await storedTitle(page, "seed-lunch");
  await page.waitForTimeout(600);
  const writes = await eventWrites(page);
  const storedAfter = await storedTitle(page, "seed-lunch");
  // ⌘Z while the caret is still in the title input
  await page.keyboard.press(`${MOD}+z`);
  await page.waitForTimeout(400);
  const afterUndoInInput = await title.inputValue();
  const storeAfterUndoInInput = await page.evaluate(() => null);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const labelAfterEsc = await block(page, "seed-lunch").getAttribute("aria-label");
  await page.keyboard.press(`${MOD}+z`);
  await page.waitForTimeout(500);
  const labelAfterUndoOnGrid = await block(page, "seed-lunch").getAttribute("aria-label");
  await ctx.close();
  return { immediately, storedBeforeFlush, writesAfter600ms: writes.length, storedAfter, afterUndoInInput, storeAfterUndoInInput, labelAfterEsc, labelAfterUndoOnGrid };
});

await safe("store-flush-reload", async () => {
  const res = {};
  for (const gap of [0, 120, 250]) {
    const { ctx, page } = await open({ keep: true });
    await openPanel(page, "seed-lunch");
    const title = panelOf(page).getByLabel("Event title");
    await title.click();
    await page.keyboard.press("End");
    await page.keyboard.type("X", { delay: 0 });
    if (gap) await page.waitForTimeout(gap);
    const before = await storedTitle(page, "seed-lunch");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 60_000 });
    await page.waitForTimeout(600);
    res[`reload+${gap}ms`] = { storedBeforeReload: before, storedAfterReload: await storedTitle(page, "seed-lunch"), label: await block(page, "seed-lunch").getAttribute("aria-label") };
    await ctx.close();
  }
  return res;
});

await safe("store-flush-clientnav", async () => {
  const { ctx, page } = await open({ keep: true });
  await openPanel(page, "seed-lunch");
  const title = panelOf(page).getByLabel("Event title");
  await title.click();
  await page.keyboard.press("End");
  await page.keyboard.type("Q", { delay: 0 });
  const t0 = Date.now();
  // client-side navigation through the toolbar's <Link>
  await page.evaluate(() => document.querySelector('a[href="/docs/installation"]').click());
  await page.waitForURL(/docs\/installation/, { timeout: 60_000 });
  const navMs = Date.now() - t0;
  const storedOnDocs = await storedTitle(page, "seed-lunch");
  const writes = await eventWrites(page);
  await page.goBack();
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForTimeout(600);
  const label = await block(page, "seed-lunch").getAttribute("aria-label");
  await ctx.close();
  return { navMs, storedOnDocs, writesSurvivedNav: writes.length, labelAfterBack: label };
});

await safe("store-flush-hide", async () => {
  const { ctx, page } = await open({ keep: true });
  await openPanel(page, "seed-lunch");
  const title = panelOf(page).getByLabel("Event title");
  await title.click();
  await page.keyboard.press("End");
  await page.keyboard.type("H", { delay: 0 });
  const r = await page.evaluate((k) => {
    const before = JSON.parse(localStorage.getItem(k) ?? "null")?.events?.find((e) => e.id === "seed-lunch")?.title ?? null;
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    const after = JSON.parse(localStorage.getItem(k) ?? "null")?.events?.find((e) => e.id === "seed-lunch")?.title ?? null;
    return { before, after };
  }, EVENTS_KEY);
  await ctx.close();
  return r;
});

await safe("undo-mixed", async () => {
  const { ctx, page } = await open();
  const lab = () => block(page, "seed-lunch").getAttribute("aria-label");
  const steps = [];
  await openPanel(page, "seed-lunch");
  const title = panelOf(page).getByLabel("Event title");
  await title.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" AAA", { delay: 25 });
  steps.push(["title+AAA", await lab()]);
  // time edit through the inline editor (a store update of start/end)
  await panelOf(page).getByRole("button", { name: /change time/i }).click();
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.type("2pm-3pm");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  steps.push(["time 2-3", await lab()]);
  await title.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" BBB", { delay: 25 });
  steps.push(["title+BBB", await lab()]);
  // location in the same event, straight after (different field, within 1s)
  const loc = panelOf(page).getByLabel("Location");
  await loc.click();
  await page.keyboard.press("End");
  await page.keyboard.type("!!", { delay: 25 });
  steps.push(["location+!!", await page.evaluate(() => null)]);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const undos = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(450);
    undos.push(await lab());
  }
  const redos = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press(`${MOD}+Shift+z`);
    await page.waitForTimeout(450);
    redos.push(await lab());
  }
  await page.waitForTimeout(500);
  const final = (await stored(page))?.find((e) => e.id === "seed-lunch");
  await ctx.close();
  return { steps, undos, redos, finalStored: final && { title: final.title, location: final.location, start: final.start } };
});

await safe("undo-two-events", async () => {
  const { ctx, page } = await open();
  const labs = async () => [await block(page, "seed-lunch").getAttribute("aria-label"), await block(page, "seed-deep").getAttribute("aria-label")];
  // alternate quickly between two events' titles (each switch well under 1s)
  for (const [id, text] of [["seed-lunch", "1"], ["seed-deep", "2"], ["seed-lunch", "3"], ["seed-deep", "4"]]) {
    await block(page, id).click({ position: { x: 10, y: 6 } });
    await panelOf(page).waitFor();
    const title = panelOf(page).getByLabel("Event title");
    await title.click();
    await page.keyboard.press("End");
    await page.keyboard.type(text, { delay: 0 });
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const before = await labs();
  const undos = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(400);
    undos.push(await labs());
  }
  await ctx.close();
  return { before, undos };
});

await safe("undo-pause", async () => {
  // two bursts in the same field separated by > 1s are two steps; a continuous run is one
  const { ctx, page } = await open();
  await openPanel(page, "seed-lunch");
  const title = panelOf(page).getByLabel("Event title");
  await title.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" one", { delay: 25 });
  await page.waitForTimeout(1300);
  await page.keyboard.type(" two", { delay: 25 });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const lab = () => block(page, "seed-lunch").getAttribute("aria-label");
  const undos = [];
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(400);
    undos.push(await lab());
  }
  await ctx.close();
  return { undos };
});


// ---------------------------------------------------------------- helpers for ⌘K
const openCmd = async (page) => {
  await page.keyboard.press(`${MOD}+k`);
  await cmdOf(page).waitFor({ state: "visible", timeout: 5000 });
  await page.waitForTimeout(250);
};
const cmdItems = (page) =>
  cmdOf(page).locator("[data-slot=command-item]").evaluateAll((els) => els.map((e) => e.textContent.trim().replace(/\s+/g, " ")));

// ---------------------------------------------------------------- correctness (OVL-25)
await safe("correct-readonly-move", async () => {
  const { ctx, page } = await open();
  const ooo = block(page, "seed-ooo");
  const before = await ooo.getAttribute("aria-label");
  await ooo.click();
  await panelOf(page).waitFor();
  const panelHasTitleInput = await panelOf(page).getByLabel("Event title").count();
  await openCmd(page);
  const all = await cmdItems(page);
  await page.keyboard.type("move");
  await page.waitForTimeout(300);
  const filtered = await cmdItems(page);
  await shot(page, "01-cmd-readonly-move-query--light-1440");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  const modeAfterEnter = await page.evaluate(() => document.querySelector('[aria-label^="Move "]')?.getAttribute("aria-label") ?? null);
  await ctx.close();
  return { before, panelHasTitleInput, moveInFullList: all.filter((t) => /^Move/.test(t)), filteredForMove: filtered, moveFieldAfterEnter: modeAfterEnter };
});

await safe("correct-allday-move", async () => {
  const { ctx, page } = await open();
  // an editable all-day event, made through quick add
  await block(page, "seed-lunch").click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  await openCmd(page);
  await page.keyboard.type("Offsite friday");
  await page.waitForTimeout(250);
  await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Quick add/ }).first().click();
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await panelOf(page).waitFor({ timeout: 6000 });
  await page.waitForTimeout(500);
  const created = (await stored(page))?.find((e) => e.title === "Offsite");
  await openCmd(page);
  await page.keyboard.type("move");
  await page.waitForTimeout(250);
  const offered = (await cmdItems(page)).filter((t) => /^Move/.test(t));
  await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Move/ }).first().click();
  await page.waitForTimeout(300);
  const field = page.locator('[aria-label^="Move "]');
  const read = async () => (await cmdOf(page).locator(".border-t").first().innerText()).replace(/\s+/g, " ");
  const previews = {};
  for (const phrase of ["next tuesday", "3pm", "tomorrow 3pm", "+2h", "a day later"]) {
    await field.fill(phrase);
    await page.waitForTimeout(250);
    previews[phrase] = await read();
    if (phrase === "next tuesday") await shot(page, "02-cmd-move-allday-next-tuesday--light-1440");
    if (phrase === "3pm") await shot(page, "02-cmd-move-allday-3pm--light-1440");
  }
  await field.fill("3pm");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  const after3pm = (await stored(page))?.find((e) => e.title === "Offsite");
  await ctx.close();
  return { created, offered, previews, after3pm };
});

await safe("correct-bulk-copy", async () => {
  const { ctx, page } = await open({ ctxOpts: { permissions: ["clipboard-read", "clipboard-write"] } });
  await block(page, "seed-deep").click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  await page.keyboard.press(`${MOD}+a`);
  await page.waitForTimeout(300);
  const selectedCount = await page.locator("[data-cal-event][data-selected], [data-cal-event][aria-selected=true]").count();
  await block(page, "seed-deep").click({ button: "right", position: { x: 10, y: 6 } });
  const menu = page.locator("[data-slot=context-menu-popup]");
  await menu.waitFor();
  await page.waitForTimeout(300);
  const items = await menu.locator("[role^=menuitem]").evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") ?? e.textContent).trim().replace(/\s+/g, " ")));
  const label = await menu.locator("[data-slot=context-menu-label], [data-slot=context-menu-group-label]").allInnerTexts();
  await shot(page, "03-ctx-bulk--light-1440");
  await menu.locator("[role=menuitem]").filter({ hasText: /^Copy \d+ events/ }).click();
  await page.waitForTimeout(500);
  const clip = await page.evaluate(async () => {
    const out = { text: null, types: [] };
    try { out.text = await navigator.clipboard.readText(); } catch (e) { out.err = String(e); }
    try { for (const it of await navigator.clipboard.read()) out.types.push(...it.types); } catch {}
    return out;
  });
  const vevents = (clip.text?.match(/BEGIN:VEVENT/g) ?? []).length;
  const summaries = [...(clip.text ?? "").matchAll(/SUMMARY:(.*)/g)].map((m) => m[1].trim());
  await ctx.close();
  return { selectedCount, label, items, clipboardTypes: clip.types, isICS: /BEGIN:VCALENDAR/.test(clip.text ?? ""), vevents, summaries, head: (clip.text ?? "").slice(0, 80) };
});

// ---------------------------------------------------------------- quick add: highlight vs created event
const PHRASES = [
  "Design sync tomorrow 3-4pm for 90 minutes",
  "lunch with sam@acme.com tomorrow 1pm at Padella",
  "review 1-2pm for 30min",
  "standup in the Blue Room friday 9am",
  "training in Python tomorrow 10am",
  "sync in 10 minutes",
  "lunch in London friday noon",
  "offsite in Berlin office next monday",
  "dinner at 7",
  "call mom 2pm-1pm",
  "flight 11pm-5am friday",
  "Q3 planning 12 aug 2-4",
  "coffee @Padella 3pm for 45 minutes",
  "all day conference 10/15",
  "meeting in room 4b at 3pm",
  "1:1 with ryan@example.com thursday 9:30",
  "gym tonight",
  "review 5m docs tomorrow",
  "pick up kids at 3 at school",
  "team lunch 12:30 for 1.5 hours at the office",
  "Demo for 20 people friday 2pm",
  "May review may 5 at 10am",
  "Budget 2025 review tomorrow at 9",
  "call at 9 tomorrow for an hour",
  "watch 2h movie saturday 8pm",
  "board meeting tomorrow 3pm-4pm 1 hour",
  "lunch in an hour",
  "kickoff next week",
  "retro friday afternoon",
  "sprint 2 to 4 planning tomorrow",
  "interview at Sat Bains saturday 7pm",
  "deploy from 10 to 11:30 tomorrow in the main conference room",
];
await safe("quickadd-phrases", async () => {
  const { ctx, page, errors } = await open();
  await block(page, "seed-lunch").click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  const rows = [];
  for (const phrase of PHRASES) {
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
    await page.waitForTimeout(150);
    await openCmd(page);
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Quick add…/ }).first().click();
    const input = page.getByLabel("Quick add an event");
    await input.waitFor();
    await input.fill(phrase);
    await page.waitForTimeout(200);
    const ui = await page.evaluate(() => {
      const input = document.querySelector('[aria-label="Quick add an event"]');
      const mirror = input.previousElementSibling;
      const kindOf = (c) => /decoration-info/.test(c) ? "date" : /decoration-brand/.test(c) ? "time" : /decoration-success/.test(c) ? "duration" : /decoration-warning/.test(c) ? "location" : /decoration-primary/.test(c) ? "attendee" : null;
      const tokens = [...mirror.querySelectorAll("span")].map((s) => [kindOf(s.className), s.textContent]).filter(([k]) => k);
      const mirrorText = mirror.textContent;
      const prev = document.getElementById(input.getAttribute("aria-describedby"));
      return { tokens, mirrorMatches: mirrorText === input.value, preview: prev.innerText.replace(/\s+/g, " ").trim() };
    });
    if (phrase === PHRASES[0]) await shot(page, "04-quickadd-range-plus-duration--light-1440");
    const idsBefore = new Set(((await stored(page)) ?? []).map((e) => e.id));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(650);
    const all = (await stored(page)) ?? [];
    const made = all.find((e) => !idsBefore.has(e.id) && !/^seed-/.test(e.id)) ?? null;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    await page.keyboard.press("Escape");
    rows.push({ phrase, tokens: ui.tokens.map(([k, t]) => `${k}:"${t}"`).join(" "), mirrorMatches: ui.mirrorMatches, preview: ui.preview, made: made && { title: made.title, start: made.start, end: made.end, allDay: made.allDay, location: made.location, attendees: made.attendees?.map((a) => a.email) } });
  }
  await ctx.close();
  return { now: new Date().toString(), rows, errors: errors.slice(0, 5) };
});


await safe("correct-clipboard-types", async () => {
  const { ctx, page } = await open({ ctxOpts: { permissions: ["clipboard-read", "clipboard-write"] } });
  await page.locator("[data-kloq-root] h1").first().click({ force: true });
  const r = await page.evaluate(async () => {
    const b = (t, d) => new Blob([d], { type: t });
    const out = {};
    const tryWrite = async (name, obj) => {
      try { await navigator.clipboard.write([new ClipboardItem(obj)]); out[name] = "ok"; } catch (e) { out[name] = String(e).slice(0, 120); }
    };
    await tryWrite("plain+text/calendar+web", { "text/plain": b("text/plain", "x"), "text/calendar": b("text/calendar", "y"), "web text/calendar": b("text/calendar", "y") });
    await tryWrite("plain+web only", { "text/plain": b("text/plain", "x"), "web text/calendar": b("text/calendar", "y") });
    out.supportsCalendar = typeof ClipboardItem.supports === "function" ? ClipboardItem.supports("text/calendar") : "n/a";
    out.supportsWeb = typeof ClipboardItem.supports === "function" ? ClipboardItem.supports("web text/calendar") : "n/a";
    return out;
  });
  await ctx.close();
  return r;
});

// ---------------------------------------------------------------- settings at 375 / 320 (OVL-31, OVL-34)
const openSettings = async (page) => {
  await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
  await openCmd(page);
  await page.keyboard.type("open settings");
  await page.waitForTimeout(300);
  await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Open settings/ }).first().click();
  const dlg = page.locator('[data-craft="settings-dialog"]');
  await dlg.waitFor({ state: "visible", timeout: 6000 });
  await page.waitForTimeout(500);
  return dlg;
};
const settingsMeasure = (dlg) =>
  dlg.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const pane = el.querySelector("[role=tabpanel]:not([hidden])");
    const pr = pane.getBoundingClientRect();
    const list = el.querySelector("[role=tablist]");
    const lr = list.getBoundingClientRect();
    const tabs = [...list.querySelectorAll("[role=tab]")].map((t) => {
      const tr = t.getBoundingClientRect();
      return { label: t.textContent.trim(), visiblePx: Math.max(0, Math.round(Math.min(tr.right, lr.right) - Math.max(tr.left, lr.left))), w: Math.round(tr.width), h: Math.round(tr.height) };
    });
    const bad = [];
    for (const c of pane.querySelectorAll("button, [role=radiogroup], [role=switch], [role=combobox], input, label, p")) {
      const cr = c.getBoundingClientRect();
      if (cr.width <= 1) continue;
      if (cr.right > pr.right + 1 || cr.left < pr.left - 1) bad.push(`${(c.getAttribute("aria-label") ?? c.textContent).trim().slice(0, 24)} runs ${Math.round(cr.right - pr.right)}px past`);
    }
    const rows = [...pane.querySelectorAll(".divide-y > div")].map((row) => {
      const [a, b] = row.children;
      if (!a || !b) return null;
      const ar = a.getBoundingClientRect(), br = b.getBoundingClientRect();
      const overlap = !(ar.right <= br.left || br.right <= ar.left || ar.bottom <= br.top || br.bottom <= ar.top);
      return { label: a.textContent.trim().slice(0, 22), labelW: Math.round(ar.width), ctlW: Math.round(br.width), stacked: br.top >= ar.bottom - 1, overlap };
    }).filter(Boolean);
    return { dlg: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], vw: innerWidth, vh: innerHeight, docOverflow: document.documentElement.scrollWidth > innerWidth + 1, paneScrollsX: pane.scrollWidth > pane.clientWidth + 1, paneScrollsY: pane.scrollHeight > pane.clientHeight + 1, strip: { scrollW: list.scrollWidth, clientW: list.clientWidth }, tabs, bad, overlapping: rows.filter((x) => x.overlap), stackedRows: rows.filter((x) => x.stacked).map((x) => x.label) };
  });
for (const w of [375, 320, 768, 1440])
  for (const scheme of ["light", "dark"])
    await safe(`settings-${scheme}-${w}`, async () => {
      const { ctx, page, errors } = await open({ scheme, w, h: w <= 375 ? 760 : 900 });
      const dlg = await openSettings(page);
      const res = {};
      for (const [id, label] of [["general", "General"], ["accounts", "Calendar accounts"], ["conferencing", "Conferencing"], ["notifications", "Notifications"]]) {
        await dlg.getByRole("tab", { name: label }).evaluate((t) => t.scrollIntoView({ inline: "center", block: "nearest" }));
        await dlg.getByRole("tab", { name: label }).click();
        await page.waitForTimeout(400);
        res[id] = await settingsMeasure(dlg);
        await shot(page, `10-settings-${id}--${scheme}-${w}`);
      }
      // back to the first section without touching the strip: what a user sees on open
      await ctx.close();
      return { res, errors: errors.slice(0, 3) };
    });

// ---------------------------------------------------------------- panel placement / cover (OVL-30, OVL-33, OVL-41)
const REVEAL = ["Add recurrence", "Add reminder", "Add location", "Add video call", "Add guests"];
const panelState = (page) =>
  page.evaluate(() => {
    const wrap = document.querySelector("[data-event-panel]");
    const card = wrap.querySelector("[data-slot=card]");
    const r = card.getBoundingClientRect();
    const sel = document.querySelector("[data-cal-event][data-selected], [data-cal-event][aria-selected=true], [data-cal-event][data-draft]") ;
    const covered = [];
    for (const c of wrap.querySelectorAll("button, input, textarea, a[href], [role=radio]")) {
      const cr = c.getBoundingClientRect();
      if (cr.width <= 1 || cr.height <= 1) continue;
      if (getComputedStyle(c).display === "none" || getComputedStyle(c).visibility === "hidden") continue;
      const x = cr.left + cr.width / 2, y = cr.top + cr.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { covered.push(`${(c.getAttribute("aria-label") ?? c.textContent).trim().slice(0, 28)} OFFSCREEN (${Math.round(x)},${Math.round(y)})`); continue; }
      const top = document.elementFromPoint(x, y);
      if (top && !c.contains(top) && !top.contains(c) && !wrap.contains(top))
        covered.push(`${(c.getAttribute("aria-label") ?? c.textContent).trim().slice(0, 28)} <- ${top.tagName.toLowerCase()}.${String(top.className).split(" ").slice(0, 3).join(".")} "${(top.textContent ?? "").trim().slice(0, 20)}"`);
    }
    const hint = [...document.querySelectorAll("button")].find((b) => /design mode/i.test(b.textContent) && getComputedStyle(b).position === "fixed");
    const hr = hint && getComputedStyle(hint).display !== "none" ? hint.getBoundingClientRect() : null;
    const hintOverlap = hr ? Math.max(0, Math.min(hr.right, r.right) - Math.max(hr.left, r.left)) * (hr.bottom > r.top && hr.top < r.bottom ? 1 : 0) : 0;
    const dismiss = wrap.querySelector("[data-panel-dismiss]");
    const esc = [...wrap.querySelectorAll("kbd")].find((k) => k.textContent === "esc");
    return {
      vw: innerWidth, vh: innerHeight, sheet: wrap.dataset.sheet !== undefined, side: wrap.dataset.side ?? null,
      card: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      clipped: r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5,
      cardScrolls: card.scrollHeight > card.clientHeight + 1,
      covered, hintOverlapPx: Math.round(hintOverlap), hintZ: hint ? getComputedStyle(hint).zIndex : null,
      dismissVisible: dismiss ? getComputedStyle(dismiss).display !== "none" : false, dismissText: dismiss?.textContent ?? null,
      escHintVisible: esc ? esc.getBoundingClientRect().width > 0 : false,
    };
  });
const anchorCover = (page, id) =>
  page.evaluate((id) => {
    const card = document.querySelector("[data-event-panel] [data-slot=card]").getBoundingClientRect();
    const blocks = [...document.querySelectorAll(`[data-cal-event^="${id}"]`)];
    return blocks.map((b) => {
      const a = b.getBoundingClientRect();
      const ix = Math.max(0, Math.min(a.right, card.right) - Math.max(a.left, card.left));
      const iy = Math.max(0, Math.min(a.bottom, card.bottom) - Math.max(a.top, card.top));
      return { block: [Math.round(a.left), Math.round(a.top), Math.round(a.width), Math.round(a.height)], coveredPct: a.width * a.height ? Math.round((100 * ix * iy) / (a.width * a.height)) : 0, onScreen: a.bottom > 0 && a.top < innerHeight };
    });
  }, id);

for (const [w, h] of [[320, 640], [375, 812], [640, 900], [700, 900], [768, 1024], [900, 800], [1023, 768], [1024, 768], [1280, 800]])
  await safe(`panel-place-${w}`, async () => {
    const { ctx, page, errors } = await open({ w, h });
    const res = {};
    // existing event: whichever seed is on screen
    const id = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-cal-event^="seed-"]')].find((e) => { const r = e.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 40 && !/ooo/.test(e.getAttribute("data-cal-event")); });
      return el?.getAttribute("data-cal-event") ?? null;
    });
    if (!id) return { error: "no seed on screen" };
    await page.locator(`[data-cal-event="${id}"]`).first().click({ position: { x: 10, y: 6 } });
    await panelOf(page).waitFor({ timeout: 6000 });
    await page.waitForTimeout(700);
    for (const label of REVEAL) {
      const b = panelOf(page).getByRole("button", { name: label });
      if (await b.count()) { await b.click(); await page.waitForTimeout(200); }
    }
    await page.waitForTimeout(400);
    res.existing = { id, ...(await panelState(page)), anchor: await anchorCover(page, id) };
    await shot(page, `20-panel-existing-all-rows--light-${w}`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    // new event through the keyboard shortcut
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
    await page.keyboard.press("c");
    const ok = await panelOf(page).waitFor({ timeout: 4000 }).then(() => true, () => false);
    if (ok) {
      await page.waitForTimeout(700);
      const newId = await page.evaluate(() => { const all = [...document.querySelectorAll("[data-cal-event]")].map((e) => e.getAttribute("data-cal-event")); return all.find((i) => !/^seed-|^mock|^hol/.test(i)) ?? null; });
      res.created = { newId, ...(await panelState(page)), anchor: newId ? await anchorCover(page, newId) : null, focus: await activeDesc(page) };
      await shot(page, `21-panel-new--light-${w}`);
      const before = (await page.locator("[data-cal-event]").count());
      const dismiss = panelOf(page).locator("[data-panel-dismiss]");
      if (await dismiss.isVisible()) {
        await dismiss.click();
        await page.waitForTimeout(500);
        res.discard = { clicked: true, panelGone: (await panelOf(page).count()) === 0, blocksBefore: before, blocksAfter: await page.locator("[data-cal-event]").count() };
      }
    } else res.created = { error: "c did not open a panel" };
    await ctx.close();
    return { ...res, errors: errors.slice(0, 3) };
  });

// ---------------------------------------------------------------- touch: ghost-click window, guest actions, discard
for (const [w, h] of [[375, 812], [768, 1024]])
  await safe(`touch-${w}`, async () => {
    const { ctx, page } = await open({ w, h, ctxOpts: { hasTouch: true, isMobile: true } });
    const res = { media: await page.evaluate(() => ({ coarse: matchMedia("(pointer: coarse)").matches, hoverNone: matchMedia("(hover: none)").matches })) };
    const id = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-cal-event^="seed-"]')].find((e) => { const r = e.getBoundingClientRect(); return r.top > 140 && r.bottom < innerHeight * 0.45; }) ?? document.querySelector('[data-cal-event^="seed-"]');
      return el.getAttribute("data-cal-event");
    });
    const ev = page.locator(`[data-cal-event="${id}"]`).first();
    // sample pointer-events + card opacity over time after the tap
    await page.evaluate(() => {
      window.__pe = [];
      const t0 = performance.now();
      const tick = () => {
        const wrap = document.querySelector("[data-event-panel]");
        if (wrap) {
          const card = wrap.querySelector("[data-slot=card]");
          window.__pe.push([Math.round(performance.now() - (window.__tap ?? t0)), wrap.style.pointerEvents || "auto", Number(getComputedStyle(card).opacity).toFixed(2)]);
        }
        if (performance.now() - t0 < 6000) requestAnimationFrame(tick);
      };
      document.addEventListener("pointerup", () => (window.__tap ??= performance.now()), { capture: true, once: true });
      requestAnimationFrame(tick);
    });
    await ev.tap({ position: { x: 20, y: 8 } });
    await panelOf(page).waitFor({ timeout: 6000 });
    await page.waitForTimeout(900);
    const pe = await page.evaluate(() => window.__pe);
    const firstSeen = pe[0]?.[0];
    const fullyVisible = pe.find((x) => x[2] === "1.00")?.[0];
    const interactive = pe.find((x) => x[1] === "auto")?.[0];
    res.ghost = { id, panelFirstSeenMs: firstSeen, cardOpaqueMs: fullyVisible, pointerEventsBackMs: interactive, deadWindowAfterVisibleMs: interactive - fullyVisible };
    res.state = { ...(await panelState(page)), anchor: await anchorCover(page, id) };
    await shot(page, `22-touch-panel--light-${w}`);
    for (const label of REVEAL) {
      const b = panelOf(page).getByRole("button", { name: label });
      if (await b.count()) { await b.tap(); await page.waitForTimeout(200); }
    }
    const guest = panelOf(page).getByLabel("Add guest by email");
    if (await guest.count()) {
      await guest.fill("mo@example.com");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      res.guestActions = await panelOf(page).locator("li").first().evaluate((li) => {
        const box = li.querySelector("span.flex.items-center:last-child") ?? li.lastElementChild;
        return { opacity: getComputedStyle(box).opacity, buttons: [...box.querySelectorAll("button")].map((b) => { const r = b.getBoundingClientRect(); const a = getComputedStyle(b, "::after"); return `${b.getAttribute("aria-label").slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)} after:${a.content !== "none" ? a.minHeight + "/" + a.minWidth : "-"}`; }) };
      });
    }
    res.afterReveal = await panelState(page);
    await shot(page, `22-touch-panel-all-rows--light-${w}`);
    // a deliberate tap inside the 350ms window: tap the event, then tap Close as soon as it can be seen
    await panelOf(page).locator("[data-panel-dismiss]").tap();
    await page.waitForTimeout(400);
    res.closedByDismiss = (await panelOf(page).count()) === 0;
    const drops = {};
    for (const delay of [160, 250, 400]) {
      await ev.tap({ position: { x: 20, y: 8 } });
      await page.waitForTimeout(delay);
      const box = await panelOf(page).locator("[data-panel-dismiss]").boundingBox().catch(() => null);
      if (box) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(500);
      drops[`tapCloseAt+${delay}ms`] = (await panelOf(page).count()) === 0 ? "closed" : "dropped";
      if (await panelOf(page).count()) { await panelOf(page).locator("[data-panel-dismiss]").tap(); await page.waitForTimeout(400); }
    }
    res.drops = drops;
    await ctx.close();
    return res;
  });

// ---------------------------------------------------------------- in-page helpers (contrast, targets, rings)
const HELPERS = () => {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const rgba = (c) => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = "#000";
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    const a = d[3] / 255;
    return a ? [d[0], d[1], d[2], a] : [0, 0, 0, 0];
  };
  const over = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => {
    const chain = [];
    for (let n = el; n; n = n.parentElement) chain.push(n);
    let bg = [255, 255, 255, 1];
    for (const n of chain.reverse()) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) bg = over(c, bg);
    }
    return bg;
  };
  const contrastOf = (el, color) => {
    const bg = bgOf(el);
    let fg = rgba(color ?? getComputedStyle(el).color);
    let op = 1;
    for (let n = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
    fg = over([fg[0], fg[1], fg[2], fg[3] * op], bg);
    const a = lum(fg), b = lum(bg);
    return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
  };
  window.__k = {
    contrastOf,
    lowContrast(rootSel, min = 4.5) {
      const out = [];
      for (const root of document.querySelectorAll(rootSel)) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const seen = new Set();
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          if (!t.nodeValue.trim()) continue;
          const el = t.parentElement;
          if (seen.has(el)) continue;
          seen.add(el);
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (r.width < 2 || r.height < 2 || cs.visibility === "hidden" || cs.color === "rgba(0, 0, 0, 0)") continue;
          if (el.closest(".sr-only,[data-cal-event]")) continue;
          const disabled = !!el.closest("[disabled],[data-disabled],[aria-disabled=true]");
          const ratio = contrastOf(el);
          if (ratio < min) out.push(`${ratio} ${cs.fontSize}${disabled ? " (disabled)" : ""} "${t.nodeValue.trim().slice(0, 26)}"`);
        }
        for (const inp of root.querySelectorAll("input[placeholder], textarea[placeholder]")) {
          if (inp.value || inp.getBoundingClientRect().width < 2) continue;
          const ratio = contrastOf(inp, getComputedStyle(inp, "::placeholder").color);
          if (ratio < min) out.push(`${ratio} placeholder "${inp.placeholder.slice(0, 22)}"`);
        }
      }
      return [...new Set(out)];
    },
    smallTargets(rootSel) {
      const out = [];
      const sel = "button, a[href], input:not([type=hidden]), textarea, [role=radio], [role=tab], [role=checkbox], [role=switch], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=combobox], [tabindex='0']";
      for (const root of document.querySelectorAll(rootSel))
        for (const el of root.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          if (r.width <= 1 || r.height <= 1) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden" || cs.pointerEvents === "none") continue;
          if (r.width >= 24 && r.height >= 24) continue;
          const cx0 = r.left + r.width / 2, cy0 = r.top + r.height / 2;
          const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (el.contains(t) || t.contains(el) || t.closest("label")?.contains(el)); };
          const hOk = r.height >= 24 || (hit(cx0, cy0 - 11.5) && hit(cx0, cy0 + 11.5));
          const wOk = r.width >= 24 || (hit(cx0 - 11.5, cy0) && hit(cx0 + 11.5, cy0));
          if (hOk && wOk) continue;
          out.push(`${(el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("placeholder") ?? "").trim().slice(0, 26) || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)} [${el.getAttribute("data-slot") ?? el.getAttribute("role") ?? el.tagName.toLowerCase()}]`);
        }
      return [...new Set(out)];
    },
    ring() {
      const a = document.activeElement;
      if (!a || a === document.body) return { el: "body", ring: false };
      const has = (n) => { if (!n) return false; const cs = getComputedStyle(n); return (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== "none" && /\d+px \d+px \d+px [1-9]/.test(cs.boxShadow)) || /0px 0px 0px [1-9]/.test(cs.boxShadow); };
      const wrap = a.closest("[data-slot=input-group],[data-slot=input-control],[data-slot=number-field-group]");
      const cs = getComputedStyle(a);
      return {
        el: `${a.tagName.toLowerCase()}{${a.getAttribute("data-slot") ?? a.getAttribute("role") ?? ""}}[${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 30)}]`,
        inPanel: !!a.closest("[data-event-panel]"),
        focusVisible: a.matches(":focus-visible"),
        ring: has(a) || has(wrap),
        style: `${cs.outlineStyle} ${cs.outlineWidth} | ${cs.boxShadow.slice(0, 60)}${wrap ? " | wrap " + getComputedStyle(wrap).boxShadow.slice(0, 50) + " " + getComputedStyle(wrap).borderColor : ""}`,
      };
    },
  };
};
const withHelpers = async (page) => page.evaluate(HELPERS);
const OVERLAY_SEL = "[data-event-panel] [data-slot=card], [data-slot=popover-popup], [data-slot=menu-popup], [data-slot=dialog-popup], [data-slot=command-dialog-popup], [data-slot=context-menu-popup], [data-slot=select-popup], [data-slot=tooltip-popup]";
const scan = async (page) => {
  await withHelpers(page);
  return page.evaluate((sel) => ({ low: window.__k.lowContrast(sel), small: window.__k.smallTargets(sel) }), OVERLAY_SEL);
};
const revealAll = async (page) => {
  for (const label of REVEAL) {
    const b = panelOf(page).getByRole("button", { name: label });
    if (await b.count()) { await b.click(); await page.waitForTimeout(180); }
  }
};

// ---------------------------------------------------------------- focus rings + tab order (real Tab presses)
await safe("focus-tab-panel", async () => {
  const { ctx, page } = await open();
  await withHelpers(page);
  await openPanel(page, "seed-design");
  const start = await page.evaluate(() => window.__k.ring());
  const stops = [];
  let noRing = [];
  for (let i = 1; i <= 34; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(90);
    const r = await page.evaluate(() => window.__k.ring());
    stops.push(`${i}:${r.inPanel ? "P" : "-"}${r.ring ? "" : " NO-RING"} ${r.el}`);
    if (!r.ring) noRing.push(`${r.el} :: ${r.style}`);
    if ([3, 5, 6, 12].includes(i)) await shot(page, `30-focus-panel-stop${String(i).padStart(2, "0")}--light-1440`, { clip: await panelOf(page).locator("[data-slot=card]").boundingBox().then((b) => ({ x: Math.max(0, b.x - 20), y: Math.max(0, b.y - 20), width: b.width + 40, height: Math.min(900 - Math.max(0, b.y - 20), b.height + 40) })) });
    if (stops.length > 3 && !r.inPanel && stops.slice(-2).every((x) => x.includes(":-"))) break;
  }
  await ctx.close();
  return { start: start.el, stops, noRing };
});

await safe("focus-return", async () => {
  const { ctx, page } = await open();
  const res = {};
  const lunch = block(page, "seed-design");
  const focusBlock = async () => { await lunch.click({ position: { x: 10, y: 6 } }); await page.keyboard.press("Escape"); await page.waitForTimeout(250); };
  await focusBlock();
  res.afterPanelEscape = await activeDesc(page);
  await openCmd(page); await page.keyboard.press("Escape"); await page.waitForTimeout(450);
  res.afterCmdEscape = await activeDesc(page);
  await page.keyboard.press("?");
  const sc = page.getByRole("dialog", { name: /keyboard shortcuts/i });
  if (await sc.waitFor({ timeout: 2500 }).then(() => true, () => false)) { res.shortcutsInitial = await activeDesc(page); await page.keyboard.press("Escape"); await page.waitForTimeout(450); res.afterShortcutsEscape = await activeDesc(page); } else res.shortcuts = "did not open on ?";
  await openCmd(page); await page.keyboard.type("open settings"); await page.waitForTimeout(300);
  await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Open settings/ }).first().click();
  const st = page.locator('[data-craft="settings-dialog"]');
  if (await st.waitFor({ timeout: 4000 }).then(() => true, () => false)) { await page.waitForTimeout(300); res.settingsInitial = await activeDesc(page); await page.keyboard.press("Escape"); await page.waitForTimeout(450); res.afterSettingsEscape = await activeDesc(page); }
  // context menu from the keyboard
  await lunch.focus();
  await lunch.click({ button: "right", position: { x: 10, y: 6 } });
  await page.locator("[data-slot=context-menu-popup]").waitFor(); await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  res.afterContextMenuEscape = await activeDesc(page);
  // panel popups
  await lunch.click({ position: { x: 10, y: 6 } });
  await panelOf(page).waitFor(); await page.waitForTimeout(400);
  await revealAll(page);
  for (const [name, re] of [["calendar", /^Calendar —/], ["recurrence", /^Recurrence —/], ["reminders", /^Reminders —/]]) {
    const t = panelOf(page).getByRole("button", { name: re });
    await t.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(350);
    res[`${name}Open`] = await activeDesc(page);
    await page.keyboard.press("Escape"); await page.waitForTimeout(350);
    res[`${name}AfterEscape`] = await activeDesc(page);
    res[`${name}PanelStillOpen`] = (await panelOf(page).count()) === 1;
  }
  // custom recurrence page
  const rt = panelOf(page).getByRole("button", { name: /^Recurrence —/ });
  await rt.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
  await page.getByRole("menuitem", { name: /custom/i }).click(); await page.waitForTimeout(450);
  res.customOpen = await activeDesc(page);
  res.customRuleCommittedOnOpen = (await stored(page).then(async (ev) => { await page.waitForTimeout(400); return (await stored(page))?.find((e) => e.id === "seed-design")?.rrule ?? null; }));
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  res.customAfterEscape = await activeDesc(page);
  await page.waitForTimeout(400);
  res.ruleAfterEscapingCustom = (await stored(page))?.find((e) => e.id === "seed-design")?.rrule ?? null;
  // Done button
  await panelOf(page).getByRole("button", { name: /^Done/ }).click(); await page.waitForTimeout(400);
  res.afterDoneClick = await activeDesc(page);
  // scope dialog from a recurring delete
  await block(page, "seed-standup").click({ button: "right", position: { x: 10, y: 6 } });
  await page.getByRole("menu").getByRole("menuitem", { name: /delete/i }).click();
  await page.getByRole("radio", { name: /this event/i }).waitFor({ timeout: 5000 }); await page.waitForTimeout(300);
  res.scopeInitial = await activeDesc(page);
  await page.keyboard.press("Escape"); await page.waitForTimeout(450);
  res.afterScopeEscape = await activeDesc(page);
  await ctx.close();
  return res;
});

// ---------------------------------------------------------------- targets + contrast, default theme, every surface
for (const scheme of ["light", "dark"])
  await safe(`scan-default-${scheme}`, async () => {
    const { ctx, page } = await open({ scheme });
    const res = {};
    await openPanel(page, "seed-design");
    await revealAll(page);
    res.panel = await scan(page);
    await panelOf(page).getByRole("button", { name: /change time/i }).click(); await page.keyboard.press(`${MOD}+a`); await page.keyboard.type("zzz"); await page.keyboard.press("Enter"); await page.waitForTimeout(250);
    res.timeInvalid = await scan(page);
    await shot(page, `37-panel-time-invalid--${scheme}-1440`);
    // not Escape: in this app Escape in the time editor closes the whole panel (see esc-in-time-editor)
    await panelOf(page).getByLabel("Event title").click();
    const g = panelOf(page).getByLabel("Add guest by email"); await g.fill("nope"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
    res.guestInvalid = await scan(page);
    await g.fill("");
    await panelOf(page).getByRole("button", { name: /^Reminders —/ }).click(); await page.waitForTimeout(350);
    res.reminders = await scan(page); await page.keyboard.press("Escape");
    await panelOf(page).getByRole("button", { name: /^Calendar —/ }).click(); await page.waitForTimeout(350);
    res.calendarMenu = await scan(page); await page.keyboard.press("Escape");
    await panelOf(page).getByRole("button", { name: /^Recurrence —/ }).click(); await page.waitForTimeout(350);
    res.recurrenceMenu = await scan(page);
    await page.getByRole("menuitem", { name: /custom/i }).click(); await page.waitForTimeout(450);
    for (const f of ["month", "year"]) { const b = page.locator("[data-slot=popover-popup]").getByRole("radio", { name: new RegExp(`^${f}`) }); if (await b.count()) { await b.click(); await page.waitForTimeout(200); res[`custom-${f}`] = await scan(page); await shot(page, `31-rrule-custom-${f}--${scheme}-1440`); } }
    const onDate = page.locator("[data-slot=popover-popup]").getByRole("radio", { name: /on date/i }); await onDate.click(); await page.waitForTimeout(250);
    res.customOnDate = await scan(page);
    res.dateInput = await page.getByLabel("Repeat until").evaluate((el) => { const r = el.getBoundingClientRect(); const w = el.closest("[data-slot=input-control]")?.getBoundingClientRect(); return { h: Math.round(r.height), wrapH: w ? Math.round(w.height) : null, fs: getComputedStyle(el).fontSize, colorScheme: getComputedStyle(el).colorScheme, font: getComputedStyle(el).fontFamily.slice(0, 30) }; });
    await shot(page, `31-rrule-custom-on-date--${scheme}-1440`);
    await page.keyboard.press("Escape"); await page.waitForTimeout(200); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    // read-only panel
    await block(page, "seed-ooo").click(); await panelOf(page).waitFor(); await page.waitForTimeout(400);
    res.readOnlyPanel = await scan(page); await shot(page, `32-panel-readonly--${scheme}-1440`); await page.keyboard.press("Escape");
    // context menus
    await block(page, "seed-design").click({ button: "right", position: { x: 10, y: 6 } }); await page.locator("[data-slot=context-menu-popup]").waitFor(); await page.waitForTimeout(300);
    res.ctxEvent = await scan(page); await shot(page, `33-ctx-event--${scheme}-1440`); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
    await block(page, "seed-ooo").click({ button: "right" }); await page.locator("[data-slot=context-menu-popup]").waitFor(); await page.waitForTimeout(300);
    res.ctxReadOnly = { ...(await scan(page)), items: await page.locator("[data-slot=context-menu-popup] [role^=menuitem]").evaluateAll((els) => els.map((e) => `${(e.getAttribute("aria-label") ?? e.textContent).trim().slice(0, 18)}${e.hasAttribute("data-disabled") ? " (disabled)" : ""}`)) };
    await shot(page, `33-ctx-readonly--${scheme}-1440`); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
    // ⌘K surfaces
    await page.locator("[data-kloq-root] h1").first().click({ force: true });
    await openCmd(page); res.cmd = await scan(page);
    await page.keyboard.type("zzqq"); await page.waitForTimeout(250); res.cmdQuery = await scan(page);
    await page.keyboard.press(`${MOD}+a`); await page.keyboard.press("Backspace");
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Quick add…/ }).first().click(); await page.waitForTimeout(250);
    res.quickAddEmpty = await scan(page);
    await page.getByLabel("Quick add an event").fill("lunch with sam@acme.com tomorrow 1pm for 45 minutes at Padella"); await page.waitForTimeout(250);
    res.quickAddParsed = await scan(page); await shot(page, `34-cmd-quickadd-parsed--${scheme}-1440`);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    // shortcuts
    await page.locator("[data-kloq-root] h1").first().click({ force: true }); await page.keyboard.press("?");
    if (await page.getByRole("dialog", { name: /keyboard shortcuts/i }).waitFor({ timeout: 2500 }).then(() => true, () => false)) { await page.waitForTimeout(350); res.shortcuts = await scan(page); await shot(page, `35-shortcuts--${scheme}-1440`); await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
    // scope dialog
    await block(page, "seed-standup").click({ button: "right", position: { x: 10, y: 6 } });
    await page.getByRole("menu").getByRole("menuitem", { name: /delete/i }).click(); await page.getByRole("radio", { name: /this event/i }).waitFor({ timeout: 5000 }); await page.waitForTimeout(350);
    res.scope = await scan(page); await shot(page, `36-scope-delete--${scheme}-1440`); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    // settings
    const dlg = await openSettings(page);
    for (const label of ["General", "Calendar accounts", "Conferencing", "Notifications"]) { await dlg.getByRole("tab", { name: label }).click(); await page.waitForTimeout(300); res[`settings-${label}`] = await scan(page); }
    await ctx.close();
    for (const k of Object.keys(res)) if (!res[k].low?.length && !res[k].small?.length && !res[k].items) res[k] = "clean";
    return res;
  });

// ---------------------------------------------------------------- themes: panel, palette, context menu, settings
for (const theme of ["midnight", "paper", "terminal", "dracula", "solarized", "calcom"])
  for (const scheme of ["light", "dark"])
    await safe(`theme-${theme}-${scheme}`, async () => {
      const { ctx, page, errors } = await open({ scheme, theme });
      const res = { applied: await page.evaluate(() => `${document.documentElement.getAttribute("data-kloq-theme")} ${document.documentElement.classList.contains("dark") ? "dark" : "light"}`) };
      await openPanel(page, "seed-design"); await revealAll(page);
      res.panel = await scan(page); await shot(page, `40-theme-${theme}-panel--${scheme}-1440`);
      await panelOf(page).getByRole("button", { name: /^Reminders —/ }).click(); await page.waitForTimeout(300);
      res.reminders = await scan(page); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
      await block(page, "seed-design").click({ button: "right", position: { x: 10, y: 6 } }); await page.locator("[data-slot=context-menu-popup]").waitFor(); await page.waitForTimeout(300);
      res.ctx = await scan(page); await shot(page, `40-theme-${theme}-ctx--${scheme}-1440`); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
      await page.locator("[data-kloq-root] h1").first().click({ force: true });
      await openCmd(page); await page.keyboard.type("view"); await page.waitForTimeout(250);
      res.cmd = await scan(page); await shot(page, `40-theme-${theme}-cmd--${scheme}-1440`);
      await page.keyboard.press(`${MOD}+a`); await page.keyboard.press("Backspace");
      await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Quick add…/ }).first().click(); await page.waitForTimeout(250);
      await page.getByLabel("Quick add an event").fill("lunch with sam@acme.com tomorrow 1pm for 45 minutes at Padella"); await page.waitForTimeout(250);
      res.quickAdd = await scan(page); await shot(page, `40-theme-${theme}-quickadd--${scheme}-1440`);
      await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
      const dlg = await openSettings(page);
      res.settings = await scan(page); await shot(page, `40-theme-${theme}-settings--${scheme}-1440`);
      await ctx.close();
      for (const k of Object.keys(res)) if (typeof res[k] === "object" && !res[k].low?.length && !res[k].small?.length) res[k] = "clean";
      return { ...res, errors: errors.slice(0, 2) };
    });

// ---------------------------------------------------------------- consistency measurements
for (const w of [1440, 375])
  await safe(`consistency-panel-${w}`, async () => {
    const { ctx, page } = await open({ w, h: w === 375 ? 812 : 900 });
    const id = w === 375 ? "seed-standup" : "seed-design";
    await openPanel(page, id);
    await revealAll(page);
    await page.locator("[data-kloq-root] h1").first().hover({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
    const rows = await panelOf(page).evaluate((wrap) => {
      const textBox = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) if (t.nodeValue.trim()) { const r = document.createRange(); r.selectNodeContents(t); const b = r.getBoundingClientRect(); return { cy: Math.round((b.top + b.height / 2) * 10) / 10, fs: getComputedStyle(t.parentElement).fontSize }; } const inp = el.querySelector("input"); if (inp) { const b = inp.getBoundingClientRect(); return { cy: Math.round((b.top + b.height / 2) * 10) / 10, fs: getComputedStyle(inp).fontSize, input: true }; } return null; };
      const out = [];
      for (const row of wrap.querySelectorAll(".flex.items-start.gap-1")) {
        const [label, value] = row.children;
        if (!label || !value) continue;
        const lr = label.getBoundingClientRect(), vr = value.getBoundingClientRect();
        const l = textBox(label), v = textBox(value);
        const ctl = value.querySelector("button, input, [role=radiogroup]");
        out.push({ label: label.textContent.trim(), rowH: Math.round(row.getBoundingClientRect().height * 10) / 10, labelH: Math.round(lr.height), valueH: Math.round(vr.height * 10) / 10, labelFs: l?.fs, valueFs: v?.fs, dy: l && v ? Math.round((v.cy - l.cy) * 10) / 10 : null, valueTextX: ctl ? Math.round(ctl.getBoundingClientRect().left - vr.left) : null });
      }
      const fonts = {};
      const w = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) if (t.nodeValue.trim() && t.parentElement.getBoundingClientRect().width > 1) { const cs = getComputedStyle(t.parentElement); const k = `${cs.fontSize}/${cs.fontWeight}`; fonts[k] = (fonts[k] ?? 0) + 1; }
      for (const i of wrap.querySelectorAll("input, textarea")) { if (i.getBoundingClientRect().width <= 1) continue; const cs = getComputedStyle(i); const k = `${cs.fontSize}/${cs.fontWeight} (field)`; fonts[k] = (fonts[k] ?? 0) + 1; }
      const footer = [...wrap.querySelectorAll("[data-slot=card] > div")].at(-1);
      return { rows: out, fonts, footerBtns: [...footer.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => `${b.textContent.trim() || b.getAttribute("aria-label")} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)} ${getComputedStyle(b).fontSize}`) };
    });
    await shot(page, `50-panel-rows--light-${w}`);
    await ctx.close();
    return rows;
  });

for (const w of [1440, 375])
  await safe(`consistency-cmd-${w}`, async () => {
    const { ctx, page } = await open({ w, h: w === 375 ? 812 : 900 });
    await block(page, w === 375 ? "seed-standup" : "seed-lunch").click({ position: { x: 10, y: 6 } });
    await panelOf(page).waitFor();
    const m = () =>
      cmdOf(page).evaluate((el) => {
        const r = el.getBoundingClientRect();
        const inp = el.querySelector("input");
        const ir = inp.getBoundingClientRect();
        const cs = getComputedStyle(inp);
        const footer = el.querySelector("[data-slot=command-footer]");
        const fr = footer?.getBoundingClientRect();
        const header = el.querySelector(".border-b");
        return { popup: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], inputX: Math.round(ir.left - r.left), inputY: Math.round(ir.top - r.top), inputH: Math.round(ir.height), inputFs: cs.fontSize, inputPadL: cs.paddingLeft, textStartX: Math.round(ir.left - r.left + parseFloat(cs.paddingLeft)), header: header ? `${Math.round(header.getBoundingClientRect().height)}px "${header.textContent.trim().slice(0, 30)}"` : null, footer: fr ? { inset: Math.round(fr.left - r.left), w: Math.round(fr.width), h: Math.round(fr.height), fs: getComputedStyle(footer).fontSize, text: footer.innerText.replace(/\s+/g, " ") } : null, kbds: [...el.querySelectorAll("kbd")].map((k) => k.textContent).join(" ") };
      });
    const res = {};
    await openCmd(page);
    res.main = await m(); await shot(page, `51-cmd-main--light-${w}`);
    res.mainItemsMove = (await cmdItems(page)).filter((t) => /Move|Jump|Go to/.test(t));
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Quick add…/ }).first().click(); await page.waitForTimeout(250);
    res.quickAdd = await m(); await shot(page, `51-cmd-quickadd-empty--light-${w}`);
    await page.getByLabel("Quick add an event").fill("lunch with sam@acme.com tomorrow 1pm for 45 minutes at Padella"); await page.waitForTimeout(250);
    res.quickAddParsedH = (await m()).popup[3]; await shot(page, `51-cmd-quickadd-parsed--light-${w}`);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Move/ }).first().click(); await page.waitForTimeout(250);
    res.moveTo = await m(); await shot(page, `51-cmd-move-empty--light-${w}`);
    await page.locator('[aria-label^="Move "]').fill("next tuesday 3pm"); await page.waitForTimeout(250);
    res.moveParsedH = (await m()).popup[3]; await shot(page, `51-cmd-move-parsed--light-${w}`);
    await page.keyboard.press("Escape"); await page.waitForTimeout(250);
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Go to date/ }).first().click(); await page.waitForTimeout(250);
    res.date = await m();
    await page.keyboard.type("12 aug"); await page.waitForTimeout(250);
    res.dateTyped = (await cmdItems(page)).slice(0, 3); await shot(page, `51-cmd-date-typed--light-${w}`);
    await ctx.close();
    return res;
  });

await safe("consistency-dialogs", async () => {
  const res = {};
  const meas = (page, name) =>
    page.locator("[data-slot=dialog-popup]").last().evaluate((el, name) => {
      const title = el.querySelector("[data-slot=dialog-title]");
      const footer = el.querySelector("[data-slot=dialog-footer]");
      const close = el.querySelector("[data-slot=dialog-close], button[aria-label=Close]");
      const cs = getComputedStyle(el);
      return { name, w: Math.round(el.getBoundingClientRect().width), radius: cs.borderTopLeftRadius, title: title ? `${getComputedStyle(title).fontSize}/${getComputedStyle(title).fontWeight}` : null, closeX: !!close, footer: footer ? { bg: getComputedStyle(footer).backgroundColor, borderTop: getComputedStyle(footer).borderTopWidth, btns: [...footer.querySelectorAll("button")].map((b) => `${b.textContent.trim()} h${Math.round(b.getBoundingClientRect().height)} w${Math.round(b.getBoundingClientRect().width)} ${getComputedStyle(b).fontSize}`) } : null, transition: `${cs.transitionProperty.slice(0, 40)} ${cs.transitionDuration} ${cs.transitionTimingFunction}` };
    }, name);
  for (const w of [1440, 375]) {
    const { ctx, page } = await open({ w, h: w === 375 ? 812 : 900 });
    const out = [];
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
    await openSettings(page); out.push(await meas(page, "settings")); await page.keyboard.press("Escape"); await page.waitForTimeout(350);
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
    await openCmd(page); await page.keyboard.type("keyboard shortcuts"); await page.waitForTimeout(300);
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Keyboard shortcuts/ }).first().click();
    await page.getByRole("dialog", { name: /keyboard shortcuts/i }).waitFor({ timeout: 4000 }); await page.waitForTimeout(350);
    out.push(await meas(page, "shortcuts")); await shot(page, `52-shortcuts--light-${w}`); await page.keyboard.press("Escape"); await page.waitForTimeout(350);
    await block(page, "seed-standup").click({ button: "right", position: { x: 10, y: 6 } });
    await page.getByRole("menu").getByRole("menuitem", { name: /delete/i }).click(); await page.getByRole("radio", { name: /this event/i }).waitFor({ timeout: 5000 }); await page.waitForTimeout(350);
    out.push(await meas(page, "scope")); await shot(page, `52-scope--light-${w}`); await page.keyboard.press("Escape");
    await ctx.close();
    // onboarding: a fresh context that is not marked onboarded
    const c2 = await browser.newContext({ viewport: { width: w, height: w === 375 ? 812 : 900 } });
    await c2.addInitScript(() => { try { if (!sessionStorage.getItem("s")) { localStorage.clear(); sessionStorage.setItem("s", "1"); } } catch {} });
    const p2 = await c2.newPage();
    await p2.goto(`${BASE}/demo`, { timeout: 90_000, waitUntil: "domcontentloaded" });
    const dlg = p2.getByRole("dialog");
    if (await dlg.getByText("Welcome to kloq").waitFor({ timeout: 60_000 }).then(() => true, () => false)) {
      await p2.waitForTimeout(600);
      out.push(await meas(p2, "onboarding-1")); await shot(p2, `53-onboarding-1--light-${w}`);
      for (let i = 2; i <= 4; i++) { const n = dlg.getByRole("button", { name: /^Next/ }); if (!(await n.count())) break; await n.click(); await p2.waitForTimeout(450); out.push(await meas(p2, `onboarding-${i}`)); await shot(p2, `53-onboarding-${i}--light-${w}`); }
      await withHelpers(p2);
      out.push({ onboardingScan: await p2.evaluate((sel) => ({ low: window.__k.lowContrast(sel), small: window.__k.smallTargets(sel) }), "[data-slot=dialog-popup]") });
    } else out.push({ onboarding: "did not open" });
    await c2.close();
    res[w] = out;
  }
  return res;
});

// ---------------------------------------------------------------- motion: enter / exit, allowed and reduced
for (const reduced of [false, true])
  await safe(`motion-${reduced ? "reduced" : "allowed"}`, async () => {
    const { ctx, page } = await open({ reduced });
    const res = {};
    const exitMs = async (sel, closeFn) => {
      await page.evaluate((sel) => {
        window.__exit = null;
        const el = document.querySelector(sel);
        const t0 = performance.now();
        window.__exitT0 = t0;
        const obs = new MutationObserver(() => { if (!document.querySelector(sel)) { window.__exit = Math.round(performance.now() - window.__exitT0); obs.disconnect(); } });
        obs.observe(document.body, { childList: true, subtree: true });
        window.__anims = () => (el.getAnimations ? el.getAnimations({ subtree: true }).length : 0);
      }, sel);
      await page.evaluate(() => (window.__exitT0 = performance.now()));
      await closeFn();
      const animsRightAfter = await page.evaluate(() => { try { return window.__anims(); } catch { return -1; } });
      await page.waitForTimeout(600);
      return { removedAfterMs: await page.evaluate(() => window.__exit), animationsRunningAfterClose: animsRightAfter };
    };
    const enterInfo = (sel) => page.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el); return { transition: `${cs.transitionProperty.slice(0, 36)} ${cs.transitionDuration}`, anims: el.getAnimations({ subtree: true }).map((a) => `${Math.round(a.effect?.getTiming().duration ?? 0)}ms`).join(",") }; }, sel);
    await block(page, "seed-design").click({ position: { x: 10, y: 6 } });
    await page.waitForTimeout(40);
    res.panelEnter = await enterInfo("[data-event-panel]");
    await page.waitForTimeout(500);
    res.panelExit = await exitMs("[data-event-panel]", () => page.keyboard.press("Escape"));
    await openCmd(page);
    res.cmdEnter = await enterInfo("[data-slot=command-dialog-popup]");
    res.cmdExit = await exitMs("[data-slot=command-dialog-popup]", () => page.keyboard.press("Escape"));
    await block(page, "seed-design").click({ button: "right", position: { x: 10, y: 6 } }); await page.locator("[data-slot=context-menu-popup]").waitFor(); await page.waitForTimeout(40);
    res.ctxEnter = await enterInfo("[data-slot=context-menu-popup]"); await page.waitForTimeout(300);
    res.ctxExit = await exitMs("[data-slot=context-menu-popup]", () => page.keyboard.press("Escape"));
    await block(page, "seed-design").click({ position: { x: 10, y: 6 } }); await panelOf(page).waitFor(); await page.waitForTimeout(400); await revealAll(page);
    await panelOf(page).getByRole("button", { name: /^Reminders —/ }).click(); await page.waitForTimeout(40);
    res.popoverEnter = await enterInfo("[data-slot=popover-popup]"); await page.waitForTimeout(300);
    res.popoverExit = await exitMs("[data-slot=popover-popup]", () => page.keyboard.press("Escape"));
    await panelOf(page).getByRole("button", { name: /^Calendar —/ }).click(); await page.waitForTimeout(40);
    res.menuEnter = await enterInfo("[data-slot=menu-popup]"); await page.waitForTimeout(300);
    res.menuExit = await exitMs("[data-slot=menu-popup]", () => page.keyboard.press("Escape"));
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    await openSettings(page);
    res.dialogEnter = await enterInfo("[data-slot=dialog-popup]");
    res.dialogExit = await exitMs("[data-slot=dialog-popup]", () => page.keyboard.press("Escape"));
    await ctx.close();
    return res;
  });

// ---------------------------------------------------------------- perf (dev build): keystrokes in ⌘K and in the panel title
await safe("perf-keystrokes", async () => {
  const res = {};
  const typeTimed = (page, sel, text) =>
    page.evaluate(async ([sel, text]) => {
      const el = document.querySelector(sel);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      const times = [];
      let v = el.value;
      for (const ch of text) {
        v += ch;
        const t0 = performance.now();
        setter.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        // include the commit + layout this keystroke forces
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      return { n: times.length, medianMs: Math.round(times[times.length >> 1] * 10) / 10, p90Ms: Math.round(times[Math.floor(times.length * 0.9)] * 10) / 10, maxMs: Math.round(times.at(-1) * 10) / 10 };
    }, [sel, text]);
  for (const [name, query, view] of [["week", "", null], ["year", "", "Year view"], ["week-5k", "?events=5000", null], ["year-5k", "?events=5000", "Year view"]]) {
    const { ctx, page } = await open({ query });
    await page.locator("[data-kloq-root] h1").first().click({ force: true });
    if (view) { await openCmd(page); await page.keyboard.type(view); await page.waitForTimeout(300); await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: new RegExp(`^${view}`) }).first().click(); await page.waitForTimeout(1500); await page.locator("[data-kloq-root] h1").first().click({ force: true }); }
    const closedDom = await page.evaluate(() => document.querySelectorAll("[data-slot=command-dialog-popup], [data-slot=command-item]").length);
    await openCmd(page);
    const items = (await cmdItems(page));
    res[name] = { paletteDomWhileClosed: closedDom, rows: items.length, jumpRows: items.filter((t) => /^Jump to/.test(t)).length, typing: await typeTimed(page, "[data-slot=command-dialog-popup] input", "design review tomorro") };
    if (name === "year") { await shot(page, "60-cmd-year-view--light-1440"); }
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
    if (!view) {
      await page.waitForTimeout(400);
      const lunch = page.locator('[data-cal-event^="seed-lunch"]');
      const first = (await lunch.count()) ? lunch.first() : page.locator("[data-cal-day-column] [data-cal-event], [data-cal-event]").nth(3);
      await first.click({ position: { x: 10, y: 6 } });
      if ((await panelOf(page).waitFor({ timeout: 5000 }).then(() => true, () => false)) && (await panelOf(page).getByLabel("Event title").count())) {
        await page.evaluate(() => (window.__writes = []));
        res[name].panelTitle = await typeTimed(page, '[data-event-panel] input[aria-label="Event title"]', " and the team plus more");
        await page.waitForTimeout(500);
        res[name].panelWrites = (await eventWrites(page)).length;
      }
    }
    await ctx.close();
  }
  return res;
});

// ---------------------------------------------------------------- misc: rrule editor placement, menus, month/year palette
for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [375, 812], [320, 640]])
  await safe(`rrule-place-${w}`, async () => {
    const { ctx, page } = await open({ w, h });
    const id = await page.evaluate(() => (document.querySelector('[data-cal-event^="seed-deep"]') ?? [...document.querySelectorAll('[data-cal-event^="seed-"]')].find((e) => !/ooo/.test(e.getAttribute("data-cal-event")))).getAttribute("data-cal-event"));
    await page.locator(`[data-cal-event="${id}"]`).first().click({ position: { x: 10, y: 6 } });
    await panelOf(page).waitFor(); await page.waitForTimeout(600);
    const add = panelOf(page).getByRole("button", { name: "Add recurrence" });
    if (await add.count()) { await add.click(); await page.waitForTimeout(300); }
    const trigger = panelOf(page).getByRole("button", { name: /^Recurrence —/ });
    await trigger.click(); await page.waitForTimeout(350);
    const menuItems = await page.locator("[data-slot=menu-popup] [role^=menuitem]").evaluateAll((els) => els.map((e) => e.textContent.trim().slice(0, 30)));
    await shot(page, `61-rrule-menu--light-${w}`);
    await page.getByRole("menuitem", { name: /custom/i }).click(); await page.waitForTimeout(500);
    const onDate = page.locator("[data-slot=popover-popup]").getByRole("radio", { name: /on date/i });
    if (await onDate.count()) { await onDate.click(); await page.waitForTimeout(300); }
    const geo = await page.evaluate(() => {
      const pop = document.querySelector("[data-slot=popover-popup]")?.getBoundingClientRect();
      const card = document.querySelector("[data-event-panel] [data-slot=card]").getBoundingClientRect();
      if (!pop) return { pop: null };
      const ix = Math.max(0, Math.min(pop.right, card.right) - Math.max(pop.left, card.left));
      const iy = Math.max(0, Math.min(pop.bottom, card.bottom) - Math.max(pop.top, card.top));
      const done = [...document.querySelectorAll("[data-event-panel] button")].find((b) => /^Done|^Create/.test(b.textContent))?.getBoundingClientRect();
      const doneCovered = done ? !document.querySelector("[data-event-panel]").contains(document.elementFromPoint(done.left + done.width / 2, done.top + done.height / 2)) : null;
      return { pop: [Math.round(pop.left), Math.round(pop.top), Math.round(pop.width), Math.round(pop.height)], card: [Math.round(card.left), Math.round(card.top), Math.round(card.width), Math.round(card.height)], overlapPctOfPanel: Math.round((100 * ix * iy) / (card.width * card.height)), popClipped: pop.left < 0 || pop.right > innerWidth || pop.top < 0 || pop.bottom > innerHeight, doneCovered, docOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    await shot(page, `61-rrule-custom-on-date--light-${w}`);
    await withHelpers(page);
    const small = await page.evaluate(() => window.__k.smallTargets("[data-slot=popover-popup]"));
    await ctx.close();
    return { id, menuItems, ...geo, small };
  });

await safe("misc-menus", async () => {
  const { ctx, page } = await open();
  const res = {};
  // empty slot menu → view list
  const canvas = page.locator('[data-craft="intent-threshold"]').first();
  const scroller = page.locator('[data-craft="edge-scroll"]').first();
  let box = await canvas.boundingBox();
  const pxPerMin = box.height / (24 * 60);
  await scroller.evaluate((el, top) => (el.scrollTop = top), 9.5 * 60 * pxPerMin);
  await page.waitForTimeout(300);
  box = await canvas.boundingBox();
  await page.mouse.click(box.x + (box.width / 7) * 6.5, box.y + 11 * 60 * pxPerMin + 6, { button: "right" });
  const menu = page.locator("[data-slot=context-menu-popup]").first();
  await menu.waitFor(); await page.waitForTimeout(300);
  res.slotItems = await menu.locator("[role^=menuitem]").evaluateAll((els) => els.map((e) => e.textContent.trim().replace(/\s+/g, " ").slice(0, 28)));
  await shot(page, "62-ctx-slot--light-1440");
  const view = menu.locator("[role=menuitem]").filter({ hasText: /^View/ });
  if (await view.count()) { await view.hover(); await page.waitForTimeout(500); res.viewSub = await page.locator("[data-slot=context-menu-sub-popup] [role^=menuitem], [data-slot=context-menu-popup] [role=menuitemradio]").evaluateAll((els) => els.map((e) => e.textContent.trim().replace(/\s+/g, " "))); await shot(page, "62-ctx-slot-view--light-1440"); }
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  // all-day lane menu
  const lane = page.locator("[data-cal-event^='seed-ooo']").first();
  const lb = await lane.boundingBox();
  await page.mouse.click(lb.x - 300, lb.y + lb.height / 2, { button: "right" });
  if (await menu.waitFor({ timeout: 2000 }).then(() => true, () => false)) { res.allDaySlotItems = await menu.locator("[role^=menuitem]").evaluateAll((els) => els.map((e) => e.textContent.trim().replace(/\s+/g, " ").slice(0, 28))); await shot(page, "62-ctx-allday-slot--light-1440"); await page.keyboard.press("Escape"); }
  // ⌘K in month view
  for (const v of ["Month view", "Year view"]) {
    await page.locator("[data-kloq-root] h1").first().click({ force: true });
    await openCmd(page); await page.keyboard.type(v); await page.waitForTimeout(300);
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: new RegExp(`^${v}`) }).first().click(); await page.waitForTimeout(1500);
    await page.locator("[data-kloq-root] h1").first().click({ force: true });
    await openCmd(page);
    const items = await cmdItems(page);
    res[v] = { rows: items.length, jump: items.filter((t) => /^Jump to/.test(t)).length };
    await page.keyboard.type("12 aug"); await page.waitForTimeout(300);
    res[v].typed = (await cmdItems(page)).slice(0, 4);
    await shot(page, `63-cmd-typed-date-${v.split(" ")[0].toLowerCase()}--light-1440`);
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  }
  await ctx.close();
  return res;
});

// ---------------------------------------------------------------- behaviour regressions found while probing
for (const reduced of [false, true])
  await safe(`focus-after-cmdk-${reduced ? "reduced" : "motion"}`, async () => {
    const { ctx, page } = await open({ reduced });
    const act = () => page.evaluate(() => { const a = document.activeElement; const hidden = !!a?.closest?.("[inert],[aria-hidden=true]"); return a ? `${a.tagName.toLowerCase()}[${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 24)}]${a.closest("[data-slot=dialog-popup]") ? " IN-DIALOG" : ""}${a.closest("[data-event-panel]") ? " inPanel" : ""}${hidden ? " (inside aria-hidden)" : ""}` : null; });
    const res = {};
    const ev = block(page, "seed-design");
    for (const [q, sel] of [["open settings", '[data-craft="settings-dialog"]'], ["keyboard shortcuts", "[data-slot=dialog-popup]"]]) {
      await ev.click({ position: { x: 10, y: 6 } }); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
      await openCmd(page); await page.keyboard.type(q); await page.waitForTimeout(300);
      await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
      await page.locator(sel).first().waitFor({ timeout: 5000 });
      await page.waitForTimeout(100); const early = await act();
      await page.waitForTimeout(900); const settled = await act();
      if (q === "open settings") await shot(page, `70-settings-from-cmdk-focus-outside${reduced ? "-reduced" : ""}--light-1440`);
      const tabs = [];
      for (let i = 0; i < 4; i++) { await page.keyboard.press("Tab"); await page.waitForTimeout(80); tabs.push(await act()); }
      res[q] = { at100ms: early, at1000ms: settled, tabs };
      await page.keyboard.press("Escape"); await page.waitForTimeout(500);
    }
    // quick add: the new event's panel opens, focus goes back to the previously focused block
    await ev.click({ position: { x: 10, y: 6 } }); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    await openCmd(page);
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Quick add…/ }).first().click();
    await page.getByLabel("Quick add an event").fill("probe tomorrow 3pm"); await page.keyboard.press("Enter"); await page.waitForTimeout(900);
    res.afterQuickAdd = { focus: await act(), panelFor: await panelOf(page).getAttribute("aria-label").catch(() => null) };
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    // panel closed with focus inside it
    for (const how of ["Escape in title", "Meta+Enter in title", "click Done", "Escape in description"]) {
      await ev.click({ position: { x: 10, y: 6 } }); await panelOf(page).waitFor(); await page.waitForTimeout(400);
      if (/title/.test(how)) await panelOf(page).getByLabel("Event title").focus();
      if (/description/.test(how)) await panelOf(page).getByLabel("Event description").focus();
      if (how.startsWith("Escape")) await page.keyboard.press("Escape");
      else if (how.startsWith("Meta")) await page.keyboard.press(`${MOD}+Enter`);
      else await panelOf(page).getByRole("button", { name: /^Done/ }).click();
      await page.waitForTimeout(500);
      res[`panel close: ${how}`] = await act();
    }
    await ctx.close();
    return res;
  });

await safe("esc-in-time-editor", async () => {
  const { ctx, page } = await open();
  const res = {};
  await openPanel(page, "seed-design");
  await panelOf(page).getByRole("button", { name: /change time/i }).click(); await page.waitForTimeout(200);
  await shot(page, "71-time-editor-open--light-1440");
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  res.existing = { panelStillOpen: (await panelOf(page).count()) === 1 };
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  await page.locator("[data-kloq-root] h1").first().click({ force: true });
  await page.keyboard.press("c"); await panelOf(page).waitFor(); await page.waitForTimeout(500);
  await page.keyboard.type("Keep me");
  const before = await page.locator("[data-cal-event]").count();
  await panelOf(page).getByRole("button", { name: /change time/i }).click(); await page.waitForTimeout(200);
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  res.newEvent = { panelStillOpen: (await panelOf(page).count()) === 1, blocksBefore: before, blocksAfter: await page.locator("[data-cal-event]").count(), typedEventSurvives: (await page.locator("[data-cal-event]", { hasText: "Keep me" }).count()) > 0 };
  await shot(page, "71-time-editor-after-escape-new-event-gone--light-1440");
  await page.keyboard.press(`${MOD}+z`); await page.waitForTimeout(500);
  res.newEvent.undoBringsItBack = (await page.locator("[data-cal-event]", { hasText: "Keep me" }).count()) > 0;
  await ctx.close();
  return res;
});

await safe("settings-touch-accounts", async () => {
  const { ctx, page } = await open({ w: 375, h: 812, ctxOpts: { hasTouch: true, isMobile: true } });
  const dlg = await openSettings(page);
  await dlg.getByRole("tab", { name: "Calendar accounts" }).tap(); await page.waitForTimeout(400);
  const res = await dlg.evaluate((el) => {
    const pane = el.querySelector("[role=tabpanel]:not([hidden])");
    return [...pane.querySelectorAll("button")].map((b) => ({ name: (b.getAttribute("aria-label") ?? b.textContent).trim().slice(0, 28), opacity: getComputedStyle(b).opacity, w: Math.round(b.getBoundingClientRect().width) })).filter((b) => b.opacity !== "1");
  });
  const dangling = await dlg.evaluate((el) => [...el.querySelectorAll("[role=tabpanel]:not([hidden]) span")].filter((s) => /·\s*$/.test(s.textContent) && s.children.length === 0).map((s) => { const r = s.getBoundingClientRect(); const next = s.nextElementSibling?.getBoundingClientRect(); return { text: s.textContent.trim(), controlOnNextLine: next ? next.top > r.bottom - 2 : null }; }));
  await shot(page, "72-settings-accounts-touch--light-375");
  await ctx.close();
  return { hiddenUntilHover: res, dangling };
});

for (const reduced of [false, true])
  await safe(`panel-exit-trace-${reduced ? "reduced" : "motion"}`, async () => {
    const { ctx, page } = await open({ reduced });
    await openPanel(page, "seed-design");
    await page.evaluate(() => {
      window.__trace = [];
      const wrap = document.querySelector("[data-event-panel]");
      const card = wrap.querySelector("[data-slot=card]");
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") { const t0 = performance.now(); const tick = () => { const live = document.contains(card); window.__trace.push([Math.round(performance.now() - t0), live ? Number(getComputedStyle(card).opacity).toFixed(2) : "gone", live ? getComputedStyle(card).transform.slice(0, 28) : ""]); if (live && performance.now() - t0 < 800) requestAnimationFrame(tick); }; requestAnimationFrame(tick); } }, { capture: true, once: true });
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(900);
    const trace = await page.evaluate(() => window.__trace);
    await ctx.close();
    return { frames: trace.length, first: trace.slice(0, 3), last: trace.slice(-3) };
  });

await safe("quickadd-day-plus-duration", async () => {
  const { ctx, page } = await open();
  await page.locator("[data-kloq-root] h1").first().click({ force: true });
  const rows = [];
  for (const phrase of ["workshop tomorrow for 2 hours", "offsite friday 90 minutes", "call mom 2pm-1pm"]) {
    await openCmd(page);
    await cmdOf(page).locator("[data-slot=command-item]").filter({ hasText: /^Quick add…/ }).first().click();
    const input = page.getByLabel("Quick add an event");
    await input.fill(phrase); await page.waitForTimeout(250);
    const ui = await page.evaluate(() => {
      const input = document.querySelector('[aria-label="Quick add an event"]');
      const kindOf = (c) => /decoration-info/.test(c) ? "date" : /decoration-brand/.test(c) ? "time" : /decoration-success/.test(c) ? "duration" : /decoration-warning/.test(c) ? "location" : /decoration-primary/.test(c) ? "attendee" : null;
      return { tokens: [...input.previousElementSibling.querySelectorAll("span")].map((s) => [kindOf(s.className), s.textContent]).filter(([k]) => k).map(([k, t]) => `${k}:"${t}"`).join(" "), preview: document.getElementById(input.getAttribute("aria-describedby")).innerText.replace(/\s+/g, " ").trim() };
    });
    await shot(page, `80-quickadd-${phrase.replace(/[^a-z0-9]+/gi, "-").slice(0, 28)}--light-1440`);
    rows.push({ phrase, today: new Date().toDateString(), ...ui });
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    await page.locator("[data-kloq-root] h1").first().click({ force: true });
  }
  await ctx.close();
  return rows;
});
// @@APPEND@@

save();
await browser.close();
