// kloq-overlays round-3 probe — one check per round-2 finding that a screenshot cannot show.
//   ROUND=3 node screenshots/audit/_scripts/_kloq-overlays-r3-probe.mjs      (PROBE=regex to run some)
// Writes screenshots/audit/round-$ROUND/kloq-overlays/_probe-r3.json

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROUND = process.env.ROUND ?? "3";
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/kloq-overlays`);
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const PROBE = process.env.PROBE ? new RegExp(process.env.PROBE) : null;
fs.mkdirSync(OUT, { recursive: true });
const outPath = path.join(OUT, "_probe-r3.json");
const out = PROBE && fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};
const browser = await chromium.launch();

async function open(opts = {}, init) {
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
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/demo`, { timeout: 120_000, waitUntil: "domcontentloaded" });
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 120_000 });
  await page.waitForTimeout(900);
  return { ctx, page };
}

const safe = async (name, fn) => {
  if (PROBE && !PROBE.test(name)) return;
  try {
    out[name] = await fn();
  } catch (e) {
    out[name] = { error: String(e?.message ?? e).split("\n")[0] };
  }
  fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
};

const where = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return "body";
    const label = (a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 28);
    const host = a.closest("[data-slot=dialog-popup]")
      ? "IN-DIALOG"
      : a.closest("[data-event-panel]")
        ? "IN-PANEL"
        : a.closest("[data-slot=command-dialog-popup]")
          ? "IN-PALETTE"
          : a.hasAttribute("data-cal-event")
            ? "EVENT"
            : "page";
    return `${host} ${a.tagName.toLowerCase()}[${label}]`;
  });

const lunch = (page) => page.locator('[data-cal-event^="seed-lunch"]').first();
const panel = (page) => page.locator("[data-event-panel]");
const cmd = (page) => page.getByRole("dialog", { name: /command menu/i });
const cmdItem = (page, re) =>
  cmd(page).locator("[data-slot=command-item]").filter({ hasText: re }).first();

// OVL-42 — a dialog opened from ⌘K keeps focus; a quick add lands on the new event
for (const reduced of [false, true]) {
  await safe(`OVL-42 focus after ⌘K${reduced ? " (reduced motion)" : ""}`, async () => {
    const { ctx, page } = await open({ reducedMotion: reduced ? "reduce" : "no-preference" });
    const res = {};
    const viaCmd = async (query, re) => {
      await lunch(page).click({ position: { x: 10, y: 6 } });
      await page.keyboard.press("Escape");
      await page.keyboard.press(`${MOD}+k`);
      await cmd(page).waitFor();
      await page.keyboard.type(query);
      await cmdItem(page, re).click();
    };
    await viaCmd("open settings", /^Open settings/);
    await page.waitForTimeout(100);
    res.settingsAt100ms = await where(page);
    await page.waitForTimeout(900);
    res.settingsAt1000ms = await where(page);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    res.afterSettingsClosed = await where(page);

    await viaCmd("keyboard shortcuts", /^Keyboard shortcuts/);
    await page.waitForTimeout(1000);
    res.shortcutsAt1000ms = await where(page);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    res.afterShortcutsClosed = await where(page);

    await viaCmd("probe tomorrow 3pm", /^Quick add “/);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);
    res.afterQuickAdd = await where(page);
    res.quickAddPanel = await panel(page).getAttribute("aria-label").catch(() => null);

    await page.keyboard.press("Escape");
    await page.keyboard.press(`${MOD}+k`);
    await cmd(page).waitFor();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    res.afterPaletteEscape = await where(page);
    await ctx.close();
    return res;
  });
}

// OVL-60 — closing the panel from inside it returns focus to the block
await safe("OVL-60 focus after closing the panel", async () => {
  const { ctx, page } = await open();
  const res = {};
  const openPanel = async () => {
    await lunch(page).click({ position: { x: 10, y: 6 } });
    await panel(page).waitFor();
    await page.waitForTimeout(300);
  };
  await openPanel();
  await panel(page).getByLabel("Event title").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  res.escapeInTitle = await where(page);
  await openPanel();
  await panel(page).getByLabel("Event title").focus();
  await page.keyboard.press(`${MOD}+Enter`);
  await page.waitForTimeout(300);
  res.modEnterInTitle = await where(page);
  await openPanel();
  await panel(page).getByLabel("Event description").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  res.escapeInDescription = await where(page);
  await openPanel();
  await panel(page).getByRole("button", { name: /^Done/ }).click();
  await page.waitForTimeout(300);
  res.clickDone = await where(page);
  await openPanel();
  await panel(page).getByLabel("Event title").focus();
  await panel(page).getByRole("button", { name: "Delete event" }).click();
  await page.waitForTimeout(500);
  res.afterDelete = await where(page);
  await ctx.close();
  return res;
});

// OVL-61 — Escape in the time editor cancels the edit, nothing else
await safe("OVL-61 Escape in the time editor", async () => {
  const { ctx, page } = await open();
  const res = {};
  await lunch(page).click({ position: { x: 10, y: 6 } });
  await panel(page).getByRole("button", { name: /^Change time/ }).click();
  await page.keyboard.type("zzz");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  res.existing = {
    panelStillOpen: await panel(page).isVisible(),
    editorClosed: (await panel(page).getByLabel(/^Event time/).count()) === 0,
  };
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const before = await page.locator("[data-cal-event]").count();
  await page.keyboard.press("c");
  await panel(page).waitFor();
  await panel(page).getByLabel("Event title").fill("Keep me");
  await panel(page).getByRole("button", { name: /^Change time/ }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  res.newEvent = {
    panelStillOpen: await panel(page).isVisible(),
    blocksBefore: before,
    blocksAfter: await page.locator("[data-cal-event]").count(),
    typedEventSurvives: (await page.locator("[data-cal-event]", { hasText: "Keep me" }).count()) > 0,
  };
  // the other nested editors: each Escape closes only itself
  const nested = {};
  for (const [name, re] of [
    ["calendar menu", /^Calendar —/],
    ["reminder popover", null],
    ["recurrence menu", null],
  ]) {
    if (!re) continue;
    await panel(page).getByRole("button", { name: re }).click();
    await page.waitForTimeout(250);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    nested[name] = { panelStillOpen: await panel(page).isVisible() };
  }
  res.nested = nested;
  await ctx.close();
  return res;
});

// OVL-25 — bulk copy puts iCalendar on the clipboard; labels count what will change
await safe("OVL-25 bulk copy and labels", async () => {
  const { ctx, page } = await open({ permissions: ["clipboard-read", "clipboard-write"] });
  await lunch(page).click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  await page.keyboard.press(`${MOD}+a`);
  await page.waitForTimeout(300);
  await lunch(page).click({ button: "right", position: { x: 10, y: 6 } });
  const menu = page.getByRole("menu");
  await menu.waitFor();
  const labels = await menu.locator("[data-slot^=context-menu]").allInnerTexts();
  await menu.getByRole("menuitem", { name: /^Copy/ }).click();
  await page.waitForTimeout(500);
  const clip = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const types = items.flatMap((i) => [...i.types]);
    const text = await navigator.clipboard.readText();
    let cal = null;
    let calType = null;
    for (const i of items)
      for (const t of ["text/calendar", "web text/calendar"])
        if (cal === null && i.types.includes(t)) {
          cal = await (await i.getType(t)).text();
          calType = t;
        }
    return {
      types,
      plainIsReadableSummary: !text.startsWith("BEGIN:VCALENDAR") && /\n/.test(text) && text.length > 40,
      plainFirstLine: text.split("\n")[0].slice(0, 40),
      calendarFlavour: calType,
      calendarIsICS: cal ? cal.startsWith("BEGIN:VCALENDAR") : false,
      vevents: cal ? (cal.match(/BEGIN:VEVENT/g) ?? []).length : 0,
      supportsTextCalendar: ClipboardItem.supports?.("text/calendar") ?? null,
    };
  });
  // kloq's own paste reads the calendar flavour: copy one event, paste it, count the blocks
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await lunch(page).click({ position: { x: 10, y: 6 } });
  await page.keyboard.press("Escape");
  const blocksBefore = await page.locator("[data-cal-event]").count();
  await page.keyboard.press(`${MOD}+c`);
  await page.waitForTimeout(400);
  // drop the in-memory copy's advantage: the system clipboard must carry the event on its own
  const systemHasCalendar = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    return items.some((i) => i.types.includes("web text/calendar") || i.types.includes("text/calendar"));
  });
  await page.keyboard.press(`${MOD}+v`);
  await page.waitForTimeout(700);
  clip.pasteAddedBlocks = (await page.locator("[data-cal-event]").count()) - blocksBefore;
  clip.systemClipboardHasCalendarAfterCopy = systemHasCalendar;
  await ctx.close();
  return { menuRows: labels.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean), clip };
});

// OVL-70 / OVL-64 — Custom… writes nothing until confirmed; at 320 it lives inside the sheet
await safe("OVL-70 custom recurrence commits on confirm", async () => {
  const { ctx, page } = await open();
  const rule = () =>
    page.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 450));
      const raw = localStorage.getItem("kloq:events:v2");
      return raw ? (JSON.parse(raw).events.find((e) => e.id === "seed-lunch")?.rrule ?? null) : "(nothing stored)";
    });
  await lunch(page).click({ position: { x: 10, y: 6 } });
  await panel(page).getByRole("button", { name: "Add recurrence" }).click();
  const trigger = panel(page).getByRole("button", { name: /^Recurrence —/ });
  const custom = async () => {
    await trigger.click();
    await page.getByRole("menuitem", { name: /custom/i }).click();
    await page.getByRole("radiogroup", { name: "Repeat unit" }).waitFor();
  };
  await custom();
  const res = { onOpen: await rule() };
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  res.afterEscape = await rule();
  res.triggerAfterEscape = await trigger.getAttribute("aria-label");
  res.panelStillOpen = await panel(page).isVisible();
  await custom();
  await page.getByRole("button", { name: "Back" }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  res.afterBack = await rule();
  await custom();
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await page.waitForTimeout(300);
  res.afterDone = await rule();
  await ctx.close();
  return res;
});

await safe("OVL-64 custom recurrence at 320", async () => {
  const { ctx, page } = await open({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2 });
  await page.locator("[data-cal-event]:not([data-cal-event^='mock'])").first().click({ position: { x: 10, y: 6 } });
  await panel(page).waitFor();
  await page.waitForTimeout(500);
  await panel(page).getByRole("button", { name: /^Recurrence —/ }).click();
  await page.getByRole("menuitem", { name: /custom/i }).click();
  const group = page.getByRole("radiogroup", { name: "Repeat unit" });
  await group.waitFor();
  await page.waitForTimeout(400);
  const res = await page.evaluate(() => {
    const editor = document.querySelector('[role=group][aria-label="Custom recurrence"]') ??
      document.querySelector('[data-slot=popover-popup][aria-label="Custom recurrence"]');
    const r = editor.getBoundingClientRect();
    const done = [...document.querySelectorAll("[data-event-panel] button")].filter((b) => /^Done/.test(b.textContent ?? "")).pop();
    const dr = done.getBoundingClientRect();
    const top = document.elementFromPoint(dr.left + dr.width / 2, dr.top + dr.height / 2);
    const inner = [...editor.querySelectorAll("button, input, [role=radio]")].filter((el) => {
      const b = el.getBoundingClientRect();
      return b.width > 1 && (b.right > r.right + 0.5 || b.left < r.left - 0.5);
    }).length;
    return {
      insideSheet: !!editor.closest("[data-event-panel]"),
      editorRect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      controlsOutsideEditor: inner,
      sheetDoneReachable: !!top && (done.contains(top) || top.contains(done)),
    };
  });
  await ctx.close();
  return res;
});

// OVL-34 / OVL-71 — settings on phones: every section reachable, one sheet height, switches inline
for (const w of [320, 375]) {
  await safe(`OVL-34 settings at ${w}`, async () => {
    const { ctx, page } = await open({ viewport: { width: w, height: w === 320 ? 640 : 812 }, deviceScaleFactor: 2 });
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
    await page.keyboard.press(`${MOD}+k`);
    await cmd(page).waitFor();
    await page.keyboard.type("open settings");
    await cmdItem(page, /^Open settings/).click();
    const dlg = page.locator('[data-craft="settings-dialog"]');
    await dlg.waitFor();
    await page.waitForTimeout(500);
    const res = { sections: {} };
    const names = ["General", "Calendar accounts", "Conferencing", "Notifications"];
    res.switcher = (await dlg.getByRole("tab").count()) ? "tabs" : "select";
    for (const name of names) {
      if (res.switcher === "tabs") await dlg.getByRole("tab", { name }).click();
      else {
        await dlg.getByRole("combobox", { name: "Settings section" }).click();
        await page.getByRole("option", { name, exact: true }).click();
      }
      await page.waitForTimeout(400);
      res.sections[name] = await dlg.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const rows = [...el.querySelectorAll("[data-slot=switch]")].map((sw) => {
          const row = sw.closest(".flex.py-2");
          const label = row?.querySelector("label");
          const a = sw.getBoundingClientRect();
          const b = label?.getBoundingClientRect();
          return b ? a.top < b.bottom && a.left >= b.right - 1 : null;
        });
        return {
          top: Math.round(r.top),
          height: Math.round(r.height),
          switchesBesideLabel: rows.length ? rows.every(Boolean) : "none",
          scrollsSideways: el.scrollWidth > el.clientWidth + 1,
        };
      });
    }
    await ctx.close();
    return res;
  });
}

// OVL-41 — touch: the opening tap does not focus a field; a deliberate tap right after is honoured
await safe("OVL-41 touch sheet taps", async () => {
  const res = {};
  for (const delay of [160, 250, 400]) {
    const { ctx, page } = await open({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await page.locator("[data-cal-event]:not([data-cal-event^='mock'])").first().tap({ position: { x: 20, y: 8 } });
    await panel(page).waitFor();
    if (delay === 160) {
      await page.waitForTimeout(700);
      res.focusAfterOpeningTap = await where(page);
      await page.waitForTimeout(100);
    } else await page.waitForTimeout(delay);
    const close = panel(page).getByRole("button", { name: /^(Close|Discard)$/ });
    const box = await close.boundingBox();
    if (delay !== 160) {
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(500);
      res[`tapCloseAt+${delay}ms`] = (await panel(page).count()) === 0 ? "closes" : "dropped";
    }
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await page.locator("[data-cal-event]:not([data-cal-event^='mock'])").first().tap({ position: { x: 20, y: 8 } });
    await panel(page).waitFor();
    await page.waitForTimeout(160);
    const box = await panel(page).getByRole("button", { name: /^(Close|Discard)$/ }).boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(500);
    res["tapCloseAt+160ms"] = (await panel(page).count()) === 0 ? "closes" : "dropped";
    await ctx.close();
  }
  return res;
});

// OVL-72 — an all-day event moves by date only
await safe("OVL-72 move an all-day event", async () => {
  const { ctx, page } = await open();
  const allDay = page.locator('[data-cal-event^="mock-who-is-out"], [data-cal-event^="seed-ooo"]');
  // both seeds are read-only, so make a writable all-day event first
  await lunch(page).click({ position: { x: 10, y: 6 } });
  await panel(page).getByRole("button", { name: "All day", exact: true }).click();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  const before = await page.locator('[data-cal-event^="seed-lunch"]').first().getAttribute("aria-label");
  await page.keyboard.press(`${MOD}+k`);
  await cmd(page).waitFor();
  await page.keyboard.type("move");
  await cmdItem(page, /^Move “/).click();
  const res = { previews: {}, allDaySeedCount: await allDay.count() };
  const lines = () => cmd(page).locator(".border-t.px-5").first().innerText().then((t) => t.replace(/\s+/g, " ").trim());
  for (const typed of ["3pm", "+2h", "next tuesday", "next tuesday 3pm"]) {
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.type(typed);
    await page.waitForTimeout(250);
    res.previews[typed] = await lines();
  }
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.type("3pm");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  res.enterOn3pm = {
    paletteStillOpen: await cmd(page).isVisible(),
    labelUnchanged: (await page.locator('[data-cal-event^="seed-lunch"]').first().getAttribute("aria-label")) === before,
  };
  await ctx.close();
  return res;
});

// OVL-68 / OVL-20 — small text contrast and one row height, default theme, both schemes
for (const scheme of ["light", "dark"]) {
  await safe(`OVL-68 OVL-20 panel measures (${scheme})`, async () => {
    const { ctx, page } = await open({ colorScheme: scheme }, `try{localStorage.setItem("kloq-scheme","${scheme}")}catch{}`);
    await page.locator('[data-cal-event^="seed-design"]').first().click({ position: { x: 10, y: 6 } });
    await panel(page).waitFor();
    await page.waitForTimeout(600);
    const res = await page.evaluate(() => {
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
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(d[0]) + 0.7152 * f(d[1]) + 0.0722 * f(d[2]);
      };
      const ratio = (el, bgs) => {
        const a = lum(px(bgs));
        const b = lum(px([...bgs, getComputedStyle(el).color]));
        return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
      };
      const p = document.querySelector("[data-event-panel]");
      const card = getComputedStyle(p.querySelector("[data-slot=card]")).backgroundColor;
      const initials = [...p.querySelectorAll("li span.grid.size-6")].map((el) => [
        el.textContent.trim(),
        ratio(el, ["#fff", card, getComputedStyle(el).backgroundColor]),
      ]);
      const done = [...p.querySelectorAll("button")].filter((b) => /^Done/.test(b.textContent)).pop();
      const kbd = [...done.querySelectorAll("[data-slot=kbd]")].map((el) => [
        el.textContent.trim(),
        ratio(el, ["#fff", getComputedStyle(done).backgroundColor, getComputedStyle(el).backgroundColor]),
      ]);
      const rows = [...p.querySelectorAll(".flex.items-start.gap-1")].map((row) => {
        const label = row.firstElementChild;
        const control = row.lastElementChild.querySelector("button, input, [role=radiogroup]") ?? row.lastElementChild;
        const lr = label.getBoundingClientRect();
        const cr = control.getBoundingClientRect();
        return [label.textContent.trim(), Math.round(row.getBoundingClientRect().height * 10) / 10,
          Math.round(((cr.top + cr.height / 2) - (lr.top + lr.height / 2)) * 10) / 10];
      });
      return { initials, kbdInPrimaryButton: kbd, rows_label_height_centreOffset: rows };
    });
    await ctx.close();
    return res;
  });
}

// OVL-22 — key chips: gestures are text, and off Apple platforms ⌘ / ⌥ read Ctrl / Alt
await safe("OVL-22 key hints off Apple platforms", async () => {
  const { ctx, page } = await open({}, () => {
    Object.defineProperty(Navigator.prototype, "platform", { get: () => "Win32" });
  });
  await lunch(page).click({ button: "right", position: { x: 10, y: 6 } });
  await page.getByRole("menu").waitFor();
  const chips = (sel) =>
    page.locator(sel).evaluateAll((els) => els.map((e) => `${e.getAttribute("data-slot") === "kbd" ? "[" + e.textContent.trim() + "]" : e.textContent.trim()}`));
  const res = { contextMenu: await chips("[data-slot=context-menu-popup] :is([data-slot=kbd],[data-slot=kbd-word])") };
  await page.keyboard.press("Escape");
  await page.keyboard.press("?");
  await page.getByRole("dialog", { name: /keyboard shortcuts/i }).waitFor();
  const all = await chips("[data-slot=dialog-popup] :is([data-slot=kbd],[data-slot=kbd-word])");
  res.shortcutsSheetSample = all.slice(0, 16);
  res.anyAppleGlyphLeft = all.some((t) => /[⌘⌥]/.test(t));
  res.gesturesAsChips = all.filter((t) => /^\[(drag|click|dbl-click|arrows|–)\]$/.test(t));
  await page.keyboard.press("Escape");
  const hydration = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat/i.test(m.text())) hydration.push(m.text().slice(0, 120));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("[data-cal-event]").first().waitFor();
  await page.waitForTimeout(1200);
  res.hydrationErrorsOnReload = hydration;
  await ctx.close();
  return res;
});

// OVL-33 — as a sheet, the panel leaves the event it edits in view and keeps its footer on screen
for (const [w, h] of [[768, 1024], [640, 900], [320, 640]]) {
  await safe(`OVL-33 sheet at ${w}x${h}`, async () => {
    const { ctx, page } = await open({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const scroller = page.locator('[data-craft="edge-scroll"]').first();
    const canvas = page.locator('[data-craft="intent-threshold"]').first();
    let box = await canvas.boundingBox();
    const pxPerMin = box.height / (24 * 60);
    // put 3pm in the lower half of the grid, then create there
    await scroller.evaluate((el, top) => (el.scrollTop = top), 9 * 60 * pxPerMin);
    await page.waitForTimeout(300);
    box = await canvas.boundingBox();
    const cols = Math.max(1, await page.locator("[data-cal-day-header]").count());
    const x = box.x + (box.width / cols) * 0.5;
    const y = Math.min(box.y + 15 * 60 * pxPerMin + 6, h - 60);
    await page.mouse.dblclick(x, y);
    await panel(page).waitFor();
    await page.waitForTimeout(1200);
    const res = await page.evaluate(() => {
      const p = document.querySelector("[data-event-panel]");
      const sheet = p.dataset.sheet !== undefined;
      const pr = p.getBoundingClientRect();
      const block = document.querySelector('[data-cal-event][data-selected="true"]');
      const br = block.getBoundingClientRect();
      const covered = sheet ? Math.max(0, Math.min(br.bottom, pr.bottom) - Math.max(br.top, pr.top)) : 0;
      const onScreen = (label) => {
        const b = [...p.querySelectorAll("button")].find((el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().startsWith(label));
        if (!b) return "absent";
        const r = b.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.bottom <= innerHeight && r.top >= 0 && !!top && (b.contains(top) || top.contains(b));
      };
      return {
        sheet,
        anchorCoveredPct: Math.round((covered / br.height) * 100),
        anchorAboveSheetTop: Math.round(pr.top - br.bottom),
        cardScrolls: p.querySelector("[data-slot=card]").scrollHeight > p.querySelector("[data-slot=card]").clientHeight + 1,
        footerReachable: { create: onScreen("Create event"), discard: onScreen("Discard"), del: onScreen("Delete event") },
      };
    });
    await ctx.close();
    return res;
  });
}

// OVL-63 / OVL-69 — an overruled phrase is struck through and out of the title; kinds differ by more than colour
await safe("OVL-63 OVL-69 quick add marks", async () => {
  const { ctx, page } = await open();
  await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
  await page.keyboard.press(`${MOD}+k`);
  await cmd(page).waitFor();
  await page.keyboard.type("quick add");
  await cmdItem(page, /^Quick add…/).click();
  await page.keyboard.type("Design sync tomorrow 3-4pm for 90 minutes");
  await page.waitForTimeout(400);
  const res = await cmd(page).evaluate((el) => {
    const ign = el.querySelector("[data-ignored]");
    const marks = [...el.querySelectorAll("[aria-hidden] span.underline")].map((s) => s.textContent);
    return {
      highlighted: marks,
      ignoredText: ign?.textContent ?? null,
      ignoredDecoration: ign ? getComputedStyle(ign).textDecorationLine : null,
      previewTitle: el.querySelector(".font-medium.text-sm.text-foreground")?.textContent ?? null,
      previewNote: [...el.querySelectorAll(".text-2xs")].map((n) => n.textContent.trim()).join(" | "),
    };
  });
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.type("lunch with sam@acme.com tomorrow 1pm for 45 minutes at Padella");
  await page.waitForTimeout(400);
  const styles = {};
  for (const theme of ["", "terminal", "paper"]) {
    await page.evaluate((t) => (t ? document.documentElement.setAttribute("data-kloq-theme", t) : document.documentElement.removeAttribute("data-kloq-theme")), theme);
    await page.waitForTimeout(200);
    styles[theme || "default"] = await cmd(page).evaluate((el) =>
      [...el.querySelectorAll("[aria-hidden] span.underline")].map((s) => {
        const cs = getComputedStyle(s);
        return `${s.textContent.trim().slice(0, 14)}: ${cs.textDecorationStyle} ${cs.textDecorationColor}`;
      }),
    );
  }
  res.kindStyles = styles;
  res.distinctUnderlineStyles = new Set(styles.default.map((x) => x.split(": ")[1].split(" ")[0])).size;
  // hint chips on the highlighted ⌘K row
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await ctx.close();
  return res;
});

await browser.close();
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
