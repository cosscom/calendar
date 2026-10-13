// kloq-overlays audit sweep — every floating / transient / form surface of the calendar.
//
//   ROUND=1 node screenshots/audit/_scripts/kloq-overlays.mjs
//   ONLY="dark-375"  → run one config        FLOWS="panelNew,command" → run some flows
//
// Writes PNGs + _report.json to screenshots/audit/round-$ROUND/kloq-overlays/.
// Viewport shots at 375 / 768 / 1440 in light + dark, plus 2x overlay crops at 1440
// (`-crop--<scheme>-1440.png`) so small type and focus rings are legible.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROUND = process.env.ROUND ?? "1";
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/kloq-overlays`);
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const FLOWS = process.env.FLOWS ? new Set(process.env.FLOWS.split(",")) : null;
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 3);

fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { w: 320, h: 640, dpr: 2, crop: false },
  { w: 375, h: 812, dpr: 2, crop: false },
  // the same phone and desktop with motion reduced: light only, the scheme changes nothing here
  { w: 375, h: 812, dpr: 2, crop: false, reduced: true, schemes: ["light"] },
  { w: 1440, h: 900, dpr: 1, crop: false, reduced: true, schemes: ["light"] },
  { w: 768, h: 1024, dpr: 1, crop: false },
  // 1024: the anchored panel is the only overlay whose layout depends on grid width here
  { w: 1024, h: 768, dpr: 1, crop: false, flows: ["panelNew", "panelExisting", "settings"] },
  { w: 1440, h: 900, dpr: 1, crop: false },
  { w: 1440, h: 900, dpr: 2, crop: true },
];
const SCHEMES = ["light", "dark"];

const OVERLAYS = [
  "[data-event-panel] [data-slot=card]",
  "[data-slot=popover-popup]",
  "[data-slot=menu-popup]",
  "[data-slot=dialog-popup]",
  "[data-slot=command-dialog-popup]",
  "[data-slot=context-menu-popup]",
  "[data-slot=tooltip-popup]",
  "[data-slot=select-popup]",
];

const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function runConfig(browser, vp, scheme) {
  const key = `${scheme}${vp.reduced ? "-rm" : ""}-${vp.w}${vp.crop ? "-crop" : ""}`;
  const report = { key, shots: [], failures: [], notes: [], consoleErrors: [], pageErrors: [] };

  const makeContext = async (onboarded, extra = {}) => {
    const ctx = await browser.newContext({
      viewport: { width: vp.w, height: vp.h },
      deviceScaleFactor: vp.dpr,
      colorScheme: scheme,
      reducedMotion: vp.reduced ? "reduce" : "no-preference",
      ...extra,
    });
    await ctx.addInitScript(
      ([scheme, onboarded]) => {
        try {
          localStorage.clear();
          if (onboarded) localStorage.setItem("kloq-demo-onboarded", "1");
          localStorage.setItem("kloq-scheme", scheme);
        } catch {}
        // the Next.js dev indicator is dev-only chrome; it must not count as a covering element
        document.addEventListener("DOMContentLoaded", () => {
          const s = document.createElement("style");
          s.textContent = "nextjs-portal{display:none!important}";
          document.head.appendChild(s);
        });
      },
      [scheme, onboarded],
    );
    return ctx;
  };

  let ctx = await makeContext(true);
  let page = await ctx.newPage();
  const wire = (p) => {
    p.on("pageerror", (e) => report.pageErrors.push(e.message.slice(0, 300)));
    p.on("console", (m) => {
      if (m.type() === "error") report.consoleErrors.push(m.text().slice(0, 300));
    });
  };
  wire(page);

  const panel = () => page.locator("[data-event-panel]");
  const popover = () => page.locator("[data-slot=popover-popup]").last();
  const cmd = () => page.getByRole("dialog", { name: /command menu/i });
  const settle = (ms = 450) => page.waitForTimeout(ms);

  const fresh = async () => {
    await page.goto(`${BASE}/demo`, { timeout: 90_000, waitUntil: "domcontentloaded" });
    await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 90_000 });
    await page.evaluate(() => document.fonts.ready);
    await settle(700);
  };

  const measure = () =>
    page.evaluate((selectors) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const overlays = [];
      for (const sel of selectors) {
        for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const cs = getComputedStyle(el);
          const controls = {};
          for (const c of el.querySelectorAll("button, input, select, textarea, a[href], kbd")) {
            const cr = c.getBoundingClientRect();
            if (cr.width === 0) continue;
            const ccs = getComputedStyle(c);
            const sig = [
              c.tagName.toLowerCase(),
              c.getAttribute("data-slot") ?? "raw",
              `h${Math.round(cr.height)}`,
              `fs${ccs.fontSize}`,
              `r${ccs.borderTopLeftRadius}`,
            ].join("|");
            controls[sig] = (controls[sig] ?? 0) + 1;
          }
          let small = 0;
          for (const c of el.querySelectorAll("button, a[href], [role=radio], [role=tab]")) {
            const cr = c.getBoundingClientRect();
            if (cr.width && (cr.width < 24 || cr.height < 24)) small++;
          }
          // descendants poking out of the overlay's own box, or overlapping a sibling label
          let outside = 0;
          const outsideSamples = [];
          for (const c of el.querySelectorAll("button, input, select, label, p, span, h2, h3")) {
            const cr = c.getBoundingClientRect();
            // base-ui's visually-hidden form inputs are 1px boxes, not content
            if (cr.width <= 1 || cr.height <= 1) continue;
            if (cr.right > r.right + 1 || cr.left < r.left - 1) {
              let clipped = false;
              for (let p = c.parentElement; p && p !== el; p = p.parentElement) {
                const o = getComputedStyle(p).overflowX;
                if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") {
                  clipped = true;
                  break;
                }
              }
              if (clipped) continue;
              outside++;
              if (outsideSamples.length < 3)
                outsideSamples.push((c.textContent ?? "").trim().slice(0, 24));
            }
          }
          overlays.push({
            sel,
            outside,
            outsideSamples,
            x: Math.round(r.left),
            y: Math.round(r.top),
            w: Math.round(r.width),
            h: Math.round(r.height),
            clippedX: r.left < -0.5 || r.right > vw + 0.5,
            clippedY: r.top < -0.5 || r.bottom > vh + 0.5,
            innerOverflowX: el.scrollWidth > el.clientWidth + 1,
            radius: cs.borderTopLeftRadius,
            shadow: cs.boxShadow === "none" ? "none" : cs.boxShadow.length,
            targetsUnder24: small,
            controls,
          });
        }
      }
      const a = document.activeElement;
      let focus = null;
      if (a && a !== document.body) {
        const cs = getComputedStyle(a);
        const wrap = a.closest("[data-slot=input-group],[data-slot=input-control]");
        const wcs = wrap ? getComputedStyle(wrap) : null;
        focus = {
          tag: a.tagName.toLowerCase(),
          slot: a.getAttribute("data-slot"),
          label: (a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 50),
          role: a.getAttribute("role"),
          focusVisible: a.matches(":focus-visible"),
          outline: `${cs.outlineStyle} ${cs.outlineWidth}`,
          ring: cs.boxShadow !== "none",
          wrapRing: wcs ? wcs.boxShadow !== "none" || wcs.borderColor : null,
        };
      }
      return {
        docOverflow:
          document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        overlays,
        focus,
      };
    }, OVERLAYS);

  const shot = async (name, { wait = 450 } = {}) => {
    await settle(wait);
    const m = await measure();
    const file = `${name}${vp.crop ? "-crop" : ""}--${scheme}${vp.reduced ? "-rm" : ""}-${vp.w}.png`;
    if (vp.crop) {
      if (!m.overlays.length) return;
      const pad = 28;
      const x0 = Math.max(0, Math.min(...m.overlays.map((o) => o.x)) - pad);
      const y0 = Math.max(0, Math.min(...m.overlays.map((o) => o.y)) - pad);
      const x1 = Math.min(vp.w, Math.max(...m.overlays.map((o) => o.x + o.w)) + pad);
      const y1 = Math.min(vp.h, Math.max(...m.overlays.map((o) => o.y + o.h)) + pad);
      if (x1 - x0 < 4 || y1 - y0 < 4) return;
      await page.screenshot({
        path: path.join(OUT, file),
        clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
      });
    } else {
      await page.screenshot({ path: path.join(OUT, file) });
    }
    report.shots.push({ file, ...m });
  };

  /** What actually receives a click at the centre of `locator` — records a note when it is not the target. */
  const coveredBy = async (state, locator) => {
    const hit = await locator
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!top || el.contains(top) || top.contains(el)) return null;
        return `${top.tagName.toLowerCase()}${top.className && typeof top.className === "string" ? "." + top.className.split(" ").slice(0, 4).join(".") : ""} "${(top.textContent ?? "").trim().slice(0, 30)}"`;
      })
      .catch(() => null);
    if (hit) report.notes.push({ state, target: await locator.getAttribute("aria-label").catch(() => null), coveredBy: hit });
    return hit;
  };

  const focusCal = async () => {
    await page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
  };

  const closeAll = async () => {
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(120);
    }
  };

  const openCommand = async () => {
    await focusCal();
    await page.keyboard.press(`${MOD}+k`);
    try {
      await cmd().waitFor({ state: "visible", timeout: 2500 });
    } catch {
      await page.locator("[data-cal-event]").first().click({ position: { x: 10, y: 6 } });
      await page.keyboard.press("Escape");
      await page.keyboard.press(`${MOD}+k`);
      await cmd().waitFor({ state: "visible", timeout: 5000 });
    }
    await settle(300);
  };

  const cmdItem = (re) => cmd().locator("[data-slot=command-item]").filter({ hasText: re }).first();

  const clearInput = async () => {
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(150);
  };

  const openPanel = async (idPrefix, title) => {
    const block = page.locator(`[data-cal-event^="${idPrefix}"]`).first();
    let opened = false;
    if ((await block.count()) && (await block.isVisible())) {
      await block.scrollIntoViewIfNeeded();
      await block.click({ position: { x: 10, y: 6 } });
      opened = await panel()
        .waitFor({ state: "visible", timeout: 2500 })
        .then(() => true, () => false);
    }
    if (!opened) {
      await openCommand();
      await page.keyboard.type(title);
      await page.waitForTimeout(350);
      await cmdItem(new RegExp(`^${rx(title)}`)).click();
      await panel().waitFor({ state: "visible", timeout: 6000 });
    }
    await settle(800);
  };

  /** A point over genuinely empty grid: the seeds sit on different days as the date moves. */
  const emptySlot = async () => {
    const scroller = page.locator('[data-craft="edge-scroll"]').first();
    const canvas = page.locator('[data-craft="intent-threshold"]').first();
    let box = await canvas.boundingBox();
    const pxPerMin = box.height / (24 * 60);
    await scroller.evaluate((el, top) => (el.scrollTop = top), 9.5 * 60 * pxPerMin);
    await page.waitForTimeout(250);
    box = await canvas.boundingBox();
    const cols = Math.max(1, await page.locator("[data-cal-day-header]").count());
    const order = [Math.min(1, cols - 1), ...Array.from({ length: cols }, (_, i) => i)];
    for (const hour of [11, 12, 14, 11.5, 13]) {
      for (const col of order) {
        const x = box.x + (box.width / cols) * (col + 0.5);
        const y = box.y + hour * 60 * pxPerMin + 6;
        // a 30-minute event is drawn from here: nothing may sit at either end of it
        const free = await page.evaluate(
          ([x, y0, y1]) =>
            [y0, y1].every((y) => !document.elementFromPoint(x, y)?.closest("[data-cal-event]")),
          [x, y, y + 30 * pxPerMin - 8],
        );
        if (free) return { x, y };
      }
    }
    throw new Error("no empty slot in view");
  };

  const flows = {
    async panelNew() {
      await fresh();
      const p = await emptySlot();
      await page.mouse.dblclick(p.x, p.y);
      await panel().waitFor({ state: "visible", timeout: 6000 });
      await shot("01-panel-new", { wait: 800 });

      for (const label of [
        "Add recurrence",
        "Add reminder",
        "Add location",
        "Add video call",
        "Add guests",
      ]) {
        await panel().getByRole("button", { name: label }).click();
        await page.waitForTimeout(220);
      }
      await shot("02-panel-new-all-rows");

      await panel().getByLabel("Event title").fill("Planning sync");
      await panel().getByLabel("Location").fill("Room 4 — Blackfriars");
      await panel().getByLabel("Video call link").fill("https://meet.google.com/abc-defg-hij");
      await panel()
        .getByLabel("Event description")
        .fill("Agenda: review the drag engine.\nBring the settle-spring traces.");
      const guest = panel().getByLabel("Add guest by email");
      await guest.fill("ryan@example.com");
      await page.keyboard.press("Enter");
      await guest.fill("mo@example.com");
      await page.keyboard.press("Enter");
      await shot("03-panel-new-filled");

      await coveredBy("03-panel-new-filled", panel().getByRole("button", { name: "Delete event" }));
      const exportBtn = panel().getByRole("button", { name: "Export .ics" });
      const covered = await coveredBy("03-panel-new-filled", exportBtn);
      await exportBtn.hover({ timeout: 4000, force: !!covered }).catch(() => {});
      await shot("04-panel-tooltip-export", { wait: 900 });
      await page.mouse.move(2, 2);

      await guest.fill("not-an-email");
      await page.keyboard.press("Enter");
      await shot("05-panel-guest-invalid");
      await guest.fill("");

      await panel().getByRole("button", { name: "All day", exact: true }).click();
      await shot("06-panel-allday-editable", { wait: 700 });
    },

    async panelExisting() {
      await fresh();
      await openPanel("seed-design", "Design review");
      await shot("07-panel-existing-guests-reminders");

      const row = panel().locator("li").first();
      await row.hover().catch(() => {});
      await shot("08-panel-attendee-row-hover");
      await page.mouse.move(2, 2);

      await panel().getByRole("button", { name: /^Calendar —/ }).click();
      await shot("09-panel-calendar-popover");
      await page.keyboard.press("Escape");
      await settle(250);

      await panel().getByRole("button", { name: /^Reminders —/ }).click();
      await shot("10-panel-reminder-popover");
      await page.getByLabel("Custom reminder amount").fill("45");
      await shot("11-panel-reminder-custom-amount");
      await page.keyboard.press("Escape");
      await settle(250);

      await panel().getByRole("button", { name: /^Change time/ }).click();
      await shot("12-panel-time-edit");
      await page.keyboard.type("zzz");
      await page.keyboard.press("Enter");
      await shot("13-panel-time-edit-invalid");
      await page.keyboard.press("Escape");
    },

    async panelRecurring() {
      await fresh();
      await openPanel("seed-standup", "Standup");
      await shot("14-panel-recurring");

      await panel().getByRole("button", { name: /^Recurrence —/ }).click();
      await shot("15-rrule-presets-recurring");
      await page.keyboard.press("Escape");
      await settle(250);

      await panel().getByRole("button", { name: "Change…" }).click();
      await page.getByRole("radio", { name: /this event/i }).waitFor({ timeout: 5000 });
      await shot("16-scope-edit");
      await page.getByRole("radio", { name: /all events/i }).click();
      await shot("17-scope-edit-all-selected");
      await page.keyboard.press("ArrowUp");
      await shot("18-scope-edit-radio-focus");
      await page.keyboard.press("Tab");
      await shot("19-scope-edit-cancel-focus");
      await page.keyboard.press("Escape");
    },

    async rrule() {
      await fresh();
      await openPanel("seed-deep", "Deep work");
      await panel().getByRole("button", { name: "Add recurrence" }).click();
      await settle(300);
      const trigger = panel().getByRole("button", { name: /^Recurrence —/ });
      await trigger.click();
      const menuUp = () =>
        page.getByRole("menu").waitFor({ state: "visible", timeout: 1500 }).then(() => true, () => false);
      if (!(await menuUp())) {
        await trigger.click();
        await menuUp();
      }
      await shot("20-rrule-presets-none");
      await page.getByRole("menuitem", { name: /custom/i }).click();
      await shot("21-rrule-custom-weekly");
      const unit = page.getByRole("radiogroup", { name: "Repeat unit" }).getByRole("radio");
      await unit.nth(0).click();
      await shot("22-rrule-custom-daily");
      await unit.nth(2).click();
      await shot("23-rrule-custom-monthly");
      await unit.nth(3).click();
      await shot("24-rrule-custom-yearly");
      await unit.nth(1).click();
      const ends = page.getByRole("radiogroup", { name: "Ends" });
      await ends.getByRole("radio", { name: "On date" }).click();
      await shot("25-rrule-ends-on-date");
      await ends.getByRole("radio", { name: "After" }).click();
      await shot("26-rrule-ends-after");
      await page.getByLabel("Repeat interval").focus();
      await shot("27-rrule-focus-interval");
      await page.keyboard.press("Tab");
      await shot("28-rrule-focus-segment");
      await page.keyboard.press("Tab");
      await shot("29-rrule-focus-weekday");
      await page.keyboard.press("Escape");
    },

    async panelVariants() {
      await fresh();
      await openPanel("seed-ooo", "OOO — Croatia");
      await shot("30-panel-readonly-allday-custom-rule");
      await closeAll();
      await openPanel("seed-interview", "Interview — staff eng");
      await shot("31-panel-conflict-location-reminders");
      await closeAll();
      await openPanel("mock-holiday", "Bank holiday");
      await shot("32-panel-readonly-feed");
    },

    async panelFocus() {
      await fresh();
      await openPanel("seed-lunch", "Lunch with Sam");
      await panel().getByLabel("Event title").focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await shot("33-focus-panel-t00-title");
      for (let i = 1; i <= 12; i++) {
        await page.keyboard.press("Tab");
        if (!(await panel().isVisible())) break;
        await shot(`33-focus-panel-t${String(i).padStart(2, "0")}`, { wait: 200 });
      }
    },

    async contextMenus() {
      await fresh();
      const ev = page.locator('[data-cal-event^="seed-standup"]').first();
      const anyEv = (await ev.count()) ? ev : page.locator("[data-cal-event]").first();
      await anyEv.scrollIntoViewIfNeeded();
      await anyEv.click({ button: "right", position: { x: 10, y: 6 } });
      await page.getByRole("menu").waitFor({ timeout: 5000 });
      await shot("34-ctx-event");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await shot("35-ctx-event-keyboard-highlight", { wait: 200 });
      await page.locator("[data-slot=context-menu-popup] [data-color-swatch]").nth(2).hover();
      await shot("36-ctx-event-colour-preview", { wait: 250 });
      await page.keyboard.press("End");
      await shot("37-ctx-event-delete-highlight", { wait: 200 });
      await closeAll();

      const p = await emptySlot();
      await page.mouse.click(p.x, p.y, { button: "right" });
      await page.getByRole("menu").waitFor({ timeout: 5000 });
      await shot("38-ctx-slot");
      await closeAll();

      const lane = page.locator("[data-cal-lane]").first();
      if (await lane.count()) {
        const lb = await lane.boundingBox();
        if (lb) {
          await page.mouse.click(lb.x + lb.width - 12, lb.y + lb.height - 5, { button: "right" });
          if (await page.getByRole("menu").isVisible().catch(() => false)) {
            await shot("39-ctx-slot-allday");
          }
          await closeAll();
        }
      }

      const first = page.locator("[data-cal-event]:not([data-cal-event^='mock'])").first();
      await first.scrollIntoViewIfNeeded();
      await first.click({ position: { x: 10, y: 6 } });
      await page.keyboard.press("Escape");
      await page.keyboard.press(`${MOD}+a`);
      await settle(300);
      await first.click({ button: "right", position: { x: 10, y: 6 } });
      await page.getByRole("menu").waitFor({ timeout: 5000 });
      await shot("40-ctx-multi-selection");
      await closeAll();

      const ro = page.locator('[data-cal-event^="mock-"], [data-cal-event^="seed-ooo"]').first();
      if (await ro.count()) {
        await ro.click({ button: "right", position: { x: 10, y: 6 } });
        await page.getByRole("menu").waitFor({ timeout: 5000 });
        await shot("41-ctx-event-readonly");
        await closeAll();
      }
    },

    async command() {
      await fresh();
      await openCommand();
      await shot("42-cmd-empty");
      await page.keyboard.type("standup");
      await shot("43-cmd-query-events");
      await clearInput();
      await page.keyboard.type("zzqqxx");
      await shot("44-cmd-query-no-command-match");
      await clearInput();
      await page.keyboard.type("view");
      await shot("45-cmd-query-view-checked");
      await clearInput();

      await page.keyboard.type("set theme");
      await cmdItem(/^Set theme/).click();
      await shot("46-cmd-theme-picker");
      await page.keyboard.type("zzqqxx");
      await shot("47-cmd-theme-no-results");
      await page.keyboard.press("Escape");
      await settle(250);

      await page.keyboard.type("go to date");
      await cmdItem(/^Go to date/).click();
      await shot("48-cmd-date-picker");
      await page.keyboard.type("next friday");
      await shot("49-cmd-date-parsed");
      await page.keyboard.press("Escape");
      await settle(250);

      await page.keyboard.type("quick add");
      await cmdItem(/^Quick add…/).click();
      await shot("50-cmd-quickadd-empty");
      await page.keyboard.type(
        "lunch with sam@acme.com tomorrow 1pm for 45 minutes at Padella",
      );
      await shot("51-cmd-quickadd-parsed");
      await page.keyboard.press("Shift+Tab");
      await shot("52-cmd-quickadd-back-focus", { wait: 200 });
      await closeAll();

      // a length beside a range is read and overruled: struck through, out of the title
      await openCommand();
      await page.keyboard.type("quick add");
      await cmdItem(/^Quick add…/).click();
      await page.keyboard.type("Design sync tomorrow 3-4pm for 90 minutes");
      await shot("77-cmd-quickadd-ignored-length");
      if (vp.w === 1440 && !vp.reduced) {
        // the five kinds must stay apart where a theme gives two of them one colour
        for (const theme of ["terminal", "paper"]) {
          await page.evaluate((t) => document.documentElement.setAttribute("data-kloq-theme", t), theme);
          await page.keyboard.press(`${MOD}+a`);
          await page.keyboard.type("lunch with sam@acme.com tomorrow 1pm for 45 minutes at Padella");
          await shot(`78-cmd-quickadd-theme-${theme}`);
        }
        await page.evaluate(() => document.documentElement.removeAttribute("data-kloq-theme"));
      }
      await closeAll();

      const ev = page.locator('[data-cal-event^="seed-standup"]').first();
      await ev.scrollIntoViewIfNeeded();
      await ev.click({ position: { x: 10, y: 6 } });
      await page.keyboard.press("Escape");
      await page.keyboard.press(`${MOD}+k`);
      await cmd().waitFor({ state: "visible", timeout: 5000 });
      await page.keyboard.type("move");
      await cmdItem(/^Move “/).click();
      await shot("53-cmd-move-to-empty");
      await page.keyboard.type("next tuesday 3pm");
      await shot("54-cmd-move-to-parsed");
      await closeAll();

      // a read-only event must not be offered "Move … to…"
      const ro = page.locator('[data-cal-event^="mock-holiday"], [data-cal-event^="seed-ooo"]').first();
      if (await ro.count()) {
        await ro.click({ position: { x: 10, y: 6 } });
        await page.keyboard.press("Escape");
        await page.keyboard.press(`${MOD}+k`);
        await cmd().waitFor({ state: "visible", timeout: 5000 });
        await page.keyboard.type("move");
        if (await cmdItem(/^Move “/).count())
          report.notes.push({ state: "76-cmd-readonly-no-move", layout: "Move to… offered for a read-only event" });
        await shot("76-cmd-readonly-no-move");
        await closeAll();
      }
    },

    async settings() {
      await fresh();
      await openCommand();
      await page.keyboard.type("open settings");
      await cmdItem(/^Open settings/).click();
      const dlg = page.locator('[data-craft="settings-dialog"]');
      await dlg.waitFor({ state: "visible", timeout: 6000 });
      /** Label/control collisions and controls that run past the pane, per settings row. */
      const rowCheck = async (state) => {
        const bad = await dlg.evaluate((el) => {
          const pane = el.querySelector("[role=tabpanel]:not([hidden]), [role=region]");
          const pr = pane.getBoundingClientRect();
          const out = [];
          for (const row of pane.querySelectorAll(".justify-between, .sm\\:justify-between")) {
            const [label, control] = row.children;
            if (!label || !control) continue;
            const lr = label.getBoundingClientRect();
            const cr = control.getBoundingClientRect();
            const name = (label.textContent ?? "").trim().slice(0, 24);
            const stacked = cr.top >= lr.bottom - 1 || lr.top >= cr.bottom - 1;
            if (!stacked && cr.left < lr.right - 1 && lr.width > 0)
              out.push(`${name}: control overlaps label by ${Math.round(lr.right - cr.left)}px`);
            if (cr.right > pr.right + 1)
              out.push(`${name}: control runs ${Math.round(cr.right - pr.right)}px past the pane`);
            if (lr.width < 80) out.push(`${name}: label squeezed to ${Math.round(lr.width)}px`);
          }
          return out;
        });
        for (const b of bad) report.notes.push({ state, layout: b });
      };
      const tabbed = (await dlg.getByRole("tab").count()) > 0;
      const section = async (name) => {
        if (tabbed) return dlg.getByRole("tab", { name }).click();
        await dlg.getByRole("combobox", { name: "Settings section" }).click();
        await page.getByRole("option", { name, exact: true }).click();
      };
      await shot("55-settings-general");
      await rowCheck("55-settings-general");
      if (!tabbed) {
        await dlg.getByRole("combobox", { name: "Settings section" }).click();
        await shot("55b-settings-section-select-open");
        await page.keyboard.press("Escape");
        await settle(250);
      }
      await section("Calendar accounts");
      await shot("56-settings-accounts");
      await section("Conferencing");
      await shot("57-settings-conferencing");
      await rowCheck("57-settings-conferencing");
      await section("Notifications");
      await shot("58-settings-notifications");
      await rowCheck("58-settings-notifications");
      if (tabbed) {
        await dlg.getByRole("tab", { name: "Notifications" }).focus();
        await page.keyboard.press("ArrowUp");
        await shot("59-settings-tab-keyboard-focus", { wait: 250 });
        await page.keyboard.press("Tab");
        await shot("60-settings-first-control-focus", { wait: 250 });
      }
      await closeAll();
    },

    async shortcuts() {
      await fresh();
      await focusCal();
      await page.keyboard.press("?");
      const dlg = page.getByRole("dialog", { name: /keyboard shortcuts/i });
      const ok = await dlg.waitFor({ state: "visible", timeout: 2500 }).then(() => true, () => false);
      if (!ok) {
        await openCommand();
        await page.keyboard.type("keyboard shortcuts");
        await cmdItem(/^Keyboard shortcuts/).click();
        await dlg.waitFor({ state: "visible", timeout: 6000 });
      }
      await shot("61-shortcuts-top");
      await dlg
        .locator("[data-slot=scroll-area-viewport]")
        .first()
        .evaluate((el) => (el.scrollTop = el.scrollHeight))
        .catch(() => {});
      await shot("62-shortcuts-bottom");
      await page.keyboard.press("Tab");
      await shot("63-shortcuts-close-focus", { wait: 200 });
      await closeAll();
    },

    async scopeDelete() {
      await fresh();
      const blocks = page.locator('[data-cal-event^="seed-standup"]');
      if (!(await blocks.count())) throw new Error("no standup block in view");
      await blocks.first().scrollIntoViewIfNeeded();
      await blocks.first().click({ button: "right", position: { x: 10, y: 6 } });
      await page.getByRole("menu").getByRole("menuitem", { name: /delete/i }).click();
      await page.getByRole("radio", { name: /this event/i }).waitFor({ timeout: 5000 });
      await shot("64-scope-delete");
      await page.getByRole("radio", { name: /all events/i }).click();
      await shot("65-scope-delete-all-selected");
      await page.keyboard.press("Escape");
      await settle(500);

      if ((await blocks.count()) >= 3) {
        const a = await blocks.nth(2).boundingBox();
        const b = await blocks.nth(0).boundingBox();
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
        await page.mouse.down();
        for (let i = 1; i <= 8; i++) {
          await page.mouse.move(
            a.x + a.width / 2 + ((b.x - a.x) * i) / 8,
            a.y + a.height / 2 + ((b.y - a.y) * i) / 8,
          );
        }
        await page.mouse.up();
        await page.getByRole("radio", { name: /this event/i }).waitFor({ timeout: 5000 });
        await shot("66-scope-edit-after-drag");
        await page.keyboard.press("Escape");
      }
    },

    async onboarding() {
      await ctx.close();
      ctx = await makeContext(false);
      page = await ctx.newPage();
      wire(page);
      await page.goto(`${BASE}/demo`, { timeout: 90_000, waitUntil: "domcontentloaded" });
      const dlg = page.getByRole("dialog");
      await dlg.getByText("Welcome to kloq").waitFor({ state: "visible", timeout: 90_000 });
      await page.evaluate(() => document.fonts.ready);
      await shot("67-onboarding-1-welcome", { wait: 800 });
      await dlg.getByRole("button", { name: "Next" }).click();
      await shot("68-onboarding-2-week");
      await page.keyboard.press("Tab");
      await shot("69-onboarding-2-focus", { wait: 200 });
      await dlg.getByRole("button", { name: "Next" }).click();
      await shot("70-onboarding-3-zones");
      await dlg.locator("[data-slot=select-trigger]").first().click();
      await shot("71-onboarding-3-zone-select-open");
      await page.keyboard.press("Escape");
      await settle(300);
      await dlg.getByRole("button", { name: "Next" }).click();
      await shot("72-onboarding-4-craft");
    },

    async touch() {
      await ctx.close();
      ctx = await makeContext(true, { hasTouch: true, isMobile: true });
      page = await ctx.newPage();
      wire(page);
      await fresh();
      const ev = page.locator("[data-cal-event]:not([data-cal-event^='mock'])").first();
      await ev.tap({ position: { x: 20, y: 8 } });
      await panel().waitFor({ state: "visible", timeout: 6000 });
      await shot("73-touch-panel-recurring", { wait: 800 });
      await coveredBy("73-touch-panel-recurring", panel().getByRole("button", { name: "Delete event" }));
      await coveredBy("73-touch-panel-recurring", panel().getByRole("button", { name: "Export .ics" }));
      await panel().getByRole("button", { name: /^Reminders —/ }).tap();
      await shot("74-touch-reminder-popover");
      await page.keyboard.press("Escape");
      await settle(300);
      await panel().getByRole("button", { name: /^Recurrence —/ }).tap();
      await shot("75-touch-rrule-presets");
    },
  };

  for (const [name, flow] of Object.entries(flows)) {
    if (FLOWS && !FLOWS.has(name)) continue;
    if (vp.flows && !vp.flows.includes(name)) continue;
    if (name === "touch" && (vp.w > 375 || vp.crop || vp.reduced)) continue;
    try {
      await flow();
    } catch (e) {
      report.failures.push({ flow: name, error: String(e?.message ?? e).split("\n")[0].slice(0, 400) });
      await page
        .screenshot({ path: path.join(OUT, `_fail-${name}--${key}.png`) })
        .catch(() => {});
    }
  }

  await ctx.close();
  report.consoleErrors = [...new Set(report.consoleErrors)];
  report.pageErrors = [...new Set(report.pageErrors)];
  console.log(
    `${key.padEnd(16)} shots=${report.shots.length} failures=${report.failures.length}` +
      ` consoleErrors=${report.consoleErrors.length} pageErrors=${report.pageErrors.length}`,
  );
  for (const f of report.failures) console.log(`   FAIL ${f.flow}: ${f.error}`);
  return report;
}

const browser = await chromium.launch();
const jobs = [];
for (const vp of VIEWPORTS)
  for (const scheme of vp.schemes ?? SCHEMES) {
    const key = `${scheme}${vp.reduced ? "-rm" : ""}-${vp.w}${vp.crop ? "-crop" : ""}`;
    if (ONLY && !ONLY.test(key)) continue;
    jobs.push(() => runConfig(browser, vp, scheme));
  }

const reports = [];
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      reports.push(await job());
    }
  }),
);
await browser.close();

reports.sort((a, b) => a.key.localeCompare(b.key));
const reportPath = path.join(OUT, "_report.json");
let merged = reports;
if ((ONLY || FLOWS) && fs.existsSync(reportPath)) {
  // partial run: merge into the previous report by config key + file
  const prev = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  const byKey = new Map(prev.map((r) => [r.key, r]));
  for (const r of reports) {
    const old = byKey.get(r.key);
    if (!old) {
      byKey.set(r.key, r);
      continue;
    }
    const files = new Map(old.shots.map((s) => [s.file, s]));
    for (const s of r.shots) files.set(s.file, s);
    const ran = new Set(FLOWS ?? []);
    byKey.set(r.key, {
      ...old,
      notes: [...(old.notes ?? []), ...(r.notes ?? [])].filter(
        (n, i, a) => a.findIndex((m) => JSON.stringify(m) === JSON.stringify(n)) === i,
      ),
      shots: [...files.values()].sort((a, b) => a.file.localeCompare(b.file)),
      failures: [...old.failures.filter((f) => FLOWS && !ran.has(f.flow)), ...r.failures],
      consoleErrors: [...new Set([...old.consoleErrors, ...r.consoleErrors])],
      pageErrors: [...new Set([...old.pageErrors, ...r.pageErrors])],
    });
  }
  merged = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
}
fs.writeFileSync(reportPath, JSON.stringify(merged, null, 1));

const problems = [];
for (const r of merged)
  for (const s of r.shots) {
    if (s.docOverflow) problems.push(`${s.file}: document overflows horizontally`);
    for (const o of s.overlays) {
      if (o.clippedX || o.clippedY)
        problems.push(
          `${s.file}: ${o.sel} clipped (${o.x},${o.y} ${o.w}x${o.h})${o.clippedX ? " X" : ""}${o.clippedY ? " Y" : ""}`,
        );
      if (o.innerOverflowX) problems.push(`${s.file}: ${o.sel} scrolls horizontally inside`);
      if (o.outside)
        problems.push(
          `${s.file}: ${o.sel} has ${o.outside} descendants outside its box (${o.outsideSamples.join(" | ")})`,
        );
    }
  }
for (const r of merged)
  for (const n of r.notes ?? [])
    problems.push(
      `${r.key} ${n.state}: ${n.layout ?? `${n.target} is covered by ${n.coveredBy}`}`,
    );
fs.writeFileSync(path.join(OUT, "_problems.txt"), problems.join("\n") + "\n");
console.log(`\n${problems.length} clipping/overflow problems → _problems.txt`);
console.log(`screenshots: ${fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).length}`);
