// Audit sweep for area `kloq-timeline-design`: the resource timeline and design mode.
//
//   ROUND=1 node screenshots/audit/_scripts/kloq-timeline-design.mjs
//   → screenshots/audit/round-$ROUND/kloq-timeline-design/*.png + _meta.json
//
// Optional: ONLY=light-1440 (comma list) to re-run a subset of scheme-width combos.
// MOTION=reduce runs with prefers-reduced-motion and tags shots `--<scheme>-<width>-reduced`.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROUND = process.env.ROUND ?? "1";
const AREA = "kloq-timeline-design";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, `../round-${ROUND}/${AREA}`);
fs.mkdirSync(OUT, { recursive: true });

const SCHEMES = ["light", "dark"];
const REDUCED = process.env.MOTION === "reduce";
const WIDTHS = [
  { w: 320, h: 640 },
  { w: 375, h: 812 },
  { w: 768, h: 1024 },
  { w: 1440, h: 900 },
];
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const PANEL_KEY = "kloq-design-panel";

const meta = {};

const browser = await chromium.launch();

async function combo(scheme, { w, h }) {
  const tag = `${scheme}-${w}${REDUCED ? "-reduced" : ""}`;
  const m = (meta[tag] = { errors: [], console: [], overflow: {}, measures: {}, failedSteps: [] });
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    colorScheme: scheme,
    reducedMotion: REDUCED ? "reduce" : "no-preference",
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-demo-onboarded", "1");
      localStorage.setItem("kloq-scheme", s);
      // the design-panel state for the next load is parked in sessionStorage by `demoWith`
      const dm = sessionStorage.getItem("__audit_dm");
      if (dm !== null) {
        if (dm === "null") localStorage.removeItem("kloq-design-panel");
        else localStorage.setItem("kloq-design-panel", dm);
        localStorage.removeItem("kloq-theme");
      }
    } catch {}
    window.__raf = 0;
    const o = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      window.__raf++;
      return o(cb);
    };
  }, scheme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  let where = "";
  page.on("pageerror", (e) => m.errors.push(`${where}: ${e.message.slice(0, 300)}`));
  page.on("console", (c) => {
    if (c.type() === "error") m.console.push(`${where}: ${c.text().slice(0, 300)}`);
  });

  const file = (name) => `${OUT}/${name}--${tag}.png`;
  const shot = (name, opts = {}) => page.screenshot({ path: file(name), ...opts });
  const elShot = async (name, locator) => {
    await locator.screenshot({ path: file(name) });
  };
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      m.failedSteps.push(`${name}: ${String(e.message).split("\n")[0].slice(0, 200)}`);
    }
  };
  const settleFonts = async () => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(350);
  };
  const overflow = async (key) => {
    m.overflow[key] = await page.evaluate(() => {
      const d = document.documentElement;
      return { scrollWidth: d.scrollWidth, clientWidth: d.clientWidth, overflows: d.scrollWidth > d.clientWidth + 1 };
    });
  };
  // SSR paints bars long before the dev server has shipped the chunks: wait for React to own the node
  const hydrated = (sel) =>
    page
      .waitForFunction(
        (sel) => {
          const el = document.querySelector(sel);
          return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps") || k.startsWith("__reactFiber"));
        },
        sel,
        { timeout: 90000 },
      )
      .catch(() => m.failedSteps.push(`hydration wait timed out: ${sel}`));
  const go = async (url, waitFor) => {
    where = url;
    await page.goto(`${BASE}${url}`, { timeout: 120000, waitUntil: "load" });
    if (waitFor) {
      await page.locator(waitFor).first().waitFor({ state: "visible", timeout: 60000 });
      if (waitFor.includes("data-")) await hydrated(waitFor);
    }
    await settleFonts();
  };
  const center = async (sel = '[data-slot="timeline"]') => {
    await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(150);
  };
  const box = async (locator) => (await locator.first().boundingBox());
  const kloqRoot = () => page.locator('[data-slot="timeline"]').first().locator("xpath=ancestor::*[@data-kloq-root][1]");
  const closePanels = async () => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
  };

  /* ───────────────────────── timeline: room-booking ───────────────────────── */

  const tl = page.locator('[data-slot="timeline"]').first();
  const scroller = tl.locator("> div.overflow-auto").first();

  await step("room-booking", async () => {
    await go("/docs/examples/room-booking", "[data-cal-event]");
    await center();
    await overflow("room-booking");
    await shot("01-timeline-room-default");
    await step("01b crop", async () => elShot("01b-timeline-room-default-crop", tl));

    // geometry facts used by findings
    m.measures.roomBooking = await page.evaluate(() => {
      const t = document.querySelector('[data-slot="timeline"]');
      const sc = t.querySelector(":scope > div.overflow-auto");
      const header = t.querySelector('[data-slot="timeline-header"]');
      const gutter = t.querySelector('[data-slot="resource-gutter"]');
      const firstBar = t.querySelector("[data-cal-event]");
      const cs = (el) => (el ? getComputedStyle(el) : null);
      const hdrLabel = header.querySelector("span");
      return {
        scrollerClientW: sc.clientWidth,
        scrollerScrollW: sc.scrollWidth,
        scrollerClientH: sc.clientHeight,
        scrollerScrollH: sc.scrollHeight,
        headerClientW: header.clientWidth,
        headerScrollW: header.scrollWidth,
        headerParentOverflow: cs(header.parentElement).overflow,
        gutterW: gutter.getBoundingClientRect().width,
        trackVisibleW: sc.clientWidth - gutter.getBoundingClientRect().width,
        rows: t.querySelectorAll('[data-slot="timeline-row"]').length,
        bars: t.querySelectorAll("[data-cal-event]").length,
        tickNodes: t.querySelectorAll('[data-slot="timeline-row"] > div[aria-hidden].border-l, .tl-slot-lines > div').length,
        domNodes: t.querySelectorAll("*").length,
        rowStyleWidth: t.querySelector('[data-slot="timeline-row"]').style.width,
        rowActualWidth: Math.round(t.querySelector('[data-slot="timeline-row"]').getBoundingClientRect().width),
        canvasWidth: Math.round(t.querySelector('[data-slot="timeline-canvas"]').getBoundingClientRect().width),
        headerLabelWhiteSpace: hdrLabel ? cs(hdrLabel).whiteSpace : null,
        headerLabelFont: hdrLabel ? `${cs(hdrLabel).fontSize}/${cs(hdrLabel).fontWeight}/${cs(hdrLabel).fontFamily.split(",")[0]}` : null,
        gutterLabelFont: (() => {
          const s = gutter.querySelector("span");
          return `${cs(s).fontSize}/${cs(s).fontWeight}/${cs(s).fontFamily.split(",")[0]}`;
        })(),
        barRadius: cs(firstBar).borderRadius,
        barHeight: firstBar.getBoundingClientRect().height,
        barTitleFont: (() => {
          const s = firstBar.querySelector("div > span");
          return `${cs(s).fontSize}/${cs(s).fontWeight}`;
        })(),
        gridRoleChildren: [...t.querySelectorAll('[role="row"] > *')].slice(0, 2).map((el) => el.getAttribute("role")),
        canvasRole: t.querySelector('[data-slot="timeline-canvas"]').getAttribute("role"),
        laneGroups: [...t.querySelectorAll('[data-slot="timeline-lane"]')].map((el) => `${el.getAttribute("role")}:${el.getAttribute("aria-label")}`),
        focusables: t.querySelectorAll('[tabindex="0"]').length,
        nowLine: (() => {
          const dot = t.querySelector('[data-slot="timeline-now"] .rounded-full, [data-slot="timeline-canvas"] .bg-red-500.rounded-full');
          if (!dot) return null;
          const sc = t.querySelector(":scope > div.overflow-auto");
          return { dotTop: Math.round(dot.getBoundingClientRect().top), scrollerTop: Math.round(sc.getBoundingClientRect().top), dotClippedPx: Math.max(0, Math.round(sc.getBoundingClientRect().top - dot.getBoundingClientRect().top)) };
        })(),
      };
    });

    // 02 scrolled: does the tick header follow the grid?
    await step("02 scrolled", async () => {
      const before = await page.evaluate(() => {
        const t = document.querySelector('[data-slot="timeline"]');
        const lab = t.querySelector('[data-slot="timeline-header"] span');
        const bar = t.querySelector("[data-cal-event]");
        return { label: lab.getBoundingClientRect().left, bar: bar.getBoundingClientRect().left };
      });
      await scroller.evaluate((el) => (el.scrollLeft = Math.min(240, el.scrollWidth - el.clientWidth)));
      await page.waitForTimeout(200);
      const after = await page.evaluate(() => {
        const t = document.querySelector('[data-slot="timeline"]');
        const sc = t.querySelector(":scope > div.overflow-auto");
        const lab = t.querySelector('[data-slot="timeline-header"] span');
        const bar = t.querySelector("[data-cal-event]");
        return { label: lab.getBoundingClientRect().left, bar: bar.getBoundingClientRect().left, scrollLeft: sc.scrollLeft };
      });
      m.measures.headerSync = {
        scrolledBy: after.scrollLeft,
        barMovedBy: Math.round(before.bar - after.bar),
        headerLabelMovedBy: Math.round(before.label - after.label),
        headerFollowsGrid: Math.abs(before.label - after.label - (before.bar - after.bar)) < 2,
      };
      await shot("02-timeline-room-scrolled-x");
      await scroller.evaluate((el) => (el.scrollLeft = el.scrollWidth));
      await page.waitForTimeout(200);
      await shot("02b-timeline-room-scrolled-end");
      // past the canvas's own (un-grown) width: do create gestures still land on a row?
      await step("02d dead zone", async () => {
        const sb = await box(scroller);
        const gb = await page.locator('[data-slot="resource-gutter"]').last().boundingBox();
        const x = sb.x + sb.width - 30;
        const y = gb.y + gb.height * 0.7;
        const hit = await page.evaluate(([x, y]) => {
          const el = document.elementFromPoint(x, y);
          return { inRow: !!el?.closest('[data-slot="timeline-row"]'), inCanvas: !!el?.closest('[data-slot="timeline-canvas"]') };
        }, [x, y]);
        const before = await page.locator("[data-cal-event]").count();
        await page.mouse.dblclick(x, y);
        await page.waitForTimeout(500);
        const created = (await page.locator("[data-cal-event]").count()) - before;
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
        await page.mouse.click(x, y, { button: "right" });
        await page.waitForTimeout(400);
        const menu = await page.locator('[data-slot="context-menu-popup"]').count();
        await page.keyboard.press("Escape");
        m.measures.trackEndHitTest = { ...hit, dblclickCreated: created, slotMenuOpened: menu > 0 };
      });
      await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await page.waitForTimeout(200);
      await shot("02c-timeline-room-scrolled-xy-end");
      await scroller.evaluate((el) => {
        el.scrollLeft = 0;
        el.scrollTop = 0;
      });
      await page.waitForTimeout(200);
    });

    // pick a bar that is on-screen
    const visibleBar = async () => {
      const bars = page.locator("[data-cal-event]");
      const n = await bars.count();
      const sb = await box(scroller);
      for (let i = 0; i < n; i++) {
        const b = await bars.nth(i).boundingBox();
        if (b && b.x > sb.x + 165 && b.x + Math.min(b.width, 60) < sb.x + sb.width - 4 && b.y > 0 && b.y + b.height < h) return { loc: bars.nth(i), b };
      }
      return null;
    };

    await step("03 hover", async () => {
      const v = await visibleBar();
      if (!v) throw new Error("no on-screen bar");
      await page.mouse.move(v.b.x + Math.min(v.b.width / 2, 40), v.b.y + v.b.height / 2);
      await page.waitForTimeout(300);
      await shot("03-timeline-block-hover");
      await page.mouse.move(2, 2);
    });

    await step("04 focus-visible", async () => {
      await page.locator('[data-slot="resource-gutter"]').first().click();
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        const on = await page.evaluate(() => document.activeElement?.hasAttribute("data-cal-event"));
        if (on) break;
      }
      m.measures.focusRing = await page.evaluate(() => {
        const a = document.activeElement;
        const cs = getComputedStyle(a);
        return { onBar: a.hasAttribute("data-cal-event"), boxShadow: cs.boxShadow.slice(0, 120), outline: cs.outlineStyle };
      });
      await page.waitForTimeout(250);
      await shot("04-timeline-block-focus-visible");
      // arrow keys: is there keyboard movement between bars / rows?
      const idBefore = await page.evaluate(() => document.activeElement?.getAttribute("data-cal-event"));
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(150);
      const idDown = await page.evaluate(() => document.activeElement?.getAttribute("data-cal-event"));
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(150);
      const idRight = await page.evaluate(() => document.activeElement?.getAttribute("data-cal-event"));
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(150);
      const idLeft = await page.evaluate(() => document.activeElement?.getAttribute("data-cal-event"));
      m.measures.keyboardNav = { idBefore, idDown, idRight, idLeft };
      await page.keyboard.press("Escape");
    });

    await step("05 selected", async () => {
      await go("/docs/examples/room-booking", "[data-cal-event]");
      await center();
      const v = await visibleBar();
      if (!v) throw new Error("no on-screen bar");
      await page.mouse.click(v.b.x + Math.min(v.b.width / 2, 40), v.b.y + v.b.height / 2);
      await page.waitForTimeout(700);
      await shot("05-timeline-block-selected-panel");
      m.measures.selectedRing = await page.evaluate(() => {
        const el = document.querySelector("[data-cal-event][data-selected]");
        return el ? getComputedStyle(el).boxShadow.slice(0, 160) : null;
      });
      await closePanels();
    });

    await step("06 drag move", async () => {
      await go("/docs/examples/room-booking", "[data-cal-event]");
      await center();
      const v = await visibleBar();
      if (!v) throw new Error("no on-screen bar");
      const sx = v.b.x + Math.min(v.b.width / 2, 40);
      const sy = v.b.y + v.b.height / 2;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(sx + (60 * i) / 8, sy + (95 * i) / 8);
        await page.waitForTimeout(24);
      }
      await page.waitForTimeout(250);
      await shot("06-timeline-drag-move-in-progress");
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await page.waitForTimeout(400);
    });

    await step("07 drag create", async () => {
      const rows = page.locator('[data-slot="timeline-row"]');
      const rb = await rows.last().boundingBox();
      const sb = await box(scroller);
      const sx = Math.max(rb.x, sb.x + 170) + 12;
      const sy = rb.y + rb.height * 0.75;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      const span = Math.min(160, sb.x + sb.width - sx - 30);
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(sx + (span * i) / 8, sy);
        await page.waitForTimeout(24);
      }
      await page.waitForTimeout(250);
      await shot("07-timeline-drag-create-in-progress");
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await page.waitForTimeout(300);
    });

    await step("08 context menu event", async () => {
      await scroller.evaluate((el) => (el.scrollLeft = 0));
      await page.waitForTimeout(200);
      const v = await visibleBar();
      if (!v) throw new Error("no on-screen bar");
      await page.mouse.click(v.b.x + Math.min(v.b.width / 2, 40), v.b.y + v.b.height / 2, { button: "right" });
      await page.waitForTimeout(500);
      await shot("08-timeline-context-menu-event");
      m.measures.ctxMenuEvent = await page.evaluate(() => {
        const p = document.querySelector('[data-slot="context-menu-popup"]');
        if (!p) return null;
        const r = p.getBoundingClientRect();
        const item = p.querySelector('[data-slot="context-menu-item"]');
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          inViewport: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
          itemH: item ? Math.round(item.getBoundingClientRect().height) : null,
          swatch: (() => {
            const s = p.querySelector("[data-color-swatch]");
            return s ? Math.round(s.getBoundingClientRect().width) : null;
          })(),
        };
      });
      await closePanels();
    });

    await step("09 context menu slot", async () => {
      const rows = page.locator('[data-slot="timeline-row"]');
      const rb = await rows.last().boundingBox();
      const sb = await box(scroller);
      await page.mouse.click(Math.max(rb.x, sb.x + 170) + 20, rb.y + rb.height * 0.75, { button: "right" });
      await page.waitForTimeout(500);
      await shot("09-timeline-context-menu-slot");
      await closePanels();
      // gutter / header right-click: nothing opens?
      const g = await box(page.locator('[data-slot="resource-gutter"]'));
      await page.mouse.click(g.x + 20, g.y + g.height / 2, { button: "right" });
      await page.waitForTimeout(300);
      m.measures.gutterRightClickOpensMenu = (await page.locator('[data-slot="context-menu-popup"]').count()) > 0;
      await closePanels();
    });

    await step("10 overflow +N more", async () => {
      await go("/docs/examples/room-booking", "[data-cal-event]");
      await center();
      const row = page.locator('[data-slot="timeline-row"][data-lane="focus-pod"]');
      const rb = await row.boundingBox();
      const sb = await box(scroller);
      const x = Math.max(rb.x, sb.x + 170) + 30;
      const y = rb.y + rb.height - 6;
      for (let i = 0; i < 5; i++) {
        await page.mouse.dblclick(x, y);
        await page.waitForTimeout(350);
        // close the new booking's panel on a gutter that is actually on top (a phone sheet covers the lower ones)
        const free = await page.evaluate(() => {
          for (const g of document.querySelectorAll('[data-slot="resource-gutter"]')) {
            const r = g.getBoundingClientRect();
            const x = r.left + r.width / 2, y = r.top + r.height / 2;
            if (g.contains(document.elementFromPoint(x, y))) return { x, y };
          }
          return null;
        });
        if (free) await page.mouse.click(free.x, free.y);
        await page.waitForTimeout(350);
      }
      await page.mouse.move(2, 2);
      await shot("10-timeline-overflow-more");
      const more = page.locator("[data-cal-more]").first();
      m.measures.moreButton = (await more.count())
        ? await more.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return { w: Math.round(r.width), h: Math.round(r.height), font: cs.fontSize, radius: cs.borderRadius };
          })
        : null;
      if (await more.count()) {
        await more.click();
        await page.waitForTimeout(450);
        await shot("10b-timeline-overflow-more-popover");
        await closePanels();
      }
    });

    await step("11 empty row", async () => {
      await go("/docs/examples/room-booking", "[data-cal-event]");
      await center();
      // empty the Sunroom lane through its own context menu
      const row = page.locator('[data-slot="timeline-row"][data-lane="sunroom"]');
      for (let i = 0; i < 4; i++) {
        const bar = row.locator("[data-cal-event]").first();
        if (!(await bar.count())) break;
        await bar.evaluate((el) => el.scrollIntoView({ block: "nearest", inline: "center" }));
        await page.waitForTimeout(200);
        const bb = await bar.boundingBox();
        await page.mouse.click(bb.x + Math.min(10, bb.width / 2), bb.y + bb.height / 2, { button: "right" });
        await page.waitForTimeout(450);
        await page.getByRole("menuitem", { name: /Delete/ }).click({ timeout: 5000 });
        await page.waitForTimeout(500);
      }
      m.measures.emptyRowBars = await row.locator("[data-cal-event]").count();
      await scroller.evaluate((el) => (el.scrollLeft = 0));
      await page.mouse.move(2, 2);
      await page.waitForTimeout(200);
      await shot("11-timeline-empty-row");
    });
  });

  /* ───────────────────────── timeline: shift-roster (week, compact) ───────────────────────── */

  await step("shift-roster", async () => {
    await go("/docs/examples/shift-roster", '[data-slot="timeline"] [data-cal-event]');
    await page.waitForTimeout(600);
    await page.locator('[data-slot="timeline"] [data-cal-event]').first().waitFor({ state: "visible", timeout: 60000 });
    await center();
    await overflow("shift-roster");
    await shot("12-timeline-roster-default");
    m.measures.roster = await page.evaluate(() => {
      const t = document.querySelector('[data-slot="timeline"]');
      const sc = t.querySelector(":scope > div.overflow-auto");
      return {
        rows: t.querySelectorAll('[data-slot="timeline-row"]').length,
        bars: t.querySelectorAll("[data-cal-event]").length,
        tickNodes: t.querySelectorAll('[data-slot="timeline-row"] > div[aria-hidden].border-l, .tl-slot-lines > div').length,
        headerTicks: t.querySelectorAll('[data-slot="timeline-header"] > div > div').length,
        domNodes: t.querySelectorAll("*").length,
        scrollW: sc.scrollWidth,
        clientW: sc.clientWidth,
        nowLine: !!t.querySelector('[data-slot="timeline-now"], .bg-red-500'),
        canvasWidth: Math.round(t.querySelector('[data-slot="timeline-canvas"]').getBoundingClientRect().width),
        rowActualWidth: Math.round(t.querySelector('[data-slot="timeline-row"]').getBoundingClientRect().width),
        headerLabels: [...t.querySelectorAll('[data-slot="timeline-header"] span')].map((e) => e.textContent),
        freeBars: [...t.querySelectorAll("[data-cal-event]")].filter((e) => /off/.test(e.textContent)).map((e) => ({ text: e.textContent.trim().slice(0, 40), dataFree: e.hasAttribute("data-free"), bgImage: getComputedStyle(e).backgroundImage.slice(0, 30) })),
      };
    });
    await scroller.evaluate((el) => (el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2));
    await page.waitForTimeout(250);
    await shot("13-timeline-roster-scrolled-mid");
    // selection on a day other than the window's anchor date
    await step("13b select mid-week bar", async () => {
      const sb = await box(scroller);
      const bars = page.locator('[data-slot="timeline"] [data-cal-event]');
      for (let i = 0; i < (await bars.count()); i++) {
        const b = await bars.nth(i).boundingBox();
        if (!b || b.x < sb.x + 170 || b.x + 40 > sb.x + sb.width || b.width > 600 || b.y < 60 || b.y + b.height > h) continue;
        await page.mouse.click(b.x + 20, b.y + b.height / 2);
        await page.waitForTimeout(700);
        m.measures.rosterMidWeekSelect = {
          clicked: (await bars.nth(i).getAttribute("aria-label")) ?? "",
          selectedCount: await page.locator('[data-slot="timeline"] [data-cal-event][data-selected]').count(),
          dialogOpen: (await page.getByRole("dialog").count()) > 0,
        };
        await shot("13b-timeline-roster-selected-midweek");
        await closePanels();
        break;
      }
    });
    await step("13c view switcher", async () => {
      await go("/docs/examples/room-booking", '[data-slot="timeline"] [data-cal-event]');
      await center();
      const vs = kloqRoot().locator('button, [role="combobox"]').filter({ hasText: /^(Week|Timeline)$/ }).first();
      m.measures.viewButtonLabel = (await vs.count()) ? (await vs.innerText()).trim() : null;
      if (await vs.count()) {
        await vs.click();
        await page.waitForTimeout(450);
        m.measures.viewOptions = await page.locator('[role="menuitemradio"],[role="menuitem"],[role="option"]').allTextContents();
        await shot("13c-timeline-toolbar-view-menu");
        await closePanels();
      }
      await go("/docs/examples/shift-roster", '[data-slot="timeline"] [data-cal-event]');
      await page.waitForTimeout(500);
      await center();
    });
    // bring the now line into view if it exists
    await step("14 now line", async () => {
      const found = await page.evaluate(() => {
        const t = document.querySelector('[data-slot="timeline"]');
        const sc = t.querySelector(":scope > div.overflow-auto");
        const now = t.querySelector('[data-slot="timeline-canvas"] > div.pointer-events-none.absolute.z-20');
        if (!now) return false;
        sc.scrollLeft = Math.max(0, now.offsetLeft - sc.clientWidth / 2);
        return true;
      });
      m.measures.nowLineFound = found;
      await page.waitForTimeout(250);
      if (found) await shot("14-timeline-roster-now-line");
    });
  });

  /* ───────────────────────── docs pages that host the timeline ───────────────────────── */

  await step("docs/timeline", async () => {
    await go("/docs/timeline", "h1");
    await page.waitForTimeout(800);
    await overflow("docs-timeline");
    await shot("15-docs-timeline-page", { fullPage: true });
    await step("15b live example", async () => {
      await page.locator('[data-slot="timeline"]').first().waitFor({ state: "attached", timeout: 30000 });
      await center();
      await page.waitForTimeout(500);
      await shot("15b-docs-timeline-live-example");
    });
  });
  await step("docs/resources", async () => {
    await go("/docs/resources", "h1");
    await overflow("docs-resources");
    await shot("16-docs-resources-page", { fullPage: true });
  });

  /* ───────────────────────── design mode on /demo ───────────────────────── */

  const panel = page.locator("[data-dm-panel]");
  const openDM = async () => {
    const isOn = () => page.evaluate(() => document.documentElement.hasAttribute("data-design-mode"));
    const settleOn = () =>
      page
        .waitForFunction(() => document.documentElement.hasAttribute("data-design-mode"), null, { timeout: 5000 })
        .then(() => true, () => false);
    if (!(await isOn())) {
      await page.keyboard.press("Alt+KeyD");
      if (!(await settleOn())) {
        await page.getByRole("button", { name: /design mode/i }).first().click({ force: true });
        await settleOn();
      }
    }
    // the overlay is a lazy chunk: slow on a busy dev server
    await panel.waitFor({ state: "visible", timeout: 150000 });
    await page.waitForTimeout(300);
  };
  const demoWith = async (state) => {
    where = "/demo";
    if (!page.url().startsWith(BASE)) await page.goto(`${BASE}/demo`, { timeout: 90000, waitUntil: "domcontentloaded" });
    await page.evaluate((s) => sessionStorage.setItem("__audit_dm", JSON.stringify(s)), state);
    await page.goto(`${BASE}/demo`, { timeout: 120000, waitUntil: "load" });
    await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 60000 }).catch(() => {});
    await hydrated("[data-kloq-root] [data-cal-event]");
    await settleFonts();
    await page.waitForTimeout(400);
  };
  const base = { corner: "br", collapsed: false, overlays: { grid: false, dim: false, hitAreas: false, snapLines: false }, width: null };
  const only = (id) => ({ ...base, open: { inspect: false, motion: false, overlays: false, theme: false, network: false, [id]: true } });
  const panelScrollBottom = () =>
    panel.locator("> div.overflow-y-auto").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return { scrollH: el.scrollHeight, clientH: el.clientHeight };
    });

  await step("dm hint + default", async () => {
    await demoWith(null);
    await overflow("demo");
    await shot("20-dm-closed-hint");
    await openDM();
    await overflow("demo-dm-open");
    await shot("21-dm-panel-default");
    m.measures.panelDefault = await page.evaluate(() => {
      const p = document.querySelector("[data-dm-panel]");
      const r = p.getBoundingClientRect();
      const sizes = (sel) => [...p.querySelectorAll(sel)].map((el) => {
        const b = el.getBoundingClientRect();
        return `${Math.round(b.width)}x${Math.round(b.height)}`;
      });
      const hint = document.querySelector("[data-dm-hint]") ?? [...document.querySelectorAll("button")].find((b) => /design mode/.test(b.textContent) && getComputedStyle(b).position === "fixed");
      return {
        rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
        inViewport: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
        role: p.getAttribute("role"),
        ariaLabel: p.getAttribute("aria-label"),
        iconButtons: sizes(":scope > div:first-child button"),
        sectionHeaders: sizes("section button[aria-expanded]"),
        collapsed: !p.querySelector(":scope > div.overflow-y-auto"),
        zIndex: getComputedStyle(p).zIndex,
        hintRect: hint ? (() => { const b = hint.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; })() : null,
        hintCount: [...document.querySelectorAll("button")].filter((b) => /design mode/.test(b.textContent)).length,
        hintOverlaps: (() => {
          if (!hint) return null;
          const h = hint.getBoundingClientRect();
          return [...document.querySelectorAll("[data-kloq-root] [data-cal-event], [data-kloq-root] [data-month-day], [data-kloq-root] [data-cal-more]")].filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.left < h.right && r.right > h.left && r.top < h.bottom && r.bottom > h.top;
          }).length;
        })(),
      };
    });
  });

  await step("dm collapsed / expanded", async () => {
    await demoWith({ ...only("inspect"), collapsed: true });
    await openDM();
    await shot("22-dm-panel-collapsed");
    await demoWith({ ...base, open: { inspect: false, motion: false, overlays: false, theme: false, network: false } });
    await openDM();
    await shot("23-dm-panel-sections-closed");
    await step("23b crop", async () => elShot("23b-dm-panel-sections-closed-crop", panel));
    await demoWith({ ...base, open: { inspect: true, motion: true, overlays: true, theme: true, network: true } });
    await openDM();
    await shot("24-dm-panel-all-expanded");
    m.measures.panelAllExpanded = await panelScrollBottom();
    await page.waitForTimeout(200);
    await shot("24b-dm-panel-all-expanded-bottom");
  });

  for (const [n, id] of [["25", "inspect"], ["26", "motion"], ["27", "overlays"], ["28", "theme"], ["29", "network"]]) {
    await step(`dm section ${id}`, async () => {
      await demoWith(only(id));
      await openDM();
      await page.mouse.move(4, 4);
      await page.waitForTimeout(250);
      await elShot(`${n}-dm-section-${id}`, panel);
      const s = await panelScrollBottom();
      if (s.scrollH > s.clientH + 2) {
        await page.waitForTimeout(200);
        await elShot(`${n}b-dm-section-${id}-bottom`, panel);
      }
      m.measures[`section_${id}`] = await page.evaluate(() => {
        const p = document.querySelector("[data-dm-panel]");
        const size = (el) => {
          const b = el.getBoundingClientRect();
          return `${Math.round(b.width)}x${Math.round(b.height)}`;
        };
        const inner = p.querySelector(":scope > div.overflow-y-auto");
        return {
          panelH: Math.round(p.getBoundingClientRect().height),
          innerOverflowX: inner ? inner.scrollWidth > inner.clientWidth + 1 : null,
          switches: [...p.querySelectorAll('.dm-switch, [data-slot="switch"]')].map(size),
          ranges: [...p.querySelectorAll('.dm-range, [data-slot="slider-control"]')].map(size),
          segmented: [...p.querySelectorAll('[role="group"] > button, [data-slot="segmented-control-item"]')].map(size),
          otherButtons: [...p.querySelectorAll("section > div[id] button")].map((b) => `${b.textContent.trim().slice(0, 14)}:${size(b)}`),
          handRolled: [...p.querySelectorAll("button, input, select")].filter((el) => !el.closest("[data-slot]") && el.getAttribute("aria-hidden") !== "true" && el.tabIndex !== -1).length,
          truncated: [...p.querySelectorAll(".truncate")].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim().slice(0, 40)),
          sectionPresent: p.querySelectorAll("section").length,
        };
      });
    });
  }

  await step("dm inspect overlay", async () => {
    await demoWith(only("inspect"));
    await openDM();
    const pb = await panel.boundingBox();
    const evs = page.locator("[data-kloq-root] [data-cal-event]");
    let target = null;
    for (let i = 0; i < Math.min(await evs.count(), 40); i++) {
      const b = await evs.nth(i).boundingBox();
      if (!b || b.y < 80 || b.y + b.height > h - 20 || b.x < 0 || b.x + b.width > w) continue;
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      if (pb && cx > pb.x && cx < pb.x + pb.width && cy > pb.y && cy < pb.y + pb.height) continue;
      target = { b, cx, cy };
      break;
    }
    if (target) {
      await page.mouse.move(target.cx, target.cy, { steps: 4 });
      await page.waitForTimeout(350);
      await shot("30-dm-inspect-event");
      m.measures.inspectBadge = await page.evaluate(() => {
        const b = document.querySelector(".dm-inspect-badge");
        if (!b) return null;
        const r = b.getBoundingClientRect();
        return { text: b.textContent.slice(0, 60), inViewport: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom) };
      });
      // freeze with ⌥-click, then move away
      await page.keyboard.down("Alt");
      await page.mouse.click(target.cx, target.cy);
      await page.keyboard.up("Alt");
      await page.mouse.move(8, 8);
      await page.waitForTimeout(300);
      await shot("31-dm-inspect-frozen");
      const frozen = panel.getByRole("switch").first();
      const isOn = async () => (await frozen.getAttribute("aria-checked")) === "true";
      if (await frozen.count()) m.measures.frozenChecked = await isOn();
      if ((await frozen.count()) && (await isOn())) await frozen.click();
    } else m.failedSteps.push("30 inspect event: no free on-screen event");
    // slot
    const canvas = page.locator("[data-cal-canvas]").first();
    if (await canvas.count()) {
      const cb = await canvas.boundingBox();
      const sx = cb.x + Math.min(cb.width * 0.15, 80), sy = Math.max(cb.y, 160) + 30;
      await page.mouse.move(sx, sy, { steps: 3 });
      await page.waitForTimeout(350);
      await shot("32-dm-inspect-slot");
    }
    // a chrome element near the right/bottom edge — does the badge clip?
    const btn = page.locator("[data-kloq-root] button:visible").first();
    if (await btn.count()) {
      const bb = await btn.boundingBox();
      await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 3 });
      await page.waitForTimeout(350);
      await shot("33-dm-inspect-element");
    }
    await page.mouse.move(8, 8);
  });

  await step("dm overlays", async () => {
    const on = (k) => ({ ...only("overlays"), overlays: { ...base.overlays, [k]: true } });
    for (const [n, k] of [["34", "grid"], ["35", "snapLines"], ["36", "hitAreas"], ["37", "dim"]]) {
      await demoWith(on(k));
      await openDM();
      await page.mouse.move(8, 8);
      await page.waitForTimeout(350);
      await shot(`${n}-dm-overlay-${k.toLowerCase()}`);
      if (k === "snapLines") {
        // idle rAF pressure with the snap-line layer mounted
        await page.waitForTimeout(600);
        const a = await page.evaluate(() => window.__raf);
        await page.waitForTimeout(1000);
        const b = await page.evaluate(() => window.__raf);
        m.measures.rafPerSecIdleSnapLines = b - a;
      }
      if (k === "grid") {
        await page.waitForTimeout(600);
        const a = await page.evaluate(() => window.__raf);
        await page.waitForTimeout(1000);
        const b = await page.evaluate(() => window.__raf);
        m.measures.rafPerSecIdleGridOnly = b - a;
      }
    }
    if (w >= 768) {
      await demoWith({ ...only("overlays"), width: 375 });
      await openDM();
      await page.waitForTimeout(400);
      await shot("38-dm-host-width-375");
    }
  });

  await step("dm focus rings", async () => {
    await demoWith({ ...base, open: { inspect: true, motion: false, overlays: true, theme: false, network: false } });
    await openDM();
    const probe = async (sel, name) => {
      const el = panel.locator(sel).first();
      if (!(await el.count())) return;
      // keyboard modality first, then move focus
      await page.keyboard.press("Tab");
      await el.focus();
      await page.waitForTimeout(150);
      m.measures.focus = m.measures.focus ?? {};
      m.measures.focus[name] = await el.evaluate((e) => {
        const cs = getComputedStyle(e);
        const ring = e.closest('[data-slot="slider-thumb"]') ?? e;
        const rs = getComputedStyle(ring);
        return { focusVisible: e.matches(":focus-visible"), outline: `${cs.outlineStyle} ${cs.outlineWidth}`, boxShadow: rs.boxShadow === "none" ? "none" : rs.boxShadow.slice(0, 80) };
      });
      await elShot(`39-dm-focus-${name}`, panel);
    };
    await probe('button[aria-label^="Collapse panel"], button[aria-label^="Expand panel"]', "icon-button");
    await probe("section > button, section button[aria-expanded]", "section-header");
    await probe('.dm-switch, [data-slot="switch"]', "switch");
    await probe('.dm-range, [data-slot="slider-thumb"] input', "range");
    // tab order: can the panel be reached from the keyboard at all?
    await page.locator("[data-kloq-root] h1, [data-kloq-root] button").first().focus().catch(() => {});
    let reached = -1;
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Shift+Tab");
      if (await page.evaluate(() => !!document.activeElement?.closest("[data-dm-panel]"))) {
        reached = i + 1;
        break;
      }
    }
    m.measures.panelReachableByShiftTab = reached;
  });

  await step("dm theme retheme + motion after drag", async () => {
    await demoWith(only("theme"));
    await openDM();
    const chip = panel.getByRole("button", { name: "Midnight" });
    if (await chip.count()) {
      await chip.click();
      await page.waitForTimeout(700);
      await shot("40-dm-theme-midnight");
      await panel.getByRole("button", { name: "Coss", exact: true }).click().catch(() => {});
      await page.waitForTimeout(400);
    }
    if (w >= 768) {
      await demoWith(only("motion"));
      await openDM();
      const pb = await panel.boundingBox();
      const evs = page.locator("[data-kloq-root] [data-cal-event]");
      for (let i = 0; i < Math.min(await evs.count(), 40); i++) {
        const b = await evs.nth(i).boundingBox();
        if (!b || b.y < 120 || b.y + b.height > h - 160 || b.x + b.width > pb.x - 40 || b.height < 24) continue;
        const sx = b.x + b.width / 2, sy = b.y + b.height / 2;
        await page.mouse.move(sx, sy);
        await page.mouse.down();
        for (let s = 1; s <= 10; s++) {
          await page.mouse.move(sx + 6 * s, sy + 9 * s);
          await page.waitForTimeout(18);
        }
        await page.waitForTimeout(120);
        await shot("41-dm-motion-during-drag");
        await page.keyboard.press("Escape");
        await page.mouse.up();
        break;
      }
    }
  });

  await step("dm panel drag to corner", async () => {
    if (w < 640) return;
    await demoWith(only("inspect"));
    await openDM();
    const pb = await panel.boundingBox();
    await page.mouse.move(pb.x + 60, pb.y + 14);
    await page.mouse.down();
    for (let s = 1; s <= 8; s++) {
      await page.mouse.move(pb.x + 60 - (pb.x - 40) * (s / 8), pb.y + 14 - (pb.y - 60) * (s / 8));
      await page.waitForTimeout(16);
    }
    await shot("42-dm-panel-dragging");
    await page.mouse.up();
    await page.waitForTimeout(400);
    await shot("43-dm-panel-corner-tl");
  });

  /* ───────────────────────── calendar week view, for comparison ───────────────────────── */

  await step("reference: calendar week", async () => {
    if (w !== 1440) return;
    await demoWith(null);
    await shot("90-ref-calendar-week");
    const evs = page.locator("[data-kloq-root] [data-cal-event]");
    for (let i = 0; i < Math.min(await evs.count(), 40); i++) {
      const b = await evs.nth(i).boundingBox();
      if (!b || b.y < 140 || b.y + b.height > h - 80 || b.height < 30) continue;
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: "right" });
      await page.waitForTimeout(500);
      await shot("91-ref-calendar-context-menu-event");
      m.measures.refCtxMenuItems = await page.evaluate(() => [...document.querySelectorAll('[data-slot="context-menu-popup"] [role="menuitem"]')].map((e) => e.textContent.trim().slice(0, 24)));
      await closePanels();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(700);
      await shot("92-ref-calendar-selected");
      m.measures.refSelectedRing = await page.evaluate(() => {
        const el = document.querySelector("[data-cal-event][data-selected]");
        return el ? getComputedStyle(el).boxShadow.slice(0, 160) : null;
      });
      await closePanels();
      break;
    }
    m.measures.refCalendar = await page.evaluate(() => {
      const cs = (el) => (el ? getComputedStyle(el) : null);
      const hour = document.querySelector("[data-cal-scroll] [data-slot='hour-label'], [data-cal-gutter] span, [data-cal-scroll] time");
      const bar = document.querySelector("[data-kloq-root] [data-cal-event]");
      return {
        gutterLabel: hour ? `${cs(hour).fontSize}/${cs(hour).fontWeight}/${cs(hour).color}` : null,
        barRadius: bar ? cs(bar).borderRadius : null,
      };
    });
  });

  await ctx.close();
}

for (const scheme of SCHEMES) {
  await Promise.all(
    WIDTHS.filter((v) => !ONLY || ONLY.has(`${scheme}-${v.w}`)).map((v) =>
      combo(scheme, v).catch((e) => {
        meta[`${scheme}-${v.w}`] = { ...(meta[`${scheme}-${v.w}`] ?? {}), fatal: String(e.message).slice(0, 300) };
      }),
    ),
  );
}

await browser.close();

const metaPath = `${OUT}/_meta.json`;
let merged = meta;
if ((ONLY || REDUCED) && fs.existsSync(metaPath)) merged = { ...JSON.parse(fs.readFileSync(metaPath, "utf8")), ...meta };
merged = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(metaPath, JSON.stringify(merged, null, 1));
const pngs = fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).length;
console.log(`${pngs} screenshots → ${OUT}`);
for (const [tag, v] of Object.entries(meta)) {
  console.log(tag, "failed:", v.failedSteps?.length ?? 0, "errors:", v.errors?.length ?? 0, "console:", v.console?.length ?? 0, v.fatal ?? "");
}
