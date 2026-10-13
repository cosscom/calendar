// kloq-overlays probe — numbers behind the findings (not screenshots).
//   node screenshots/audit/_scripts/_kloq-overlays-probe.mjs
// Writes screenshots/audit/round-$ROUND/kloq-overlays/_probe.json

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROUND = process.env.ROUND ?? "1";
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/kloq-overlays`);
const MOD = process.platform === "darwin" ? "Meta" : "Control";
fs.mkdirSync(OUT, { recursive: true });

const PROBE = process.env.PROBE ? new RegExp(process.env.PROBE) : null;
const outPath = path.join(OUT, "_probe.json");
const out = PROBE && fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};
const browser = await chromium.launch();

async function open(scheme = "light", opts = {}, query = "") {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: scheme,
    ...opts,
  });
  await ctx.addInitScript((scheme) => {
    try {
      localStorage.clear();
      localStorage.setItem("kloq-demo-onboarded", "1");
      localStorage.setItem("kloq-scheme", scheme);
    } catch {}
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(s);
    });
    window.__writes = [];
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      window.__writes.push([k, String(v).length]);
      return orig.call(this, k, v);
    };
  }, scheme);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/demo${query}`, { timeout: 90_000, waitUntil: "domcontentloaded" });
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 90_000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}

const safe = async (name, fn) => {
  if (PROBE && !PROBE.test(name)) return;
  try {
    out[name] = await fn();
  } catch (e) {
    out[name] = { error: String(e?.message ?? e).split("\n")[0] };
  }
};

// A — per-keystroke commits: storage writes + undo granularity
await safe("typing", async () => {
  const { ctx, page } = await open();
  const block = page.locator('[data-cal-event^="seed-lunch"]').first();
  await block.click({ position: { x: 10, y: 6 } });
  const panel = page.locator("[data-event-panel]");
  await panel.waitFor();
  const title = panel.getByLabel("Event title");
  await title.click();
  await page.keyboard.press("End");
  await page.evaluate(() => (window.__writes = []));
  const t0 = Date.now();
  await page.keyboard.type(" and the team!!", { delay: 20 });
  await page.waitForTimeout(300);
  const writes = await page.evaluate(() => window.__writes);
  const eventWrites = writes.filter(([k]) => k.includes("events"));
  const typed = await title.inputValue();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await page.keyboard.press(`${MOD}+z`);
  await page.waitForTimeout(500);
  const afterOneUndo = await page
    .locator('[data-cal-event^="seed-lunch"]')
    .first()
    .getAttribute("aria-label");
  await ctx.close();
  return {
    charsTyped: 15,
    storageWritesForEvents: eventWrites.length,
    bytesPerWrite: eventWrites[0]?.[1] ?? null,
    typedMs: Date.now() - t0,
    typed,
    afterOneUndoAriaLabel: afterOneUndo,
  };
});

// B — keyboard path from the grid into the (non-modal) panel
await safe("tabIntoPanel", async () => {
  const { ctx, page } = await open();
  const block = page.locator('[data-cal-event^="seed-lunch"]').first();
  await block.click({ position: { x: 10, y: 6 } });
  await page.locator("[data-event-panel]").waitFor();
  await page.waitForTimeout(500);
  const where = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      return {
        inPanel: !!a?.closest?.("[data-event-panel]"),
        desc: a
          ? `${a.tagName.toLowerCase()}${a.getAttribute("aria-label") ? `[${a.getAttribute("aria-label").slice(0, 40)}]` : ""}`
          : null,
      };
    });
  const start = await where();
  const stops = [];
  let reached = -1;
  for (let i = 1; i <= 25; i++) {
    await page.keyboard.press("Tab");
    const w = await where();
    stops.push(w.desc);
    if (w.inPanel) {
      reached = i;
      break;
    }
  }
  await ctx.close();
  return { start, tabsToReachPanel: reached, stops };
});

// C — focus return after closing each overlay
await safe("focusReturn", async () => {
  const { ctx, page } = await open();
  const active = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      return a
        ? `${a.tagName.toLowerCase()}${a.getAttribute("data-cal-event") ? "[event]" : ""}${a.getAttribute("aria-label") ? `[${a.getAttribute("aria-label").slice(0, 40)}]` : ""}`
        : null;
    });
  const res = {};
  const block = page.locator('[data-cal-event^="seed-lunch"]').first();
  await block.click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  res.afterPanelEscape = await active();
  await page.keyboard.press(`${MOD}+k`);
  await page.getByRole("dialog", { name: /command menu/i }).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  res.afterCommandEscape = await active();
  await page.keyboard.press("?");
  const sh = page.getByRole("dialog", { name: /keyboard shortcuts/i });
  if (await sh.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
    res.shortcutsInitialFocus = await active();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    res.afterShortcutsEscape = await active();
  } else res.shortcuts = "did not open with ?";
  await block.click({ button: "right", position: { x: 10, y: 6 } });
  await page.getByRole("menu").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  res.afterContextMenuEscape = await active();
  await ctx.close();
  return res;
});

// D — hit targets and type sizes inside the panel + popovers; contrast of the faintest text
const inventory = async (page, rootSel) =>
  page.evaluate((rootSel) => {
    const root = document.querySelector(rootSel);
    if (!root) return null;
    const small = [];
    for (const el of root.querySelectorAll(
      "button, a[href], input, select, textarea, [role=radio], [role=tab], [role=menuitem]",
    )) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (r.width < 24 || r.height < 24)
        small.push(
          `${(el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 32)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        );
    }
    const sizes = {};
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!n.textContent.trim()) continue;
      const fs = getComputedStyle(n.parentElement).fontSize;
      sizes[fs] = (sizes[fs] ?? 0) + 1;
    }
    for (const el of root.querySelectorAll("input, textarea")) {
      const fs = getComputedStyle(el).fontSize;
      sizes[`${fs} (field)`] = (sizes[`${fs} (field)`] ?? 0) + 1;
    }
    const heights = {};
    for (const el of root.querySelectorAll("button, input, select, [data-slot=input-group]")) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const k = `${el.tagName.toLowerCase()}:${el.getAttribute("data-slot") ?? "raw"}:${Math.round(r.height)}`;
      heights[k] = (heights[k] ?? 0) + 1;
    }
    return { small, fontSizes: sizes, controlHeights: heights };
  }, rootSel);

const contrast = (page, sel, bgSel) =>
  page.evaluate(
    ([sel, bgSel]) => {
      const el = document.querySelector(sel);
      const bgEl = document.querySelector(bgSel);
      if (!el || !bgEl) return null;
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const g = c.getContext("2d", { willReadFrequently: true });
      const px = (colors) => {
        g.clearRect(0, 0, 1, 1);
        for (const col of colors) {
          g.fillStyle = col;
          g.fillRect(0, 0, 1, 1);
        }
        return g.getImageData(0, 0, 1, 1).data;
      };
      const lum = (d) => {
        const f = (v) => {
          v /= 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(d[0]) + 0.7152 * f(d[1]) + 0.0722 * f(d[2]);
      };
      const bg = getComputedStyle(bgEl).backgroundColor;
      const fg = getComputedStyle(el).color;
      const a = lum(px(["#fff", bg]));
      const b = lum(px(["#fff", bg, fg]));
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return {
        text: el.textContent.trim().slice(0, 30),
        fontSize: getComputedStyle(el).fontSize,
        ratio: Math.round(ratio * 100) / 100,
      };
    },
    [sel, bgSel],
  );

for (const scheme of ["light", "dark"]) {
  await safe(`panelInventory-${scheme}`, async () => {
    const { ctx, page } = await open(scheme);
    await page.locator('[data-cal-event^="seed-design"]').first().click({ position: { x: 10, y: 6 } });
    const panel = page.locator("[data-event-panel]");
    await panel.waitFor();
    await page.waitForTimeout(600);
    const res = { panel: await inventory(page, "[data-event-panel]") };
    const card = "[data-event-panel] [data-slot=card]";
    res.contrast = {
      duration: await contrast(page, "[data-event-panel] .tabular-nums > span:last-child", card),
      rowLabel: await contrast(page, "[data-event-panel] .w-16", card),
      escHint: await contrast(page, "[data-event-panel] [data-slot=kbd]", card),
      attendeeStatus: await contrast(page, "[data-event-panel] li span.block.text-3xs", card),
    };
    await panel.getByRole("button", { name: /^Reminders —/ }).click();
    await page.waitForTimeout(400);
    res.reminderPopover = await inventory(page, "[data-slot=popover-popup]");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await ctx.close();
    return res;
  });
}

// E — touch: are hover-only affordances reachable, is there a non-keyboard close?
await safe("touch", async () => {
  const { ctx, page } = await open("light", {
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const block = page.locator("[data-cal-event]:not([data-cal-event^='mock'])").first();
  await block.tap({ position: { x: 20, y: 8 } });
  const panel = page.locator("[data-event-panel]");
  const opened = await panel.waitFor({ timeout: 4000 }).then(() => true, () => false);
  if (!opened) {
    await ctx.close();
    return { opened: false };
  }
  await page.waitForTimeout(600);
  const res = await page.evaluate(() => {
    const p = document.querySelector("[data-event-panel]");
    const actions = p.querySelector("li .opacity-0, li [class*='opacity-0']");
    const closeish = [...p.querySelectorAll("button")].filter((b) =>
      /close|cancel|dismiss|discard/i.test(b.getAttribute("aria-label") ?? b.textContent ?? ""),
    ).length;
    const hint = document.querySelector('[class*="bottom-4"][class*="left-4"]');
    const footerBtn = p.querySelector('button[aria-label="Delete event"]');
    const hr = hint?.getBoundingClientRect();
    const fr = footerBtn?.getBoundingClientRect();
    const covered =
      fr && document.elementFromPoint(fr.left + fr.width / 2, fr.top + fr.height / 2);
    return {
      opened: true,
      hoverNone: matchMedia("(hover: none)").matches,
      pointerCoarse: matchMedia("(pointer: coarse)").matches,
      attendeeActionsOpacity: actions ? getComputedStyle(actions).opacity : null,
      closeButtonsInPanel: closeish,
      escHintVisible: !!p.querySelector("[data-slot=kbd]"),
      deleteButtonRect: fr ? [Math.round(fr.left), Math.round(fr.top), Math.round(fr.width), Math.round(fr.height)] : null,
      hintRect: hr ? [Math.round(hr.left), Math.round(hr.top), Math.round(hr.width), Math.round(hr.height)] : null,
      elementAtDeleteCentre: covered
        ? `${covered.tagName.toLowerCase()} ${(covered.textContent ?? "").trim().slice(0, 30)} inPanel=${!!covered.closest("[data-event-panel]")}`
        : null,
    };
  });
  await ctx.close();
  return res;
});

// F — keystroke latency in the title field (Event Timing), default seeds vs a 5k-event store.
// Dev-mode React, so read the two numbers against each other, not as absolutes.
for (const [name, query] of [["keystroke-default", ""], ["keystroke-5k", "?events=5000"]]) {
  await safe(name, async () => {
    const { ctx, page } = await open("light", {}, query);
    const lunch = page.locator('[data-cal-event^="seed-lunch"]').first();
    const block = (await lunch.count()) ? lunch : page.locator("[data-cal-event]").first();
    await block.click({ position: { x: 10, y: 6 } });
    const panel = page.locator("[data-event-panel]");
    await panel.waitFor();
    const title = panel.getByLabel("Event title");
    if (!(await title.count())) {
      await ctx.close();
      return { skipped: "first event is read-only" };
    }
    await title.click();
    await page.evaluate(() => {
      window.__ev = [];
      new PerformanceObserver((l) => {
        for (const e of l.getEntries())
          if (e.name === "keydown" || e.name === "input") window.__ev.push(Math.round(e.duration));
      }).observe({ type: "event", durationThreshold: 16, buffered: false });
    });
    await page.keyboard.type("abcdefghijklmnopqrst", { delay: 60 });
    await page.waitForTimeout(600);
    const ev = await page.evaluate(() => window.__ev);
    await ctx.close();
    ev.sort((a, b) => a - b);
    return {
      keystrokes: 20,
      slowEvents: ev.length,
      medianMs: ev[Math.floor(ev.length / 2)] ?? 0,
      maxMs: ev[ev.length - 1] ?? 0,
    };
  });
}

// G — read-only gating: the panel and the context menu refuse edits on a readOnly event; does ⌘K?
await safe("readOnlyMoveTo", async () => {
  const { ctx, page } = await open();
  const ro = page.locator('[data-cal-event^="seed-ooo"]').first();
  const before = await ro.getAttribute("aria-label");
  await ro.click({ position: { x: 10, y: 6 } });
  const panel = page.locator("[data-event-panel]");
  await panel.waitFor();
  const panelHasTitleInput = (await panel.getByLabel("Event title").count()) > 0;
  await page.keyboard.press("Escape");
  await page.keyboard.press(`${MOD}+k`);
  const menu = page.getByRole("dialog", { name: /command menu/i });
  await menu.waitFor();
  await page.keyboard.type("move");
  const item = menu.locator("[data-slot=command-item]").filter({ hasText: /^Move “/ }).first();
  const offered = (await item.count()) > 0;
  let after = before;
  if (offered) {
    await item.click();
    await page.keyboard.type("next tuesday");
    await page.waitForTimeout(300);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const scope = page.getByRole("radio", { name: /all events/i });
    if (await scope.count()) {
      await scope.click();
      await page.getByRole("button", { name: /change all/i }).click();
    }
    await page.waitForTimeout(800);
    const still = page.locator('[data-cal-event^="seed-ooo"]').first();
    after = (await still.count()) ? await still.getAttribute("aria-label") : "(no longer in this week)";
  }
  await ctx.close();
  return { panelHasTitleInput, moveOfferedInCommandMenu: offered, before, after, moved: before !== after };
});

await browser.close();
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
