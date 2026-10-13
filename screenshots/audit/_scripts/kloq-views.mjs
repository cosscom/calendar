// Audit sweep for area `kloq-views` — the calendar shell and every view at /demo.
//
//   ROUND=1 node screenshots/audit/_scripts/kloq-views.mjs
//   → screenshots/audit/round-$ROUND/kloq-views/NN-surface-state--<scheme>-<width>.png
//   → screenshots/audit/round-$ROUND/kloq-views/_report.json  (overflow, console errors, contrast, hit targets, render cost)
//
// ONLY=views,states,dense,touch,multitz,themes,draft,list,perf,hydration,toolbar,keys,heat,examples re-runs some groups; their entries replace the
// matching ones in _report.json and the rest of the report is kept.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROUND = process.env.ROUND ?? "1";
const AREA = "kloq-views";
const HERE = path.dirname(fileURLToPath(import.meta.url));
// MOTION=allow re-runs with animations on, into a `motion/` subfolder
const MOTION = process.env.MOTION === "allow";
const OUT = path.resolve(HERE, `../round-${ROUND}/${AREA}${MOTION ? "/motion" : ""}`);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
let G = "";
const want = (group) => {
  const on = !ONLY || ONLY.has(group);
  if (on) G = group;
  return on;
};
const ran = new Set();
// which group a shot belongs to, from its NN- prefix
const groupOf = (name) => {
  const n = parseInt(name, 10);
  if (n <= 6) return "views";
  if (n >= 20 && n <= 27) return "dense";
  if (n >= 40 && n <= 41) return "multitz";
  if (n >= 50 && n <= 53) return "themes";
  if (n === 54) return "draft";
  if (n === 28) return "touch";
  if (n >= 80 && n <= 81) return "hydration";
  if (n === 82) return "toolbar";
  if (n === 83) return "keys";
  if (n === 84) return "heat";
  if (n === 85 || n === 86) return "examples";
  if (n === 60) return "list";
  if (n === 70) return "perf";
  return "states";
};

fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  375: { w: 375, h: 812, dpr: 2, touch: true },
  768: { w: 768, h: 1024, dpr: 1, touch: false },
  1024: { w: 1024, h: 768, dpr: 1, touch: false },
  1440: { w: 1440, h: 900, dpr: 1, touch: false },
};
const SCHEMES = ["light", "dark"];
const VIEW_KEYS = [
  ["01-week", "w"],
  ["02-3day", "3"],
  ["03-day", "d"],
  ["04-month", "m"],
  ["05-year", "y"],
  ["06-agenda", "a"],
];
const THEMES = [
  "midnight", "paper", "forest", "ultraviolet", "terminal", "rose",
  "dracula", "nord", "tokyo-night", "catppuccin", "gruvbox", "solarized", "one",
  "calcom", "graphite", "ember", "geist", "ivory",
];

const report = { area: AREA, round: Number(ROUND), shots: [], failures: [], contrast: [], targets: [], notes: [] };
let shotCount = 0;

const browser = await chromium.launch();

// today at 10:30 local: the SSR markup carries no time-of-day, so this only pins the now-line / past wash
const fixedNow = new Date();
fixedNow.setHours(10, 30, 0, 0);

async function open({ scheme, width, theme, query = "", onboarded = true, touch = false }) {
  ran.add(G);
  const vp = touch ? { ...VIEWPORTS[width], touch: true, dpr: 2 } : VIEWPORTS[width];
  const ctx = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: vp.dpr,
    hasTouch: vp.touch,
    isMobile: vp.touch,
    colorScheme: scheme,
    reducedMotion: MOTION ? "no-preference" : "reduce",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 400));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 400)}`));
  await page.clock.setFixedTime(fixedNow);
  await page.addInitScript(
    ({ scheme, theme, onboarded }) => {
      if (onboarded) localStorage.setItem("kloq-demo-onboarded", "1");
      localStorage.setItem("kloq-scheme", scheme);
      if (theme) localStorage.setItem("kloq-theme", theme);
      localStorage.removeItem("kloq:design-panel:v1");
    },
    { scheme, theme, onboarded },
  );
  // the shared dev server stalls now and then: a load that never hydrates is retried, not recorded
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(`${BASE}/demo${query}`, { timeout: 90_000, waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-cal-day-header], [data-month-day], [data-year-day], [data-agenda-day]", { timeout: 45_000 });
      break;
    } catch (e) {
      if (attempt >= 4) throw e;
      errors.length = 0;
      await new Promise((r) => setTimeout(r, 30_000));
    }
  }
  if (/[?&]events=/.test(query))
    await page.getByText(/events in store|loaded/).first().waitFor({ state: "attached", timeout: 60_000 }).catch(() => {});
  if (onboarded) await page.waitForSelector("[data-cal-event]", { timeout: 60_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // the Next dev badge is not part of the product
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  const applied = await page.evaluate(() => ({
    dark: document.documentElement.classList.contains("dark"),
    theme: document.documentElement.getAttribute("data-kloq-theme"),
  }));
  if (applied.dark !== (scheme === "dark"))
    report.notes.push(`[${G}] scheme ${scheme} not applied by the restore script at ${width}${theme ? ` (${theme})` : ""}`);
  if ((theme ?? null) !== applied.theme)
    report.notes.push(`[${G}] theme ${theme} not applied by the restore script (got ${applied.theme})`);
  await page.waitForTimeout(700);
  const tag = `${scheme}-${width}`;

  const measure = () =>
    page.evaluate(() => {
      const de = document.documentElement;
      const bar = document.querySelector("[data-kloq-root] header");
      const clipped = [];
      if (bar) {
        const br = bar.getBoundingClientRect();
        for (const el of bar.querySelectorAll("*")) {
          const r = el.getBoundingClientRect();
          if (r.width && (r.right > br.right + 1 || r.left < br.left - 1))
            clipped.push((el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40));
        }
      }
      return {
        overflowX: de.scrollWidth > de.clientWidth + 1,
        scrollWidth: de.scrollWidth,
        clientWidth: de.clientWidth,
        toolbarHeight: bar ? Math.round(bar.getBoundingClientRect().height) : null,
        toolbarClipped: clipped,
        nav: (() => {
          const box = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return { x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), midY: Math.round((r.top + r.height / 2) * 10) / 10, font: `${cs.fontSize}/${cs.fontWeight}`, border: cs.borderTopColor };
          };
          return {
            prev: box(document.querySelector('button[aria-label^="Previous"]')),
            today: box([...document.querySelectorAll("[data-kloq-root] header button")].find((b) => b.textContent.trim() === "Today")),
            title: box(document.querySelector('button[aria-label*="jump to a month"]')),
            switcher: box(document.querySelector('button[aria-label$="calendar view"]')),
          };
        })(),
        view: document.querySelector('button[aria-label$="calendar view"]')?.textContent?.trim() ?? null,
        title: document.querySelector('button[aria-label*="jump to a month"]')?.textContent?.trim() ?? null,
      };
    });

  const shot = async (name, opts = {}) => {
    const file = `${name}--${tag}.png`;
    await page.screenshot({ path: path.join(OUT, file), ...opts });
    shotCount++;
    const m = await measure();
    report.shots.push({ file, ...m, consoleErrors: errors.splice(0) });
    return file;
  };

  const focusCalendar = () =>
    page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
  const key = async (k) => {
    await focusCalendar();
    await page.keyboard.press(k);
    await page.waitForTimeout(450);
  };
  const attempt = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      report.failures.push({ group: G, state: `${name}--${tag}`, error: String(e.message ?? e).split("\n")[0].slice(0, 300) });
      await page.keyboard.press("Escape").catch(() => {});
    }
  };
  const close = () => ctx.close();
  return { page, shot, key, attempt, close, tag, focusCalendar };
}

// effective text colour over the effective background, composited on a canvas so any colour syntax resolves
const contrastProbe = (targets) => {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const paint = (c) => {
    cx.fillStyle = "#000";
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
  };
  const lum = ([r, g, b]) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const out = [];
  for (const [label, selector] of targets) {
    const el = document.querySelector(selector);
    if (!el) {
      out.push({ label, missing: true });
      continue;
    }
    const chain = [];
    for (let n = el; n; n = n.parentElement) chain.unshift(n);
    cx.clearRect(0, 0, 1, 1);
    paint(document.documentElement.classList.contains("dark") ? "#000" : "#fff");
    for (const n of chain) paint(getComputedStyle(n).backgroundColor);
    const bg = [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const cs = getComputedStyle(el);
    paint(cs.color);
    const fg = [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    out.push({
      label,
      ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      text: (el.textContent || "").trim().slice(0, 24),
    });
  }
  return out;
};

const targetProbe = () => {
  const out = [];
  const root = document.querySelector("[data-kloq-root] header")?.closest("[data-kloq-root]") ?? document.body;
  for (const el of root.querySelectorAll('button, [role="button"], a[href]')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.width < 24 || r.height < 24) {
      const after = getComputedStyle(el, "::after");
      const before = getComputedStyle(el, "::before");
      out.push({
        name: (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 48),
        w: Math.round(r.width),
        h: Math.round(r.height),
        pseudoHit: after.position === "absolute" || before.position === "absolute",
      });
    }
  }
  return out;
};

// mid create-drag: the engine-drawn draft block (kloq.css `[data-cal-draft]`)
async function draftShot(s, name) {
  const { page } = s;
  await s.key("w");
  await s.attempt(name, async () => {
    const box = await page.locator("[data-cal-canvas]").boundingBox();
    const x = box.x + box.width * (5.5 / 7);
    const y = 420;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 40, { steps: 4 });
    await page.mouse.move(x, y + 120, { steps: 6 });
    await page.waitForTimeout(300);
    await s.shot(name);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
  });
}

// 01–06 — every view, every scheme, every width
if (want("views")) {
  for (const scheme of SCHEMES) {
    for (const width of [375, 768, 1024, 1440]) {
      const s = await open({ scheme, width });
      for (const [name, k] of VIEW_KEYS) {
        await s.key(k);
        await s.shot(name);
        if (name === "05-year") {
          await s.attempt("05b-year-bottom", async () => {
            await s.page.evaluate(() => {
              const sc = document.querySelector("[data-year-month]")?.parentElement?.parentElement;
              if (sc) sc.scrollTop = sc.scrollHeight;
            });
            await s.page.waitForTimeout(200);
            if (width <= 768) await s.shot("05b-year-bottom");
          });
        }
        const targets = {
          "01-week": [
            ["gutter hour label", "[data-cal-scroll] [aria-hidden] > span.absolute"],
            ["all-day gutter label", "[data-cal-lane]:not([hidden])"],
            ["day header date (other day)", "[data-cal-day-header] span.tabular-nums.text-muted-foreground"],
            ["day header name (other day)", "[data-cal-day-header] span.truncate.text-muted-foreground"],
          ],
          "04-month": [
            ["month weekday header", '[role="columnheader"][data-cal-day-header]'],
            ["month out-of-month day number", "[data-month-day] button.text-muted-foreground"],
            ["month in-month day number", "[data-month-day] button.text-foreground"],
            ["month timed chip time", "[data-month-day] ~ [role=cell] button span.text-muted-foreground"],
            ["month compact +N", "[data-month-day] > button span.basis-full"],
          ],
          "05-year": [
            ["year weekday header", '[data-year-month] [role="columnheader"]'],
            ["year month title (other month)", "[data-year-month] > button.text-muted-foreground"],
            ["year day number", "[data-year-day]:not([aria-current])"],
            ["year legend", ".text-3xs.justify-end"],
          ],
          "06-agenda": [
            ["agenda time", "button[data-cal-event] span.text-muted-foreground"],
            ["agenda day heading", "[data-agenda-open]"],
            ["agenda empty-days note", '[role="list"] > p'],
          ],
        }[name];
        if (targets && (width === 1440 || width === 375)) {
          let probe = targets;
          if (name === "01-week") {
            // the "All-day" caption is the lane's previous sibling; give it a handle
            await s.page.evaluate(() =>
              document.querySelector("[data-cal-lane]")?.previousElementSibling?.setAttribute("data-audit-allday", ""),
            );
            probe = targets.map(([l, sel]) => (l === "all-day gutter label" ? [l, "[data-audit-allday]"] : [l, sel]));
          }
          const res = await s.page.evaluate(contrastProbe, probe);
          report.contrast.push(...res.map((r) => ({ shot: `${name}--${s.tag}`, ...r })));
        }
        if (width === 375 || width === 1440) {
          const small = await s.page.evaluate(targetProbe);
          report.targets.push({ shot: `${name}--${s.tag}`, small });
        }
      }
      await s.close();
    }
  }
}

// 10–37 — interaction states
if (want("states")) {
  for (const scheme of SCHEMES) {
    for (const width of [1440, 375]) {
      const s = await open({ scheme, width });
      const { page } = s;
      const desktop = width === 1440;
      await s.key(desktop ? "w" : "d");

      if (desktop) {
        await s.attempt("10-week-event-hover", async () => {
          const ev = page.locator("[data-cal-canvas] [data-cal-event]").first();
          await ev.hover();
          await page.waitForTimeout(300);
          await s.shot("10-week-event-hover");
        });
      }
      await s.attempt("11-week-event-selected", async () => {
        const ev = page.locator("[data-cal-canvas] [data-cal-event]").first();
        await ev.click();
        await page.waitForTimeout(600);
        await s.shot("11a-week-event-selected-panel");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
        await page.mouse.move(5, 400);
        const selected = await page.locator("[data-cal-event][data-selected]").count();
        if (!selected) report.notes.push(`[${G}] Escape cleared the selection with the panel at ${s.tag}`);
        await s.shot("11-week-event-selected");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(200);
      });
      await s.attempt("12-week-allday-selected", async () => {
        const chip = page.locator("[data-cal-lane] [data-cal-event]").first();
        await chip.click();
        await page.waitForTimeout(600);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        await page.mouse.move(5, 400);
        await s.shot("12-week-allday-selected");
        await page.keyboard.press("Escape");
      });
      await s.attempt("13-nav-view-menu-open", async () => {
        await page.locator('button[aria-label$="calendar view"]').click();
        await page.waitForTimeout(500);
        await s.shot("13-nav-view-menu-open");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
      });
      await s.attempt("14-nav-month-picker-open", async () => {
        await page.locator('button[aria-label*="jump to a month"]').click();
        await page.waitForTimeout(500);
        await s.shot("14-nav-month-picker-open");
        const small = await page.evaluate(() =>
          [...document.querySelectorAll('[data-slot="popover-popup"] button, [role="dialog"] button')]
            .map((el) => {
              const r = el.getBoundingClientRect();
              return { name: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) };
            })
            .filter((t) => t.w && (t.w < 24 || t.h < 24)),
        );
        report.targets.push({ shot: `14-nav-month-picker-open--${s.tag}`, small });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
      });
      if (desktop) {
        await s.attempt("15-nav-today-tooltip", async () => {
          await page.getByRole("button", { name: "Today", exact: true }).hover();
          await page.waitForTimeout(1100);
          await s.shot("15-nav-today-tooltip", { clip: { x: 760, y: 0, width: 680, height: 130 } });
          await page.mouse.move(5, 400);
        });
        await s.attempt("16-nav-focus-ring", async () => {
          await page.locator('button[aria-label^="Previous"]').focus();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Shift+Tab");
          await page.waitForTimeout(300);
          await s.shot("16a-nav-focus-step", { clip: { x: 760, y: 0, width: 680, height: 60 } });
          await page.keyboard.press("Tab");
          await page.keyboard.press("Tab");
          await page.keyboard.press("Tab");
          await page.waitForTimeout(300);
          await s.shot("16b-nav-focus-title", { clip: { x: 760, y: 0, width: 680, height: 60 } });
          await page.keyboard.press("Tab");
          await page.waitForTimeout(300);
          await s.shot("16c-nav-focus-switcher", { clip: { x: 760, y: 0, width: 680, height: 60 } });
          await page.keyboard.press("Tab");
          await page.keyboard.press("Tab");
          await page.waitForTimeout(300);
          await s.shot("16d-grid-focus-event");
        });
      }
      await s.attempt("17-week-other-week", async () => {
        await page.locator('button[aria-label^="Next"]').click();
        await page.waitForTimeout(500);
        await page.mouse.move(5, 400);
        await s.shot("17-week-other-week");
        await s.key("t");
        await page.waitForTimeout(500);
      });
      await s.attempt("18-week-jump-to-now", async () => {
        await page.evaluate(() => {
          const sc = document.querySelector("[data-cal-scroll]");
          if (sc) sc.scrollTop = sc.scrollHeight;
        });
        await page.waitForTimeout(500);
        await s.shot("18-week-jump-to-now");
        await page.evaluate(() => {
          const sc = document.querySelector("[data-cal-scroll]");
          if (sc) sc.scrollTop = 0;
        });
        await page.waitForTimeout(400);
        await s.shot("18b-week-scrolled-top");
      });
      if (desktop) {
        await s.attempt("19-week-zoomed", async () => {
          await s.focusCalendar();
          await page.keyboard.press("Meta+Shift+Period");
          await page.keyboard.press("Meta+Shift+Period");
          await page.waitForTimeout(500);
          await s.shot("19a-week-zoomed-in");
          await page.keyboard.press("Meta+Shift+Digit0");
          await page.keyboard.press("Meta+Shift+Comma");
          await page.keyboard.press("Meta+Shift+Comma");
          await page.waitForTimeout(500);
          await s.shot("19b-week-zoomed-out");
          await page.keyboard.press("Meta+Shift+Digit0");
          await page.waitForTimeout(300);
        });
      }

      // agenda
      await s.key("a");
      await s.attempt("30-agenda-states", async () => {
        const row = page.locator("button[data-cal-event]").nth(1);
        if (desktop) {
          await row.hover();
          await page.waitForTimeout(300);
          await s.shot("34a-agenda-row-hover");
        }
        await row.click();
        await page.waitForTimeout(600);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        await page.mouse.move(5, 400);
        await s.shot("34-agenda-row-selected");
        await page.keyboard.press("Escape");
      });
      await s.attempt("30-agenda-empty", async () => {
        // the seeded standup recurs forward forever; the range before the seed week is the empty one
        for (let i = 0; i < 3; i++) {
          await page.locator('button[aria-label^="Previous"]').click();
          await page.waitForTimeout(250);
        }
        await page.mouse.move(5, 400);
        await s.shot("30-agenda-empty");
        const res = await page.evaluate(contrastProbe, [["agenda empty state", "[role=region] p.text-muted-foreground"]]);
        report.contrast.push(...res.map((r) => ({ shot: `30-agenda-empty--${s.tag}`, ...r })));
        await s.key("t");
        await page.waitForTimeout(400);
      });

      // month
      await s.key("m");
      await s.attempt("31-month-states", async () => {
        if (desktop) {
          const chip = page.locator('[role="table"] button[data-cal-event]').nth(1);
          await chip.hover();
          await page.waitForTimeout(300);
          await s.shot("32-month-chip-hover");
          await chip.click();
          await page.waitForTimeout(600);
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
          await page.mouse.move(5, 400);
          await s.shot("31-month-chip-selected");
          await page.keyboard.press("Escape");
          await page.locator("[data-month-day] > div > button").nth(9).hover();
          await page.waitForTimeout(300);
          await s.shot("33-month-day-number-hover");
        }
        for (let i = 0; i < 2; i++) {
          await page.locator('button[aria-label^="Previous"]').click();
          await page.waitForTimeout(300);
        }
        await page.mouse.move(5, 400);
        await s.shot("35-month-empty-month");
        await s.key("t");
        await page.waitForTimeout(400);
      });

      // year
      await s.key("y");
      await s.attempt("36-year-states", async () => {
        if (desktop) {
          await page.locator("[data-year-day]").nth(40).hover();
          await page.waitForTimeout(300);
          await s.shot("36-year-day-hover");
          await page.locator("[data-year-month] > button").nth(2).hover();
          await page.waitForTimeout(300);
          await s.shot("36b-year-month-title-hover");
        }
        await page.locator("[data-year-day][tabindex='0']").focus();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowLeft");
        await page.waitForTimeout(300);
        await s.shot("37-year-day-focus");
      });
      if (desktop) await draftShot(s, "38-week-draft-drag");
      await s.close();
    }
  }
}

// 20–27 — a dense store (3000 events over a year, ~8 a day)
if (want("dense")) {
  for (const scheme of SCHEMES) {
    for (const width of [375, 768, 1440]) {
      const s = await open({ scheme, width, query: "?events=3000" });
      const { page } = s;
      await s.key("w");
      await s.shot("20-dense-week");
      if (width === 1440) {
        await s.key("3");
        await s.shot("26-dense-3day");
      }
      await s.key("d");
      await s.shot("21-dense-day");
      await s.key("m");
      await s.shot("22-dense-month");
      await s.attempt("23-dense-month-more-open", async () => {
        const more = page.locator("[data-month-day] [data-cal-more]").nth(8);
        if (await more.count()) {
          await more.click();
          await page.waitForTimeout(500);
          await s.shot("23-dense-month-more-open");
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
          const res = await page.evaluate(contrastProbe, [["month +N more", "[data-month-day] [data-cal-more]"]]);
          report.contrast.push(...res.map((r) => ({ shot: `22-dense-month--${s.tag}`, ...r })));
        } else report.notes.push(`[${G}] no month "+N more" at ${s.tag}`);
      });
      await s.key("a");
      await s.shot("24-dense-agenda");
      await s.key("y");
      await s.shot("25-dense-year");
      const res = await page.evaluate(contrastProbe, [
        ["year day number on the densest bucket", '[data-year-day][style*="26%"]'],
        ["year day number on bucket 3", '[data-year-day][style*="19%"]'],
      ]);
      report.contrast.push(...res.map((r) => ({ shot: `25-dense-year--${s.tag}`, ...r })));
      await s.close();
    }
  }
}

// 27 — the all-day lane's own overflow needs four stacked banners: a heavier store
if (want("dense")) {
  for (const scheme of SCHEMES) {
    for (const width of [1440, 375]) {
      const s = await open({ scheme, width, query: "?events=14000" });
      const { page } = s;
      await s.key(width === 1440 ? "w" : "d");
      await s.attempt("27-dense-lane-more-open", async () => {
        for (let i = 0; i < 6 && !(await page.locator("[data-cal-lane] [data-cal-more]").count()); i++) {
          await page.locator('button[aria-label^="Next"]').click();
          await page.waitForTimeout(400);
        }
        const more = page.locator("[data-cal-lane] [data-cal-more]").first();
        if (await more.count()) {
          await page.mouse.move(5, 400);
          await s.shot("27a-dense-lane-overflow");
          await more.click();
          await page.waitForTimeout(500);
          await s.shot("27-dense-lane-more-open");
          const res = await page.evaluate(contrastProbe, [["lane +N more", "[data-cal-lane] [data-cal-more]"]]);
          report.contrast.push(...res.map((r) => ({ shot: `27a-dense-lane-overflow--${s.tag}`, ...r })));
          await page.keyboard.press("Escape");
        } else report.notes.push(`[${G}] no all-day "+N more" within six ranges at ${s.tag}`);
      });
      await s.close();
    }
  }
}

// 28 — coarse-pointer tablet: where the "+N more" controls land under `@media (pointer: coarse)`
if (want("touch")) {
  for (const scheme of SCHEMES) {
    const s = await open({ scheme, width: 768, query: "?events=3000", touch: true });
    await s.key("m");
    await s.shot("28-month-more-touch");
    const placed = await s.page.evaluate(() =>
      [...document.querySelectorAll("[data-month-day] [data-cal-more]")].slice(0, 4).map((el) => {
        const r = el.getBoundingClientRect();
        const cell = el.closest("[data-month-day]").getBoundingClientRect();
        return {
          position: getComputedStyle(el).position,
          fromCellLeft: Math.round(r.left - cell.left),
          fromCellRight: Math.round(cell.right - r.right),
          overhangsCellBottom: Math.round(r.bottom - cell.bottom),
        };
      }),
    );
    report.notes.push(`[${G}] month "+N more" on a coarse pointer at ${s.tag}: ${JSON.stringify(placed[0] ?? null)}`);
    await s.close();
  }
}

// 40 — second time-zone column, set the only way the demo exposes it: the onboarding dialog
if (want("multitz")) {
  for (const scheme of SCHEMES) {
    for (const width of [1440, 375]) {
      const s = await open({ scheme, width, onboarded: false });
      const { page } = s;
      await s.attempt("40-multitz-week", async () => {
        for (let i = 0; i < 6; i++) {
          if (await page.getByText("Second time column").count()) break;
          await page.getByRole("button", { name: "Next", exact: true }).click();
          await page.waitForTimeout(350);
        }
        await page.locator('label:has-text("Second time column") [data-slot="select-trigger"]').click();
        await page.waitForTimeout(400);
        await page.getByRole("option", { name: /Kolkata|India|Mumbai/ }).first().click().catch(async () => {
          await page.getByRole("option").nth(3).click();
        });
        await page.waitForTimeout(300);
        for (let i = 0; i < 4; i++) {
          const done = page.getByRole("button", { name: "Start planning" });
          if (await done.count()) {
            await done.click();
            break;
          }
          await page.getByRole("button", { name: "Next", exact: true }).click();
          await page.waitForTimeout(350);
        }
        await page.waitForTimeout(700);
        await s.shot("40-multitz-week");
        const res = await page.evaluate(contrastProbe, [
          ["zone caption", ".text-3xs.uppercase"],
          ["foreign-zone hour label", "[data-cal-scroll] span.text-2xs > span.text-muted-foreground"],
        ]);
        report.contrast.push(...res.map((r) => ({ shot: `40-multitz-week--${s.tag}`, ...r })));
        if (width === 1440) {
          await s.key("3");
          await s.shot("41-multitz-3day");
        }
      });
      await s.close();
    }
  }
}

// 50–51 — built-in themes at 1440
if (want("themes")) {
  for (const scheme of SCHEMES) {
    for (const theme of THEMES) {
      const s = await open({ scheme, width: 1440, theme });
      await s.key("w");
      await s.shot(`50-theme-${theme}-week`);
      if (["paper", "terminal", "ultraviolet", "calcom", "graphite", "solarized"].includes(theme)) {
        await s.key("m");
        await s.shot(`51-theme-${theme}-month`);
        await s.key("y");
        await s.shot(`52-theme-${theme}-year`);
        await s.attempt(`53-theme-${theme}-picker`, async () => {
          await s.page.locator('button[aria-label*="jump to a month"]').click();
          await s.page.waitForTimeout(500);
          await s.shot(`53-theme-${theme}-picker`, { clip: { x: 700, y: 0, width: 740, height: 320 } });
          await s.page.keyboard.press("Escape");
        });
      }
      await s.close();
    }
  }
}

// 54 — the draft block and now-line under themes that move the accent away from blue/red
if (want("draft")) {
  for (const scheme of SCHEMES) {
    for (const theme of ["forest", "terminal", "paper"]) {
      const s = await open({ scheme, width: 1440, theme });
      await draftShot(s, `54-theme-${theme}-draft`);
      await s.close();
    }
  }
}

// 60 — <CalendarList> is not mounted in /demo; the team-schedule docs example is where it renders
if (want("list")) {
  ran.add(G);
  for (const scheme of SCHEMES) {
    for (const width of [1440, 375]) {
      const vp = VIEWPORTS[width];
      const ctx = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        deviceScaleFactor: 2,
        colorScheme: scheme,
        reducedMotion: "reduce",
      });
      const page = await ctx.newPage();
      await page.addInitScript((scheme) => localStorage.setItem("kloq-scheme", scheme), scheme);
      try {
        await page.goto(`${BASE}/docs/examples/team-schedule`, { timeout: 90_000, waitUntil: "domcontentloaded" });
        const list = page.locator('[data-craft="calendar-list"]').first();
        await list.waitFor({ timeout: 30_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
        await list.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        const file = `60-calendar-list--${scheme}-${width}.png`;
        await list.screenshot({ path: path.join(OUT, file) });
        shotCount++;
        report.shots.push({ file, note: "element shot from /docs/examples/team-schedule" });
        if (width === 1440) {
          await list.locator("label").first().hover();
          await page.waitForTimeout(300);
          const hover = `60b-calendar-list-row-hover--${scheme}-${width}.png`;
          await list.screenshot({ path: path.join(OUT, hover) });
          shotCount++;
          report.shots.push({ file: hover, note: "element shot from /docs/examples/team-schedule" });
        }
      } catch (e) {
        report.failures.push({ group: G, state: `60-calendar-list--${scheme}-${width}`, error: String(e.message ?? e).split("\n")[0].slice(0, 300) });
      }
      await ctx.close();
    }
  }
}

// 70 — render cost of each view on a heavy store (no screenshots beyond one agenda frame; numbers land in the report)
if (want("perf")) {
  report.perf = [];
  ran.add(G);
  for (const count of [3000, 50000]) {
    const s = await open({ scheme: "light", width: 1440, query: `?events=${count}` });
    const { page } = s;
    for (const [name, k] of [["week", "w"], ["day", "d"], ["month", "m"], ["agenda", "a"], ["year", "y"], ["week-again", "w"]]) {
      await s.focusCalendar();
      const t0 = Date.now();
      const ms = await page.evaluate(async (k) => {
        const t = performance.now();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return Math.round(performance.now() - t);
      }, k);
      await page.waitForTimeout(400);
      const dom = await page.evaluate(() => {
        const root = document.querySelector("[data-kloq-root] header")?.closest("[data-kloq-root]");
        return {
          nodes: root ? root.querySelectorAll("*").length : 0,
          events: document.querySelectorAll("[data-cal-event]").length,
          stickyBlur: document.querySelectorAll("h3.sticky").length,
        };
      });
      report.perf.push({ store: count, view: name, keyToPaintMs: ms, wallMs: Date.now() - t0, ...dom });
    }
    if (count === 50000) {
      await s.key("a");
      await s.shot("70-stress-50k-agenda");
    }
    await s.close();
  }
}

// 80–81 — the date-neutral frame and what hydration does to it, across clocks and zones
if (want("hydration")) {
  ran.add(G);
  report.hydration = [];
  report.vitals = [];
  const DAY = 86_400_000;
  const cases = [
    ["control", {}, 0],
    ["plus9d", {}, 9],
    ["plus40d", {}, 40],
    ["tokyo", { timezoneId: "Asia/Tokyo" }, 0],
    ["kiritimati", { timezoneId: "Pacific/Kiritimati" }, 0],
    ["fr", { locale: "fr-FR" }, 0],
  ];
  for (const [name, opts, shift] of cases) {
    for (const url of ["/demo", "/docs/constraints", "/docs/playground", "/docs", "/"]) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light", ...opts });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 200)}`));
      page.on("console", (m) => {
        if (m.type() === "error" || /hydrat/i.test(m.text())) errors.push(m.text().slice(0, 200));
      });
      if (shift) await page.clock.setFixedTime(new Date(Date.now() + shift * DAY));
      await page.addInitScript(() => {
        localStorage.setItem("kloq-demo-onboarded", "1");
        localStorage.setItem("kloq-scheme", "light");
      });
      let entry = { case: name, url };
      try {
        await page.goto(`${BASE}${url}`, { timeout: 90_000, waitUntil: "domcontentloaded" });
        await page.waitForSelector("[data-cal-day-header], [data-month-day]", { timeout: 60_000 });
        await page.waitForTimeout(1500);
        entry = {
          ...entry,
          ...(await page.evaluate(() => {
            const root = [...document.querySelectorAll("[data-kloq-root]")].find((r) =>
              r.querySelector("[data-cal-day-header]"),
            );
            if (!root) return { missing: true };
            const today = new Date();
            const heads = [...root.querySelectorAll("[data-cal-day-header]")].map((h) => h.textContent.replace(/\s+/g, ""));
            const pill = root.querySelector("[data-cal-day-header] .bg-primary")?.textContent ?? null;
            return {
              clientDay: today.getDate(),
              headers: heads.join(" "),
              todayPill: pill,
              // the page may pin its own date; only an undated calendar has to show the client's today
              pillIsClientToday: pill === null ? null : Number(pill) === today.getDate(),
              title: root.querySelector('button[aria-label*="jump to a month"]')?.textContent ?? null,
              region: root.querySelector('[role="region"]')?.getAttribute("aria-label") ?? null,
            };
          })),
        };
        if (url === "/demo") {
          await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
          await page.screenshot({ path: path.join(OUT, `80-hydration-${name}--light-1440.png`) });
          shotCount++;
          report.shots.push({ file: `80-hydration-${name}--light-1440.png`, consoleErrors: [...errors] });
        }
      } catch (e) {
        entry.error = String(e.message ?? e).split("\n")[0].slice(0, 200);
      }
      report.hydration.push({ ...entry, errors });
      await ctx.close();
    }
  }
  // what a visitor gets before any script runs
  for (const [scheme, width] of [["light", 390], ["dark", 390], ["light", 1440]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/demo`, { timeout: 90_000, waitUntil: "load" });
    const file = `81-frame-nojs--${scheme}-${width}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    shotCount++;
    const frame = await page.evaluate(() => ({
      toolbarHeight: Math.round(document.querySelector("[data-kloq-root] header").getBoundingClientRect().height),
      regionVisibility: getComputedStyle(document.querySelector('[role="region"]')).visibility,
      text: document.querySelector('[role="region"]').textContent.replace(/\s+/g, " ").slice(0, 60),
    }));
    report.shots.push({ file, ...frame, consoleErrors: [] });
    await ctx.close();
  }
  // layout shift from the neutral frame to the hydrated calendar
  for (const width of [390, 1440]) {
    for (let run = 0; run < 3; run++) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, hasTouch: width < 640, isMobile: width < 640 });
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        localStorage.setItem("kloq-demo-onboarded", "1");
        window.__cls = 0;
        window.__shifts = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries())
            if (!e.hadRecentInput) {
              window.__cls += e.value;
              window.__shifts.push((e.sources || []).slice(0, 2).map((s) => `${s.node?.nodeName}.${String(s.node?.className || "").slice(0, 40)}`).join(" + "));
            }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(`${BASE}/demo`, { timeout: 90_000, waitUntil: "load" });
      await page.waitForSelector("[data-cal-event]", { timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(2500);
      report.vitals.push({
        width,
        run,
        ...(await page.evaluate(() => ({
          cls: Math.round(window.__cls * 10000) / 10000,
          shifts: window.__shifts,
          toolbarHeight: Math.round(document.querySelector("[data-kloq-root] header").getBoundingClientRect().height),
          view: document.querySelector('button[aria-label$="calendar view"]')?.textContent,
        }))),
      });
      await ctx.close();
    }
  }
}

// 82 — one x for the steppers at every width, across views, steps and the longest title
if (want("toolbar")) {
  report.toolbar = [];
  for (const width of [320, 375, 768, 1440]) {
    const vp = { w: width, h: 800, dpr: width < 500 ? 2 : 1, touch: width < 500 };
    VIEWPORTS[width] ??= vp;
    const s = await open({ scheme: "light", width });
    const { page } = s;
    const prevX = () =>
      page.evaluate(() => {
        const r = document.querySelector('button[aria-label^="Previous"]').getBoundingClientRect();
        return Math.round(r.left * 10) / 10;
      });
    const xs = {};
    for (const [name, k] of [["week", "w"], ["day", "d"], ["month", "m"], ["year", "y"], ["agenda", "a"]]) {
      await s.key(k);
      xs[name] = await prevX();
      if (name === "agenda" || name === "day") await s.shot(`82-toolbar-${name}`);
    }
    // fourteen consecutive day steps: every title length a fortnight has
    await s.key("d");
    const steps = new Set();
    for (let i = 0; i < 14; i++) {
      await page.locator('button[aria-label^="Next"]').click();
      await page.waitForTimeout(120);
      steps.add(await prevX());
    }
    // the longest long-form title: a Wednesday in September
    await page.evaluate(() => {});
    let longest = null;
    for (let i = 0; i < 400 && width === 1440; i++) {
      const title = await page.locator('button[aria-label*="jump to a month"]').textContent();
      if (/Wednesday, September/.test(title ?? "")) {
        longest = { title, prevX: await prevX() };
        await s.shot("82-toolbar-long-title");
        break;
      }
      await page.locator('button[aria-label^="Previous"]').click();
      await page.waitForTimeout(40);
    }
    const bar = await page.evaluate(() => Math.round(document.querySelector("[data-kloq-root] header").getBoundingClientRect().height));
    report.toolbar.push({ width, prevXByView: xs, prevXOverDaySteps: [...steps], longest, toolbarHeight: bar });
    await s.close();
  }
  // the stock <KloqToolbar> in a ~333px box: nav and Reset on one row
  for (const url of ["/docs", "/docs/playground"]) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    try {
      await page.goto(`${BASE}${url}`, { timeout: 90_000, waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-cal-day-header], [data-month-day]", { timeout: 60_000 });
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await page.waitForTimeout(1200);
      // the calendar's own bar, not the site header (the page body is a kloq root too)
      const bar = page.locator('[data-kloq-root]:has(> [role="region"]) > header').first();
      await bar.scrollIntoViewIfNeeded();
      const m = await bar.evaluate((el) => {
        const tops = new Set([...el.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2)));
        return { width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height), rows: tops.size };
      });
      const file = `82-toolbar-stock${url.replace(/\//g, "-")}--light-375.png`;
      await bar.screenshot({ path: path.join(OUT, file) });
      shotCount++;
      report.shots.push({ file, consoleErrors: [] });
      report.toolbar.push({ url, stock: m });
    } catch (e) {
      report.failures.push({ group: G, state: `82-toolbar-stock ${url}`, error: String(e.message ?? e).split("\n")[0].slice(0, 200) });
    }
    await ctx.close();
  }
}

// 83 — every event reachable with arrow keys, in every view
if (want("keys")) {
  report.keys = [];
  const s = await open({ scheme: "light", width: 1440, query: "?events=3000" });
  const { page } = s;
  const walk = async (key, max) => {
    const seen = new Set();
    let more = 0;
    let hiddenSelected = 0;
    const start = await page.evaluate(() => document.querySelector("[data-cal-event][aria-pressed='true']")?.getAttribute("data-cal-event"));
    if (start) seen.add(start);
    for (let i = 0; i < max; i++) {
      await page.keyboard.press(key);
      await page.waitForTimeout(25);
      const st = await page.evaluate(() => {
        const sel = document.querySelector("[data-cal-event][data-selected], [data-cal-event][aria-pressed='true']");
        const active = document.activeElement;
        return {
          id: sel?.getAttribute("data-cal-event") ?? null,
          onMore: !!active?.matches?.("[data-cal-more]"),
          focusOnRegion: active?.getAttribute?.("role") === "region",
        };
      });
      if (st.onMore) more++;
      if (st.focusOnRegion && !st.id) hiddenSelected++;
      if (st.id) seen.add(st.id);
    }
    return { reached: seen.size, stopsOnMore: more, selectionLost: hiddenSelected };
  };
  const total = (sel) => page.evaluate((q) => new Set([...document.querySelectorAll(q)].map((e) => e.getAttribute("data-cal-event"))).size, sel);

  await s.key("w");
  await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowUp");
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowLeft");
  const lane = await walk("ArrowRight", 12);
  report.keys.push({ view: "week lane", chips: await total("[data-cal-lane] [data-cal-event]"), ...lane });
  await s.shot("83-keys-week-lane");
  await page.keyboard.press("Escape");

  await s.key("m");
  await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 320; i++) await page.keyboard.press("ArrowUp");
  const month = await walk("ArrowDown", 520);
  report.keys.push({ view: "month", chips: await total('[role="table"] [data-cal-event]'), ...month });
  await s.shot("83-keys-month");
  await page.keyboard.press("Escape");

  await s.key("a");
  await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowUp");
  const agenda = await walk("ArrowDown", 260);
  report.keys.push({ view: "agenda", rows: await total("button[data-cal-event]"), ...agenda });
  await s.shot("83-keys-agenda");
  await s.close();
}

// 84 — year heat cells keep 4.5:1 under every theme
if (want("heat")) {
  report.heat = [];
  for (const scheme of SCHEMES) {
    for (const theme of [null, ...THEMES]) {
      const s = await open({ scheme, width: 1440, theme: theme ?? undefined, query: "?events=3000" });
      await s.key("y");
      const res = await s.page.evaluate(contrastProbe, [
        ["bucket 1", '[data-year-day][style*="7%"]'],
        ["bucket 2", '[data-year-day][style*="13%"]'],
        ["bucket 3", '[data-year-day][style*="19%"]'],
        ["bucket 4", '[data-year-day][style*="26%"]'],
        ["empty day", "[data-year-day]:not([style]):not([aria-current])"],
      ]);
      const found = res.filter((r) => !r.missing);
      report.heat.push({
        theme: theme ?? "coss",
        scheme,
        min: Math.min(...found.filter((r) => r.label !== "empty day").map((r) => r.ratio)),
        emptyDay: found.find((r) => r.label === "empty day")?.ratio ?? null,
        byBucket: Object.fromEntries(found.map((r) => [r.label, r.ratio])),
      });
      if (["solarized", "tokyo-night", "one"].includes(theme)) await s.shot(`84-heat-${theme}-year`);
      await s.close();
    }
  }
}

// 85 — the stock nav inside every docs example's own toolbar: wraps around, never squeezed
if (want("examples")) {
  ran.add(G);
  report.examples = [];
  const SLUGS = [
    "app-shell", "booking-page", "commands-and-keys", "conference-agenda", "custom-event-block",
    "custom-persistence", "ics-import-export", "linked-calendars", "multi-timezone", "quick-add-planner",
    "range-fetching", "recurring-events", "room-booking", "server-sync", "shift-roster", "team-schedule", "url-state",
  ];
  for (const width of [320, 375, 768]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    for (const slug of SLUGS) {
      const entry = { slug, width };
      try {
        await page.goto(`${BASE}/docs/examples/${slug}`, { timeout: 90_000, waitUntil: "domcontentloaded" });
        await page.waitForSelector('button[aria-label^="Previous"]', { timeout: 45_000 });
        await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
        await page.waitForTimeout(900);
        const bars = await page.evaluate(() => {
          const out = [];
          for (const prev of document.querySelectorAll('button[aria-label^="Previous"]')) {
            const nav = prev.parentElement.parentElement;
            // the toolbar is the nearest ancestor that holds more than the nav, else the nav's parent
            let bar = nav.parentElement;
            while (bar && bar.children.length === 1 && !bar.hasAttribute("data-kloq-root")) bar = bar.parentElement;
            bar.setAttribute("data-audit-bar", String(out.length));
            const title = nav.querySelector('button[aria-label*="jump to a month"]');
            const tr = title?.getBoundingClientRect();
            const span = title?.querySelector("span");
            // leaf controls and text blocks in the bar, for overlap
            const boxes = [...bar.querySelectorAll("button, [role=combobox], input, p, output, label")]
              .filter((el) => el.getClientRects().length && !el.closest("[aria-hidden=true]") && !el.querySelector("button, input"))
              .map((el) => ({ r: el.getBoundingClientRect(), name: (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 24) }));
            const overlaps = [];
            for (let i = 0; i < boxes.length; i++)
              for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i].r, b = boxes[j].r;
                const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (w > 1 && h > 1) overlaps.push(`${boxes[i].name} × ${boxes[j].name}`);
              }
            const br = bar.getBoundingClientRect();
            out.push({
              title: title?.textContent ?? null,
              titleWidth: tr ? Math.round(tr.width) : null,
              truncated: span ? span.scrollWidth > span.clientWidth + 1 : null,
              barHeight: Math.round(br.height),
              overflowsBar: boxes.some((b) => b.r.right > br.right + 1 || b.r.bottom > br.bottom + 1),
              overlaps,
            });
          }
          return out;
        });
        entry.bars = bars;
        const first = page.locator('[data-audit-bar="0"]');
        if (await first.count()) {
          await first.scrollIntoViewIfNeeded();
          const file = `85-example-${slug}-toolbar--light-${width}.png`;
          await first.screenshot({ path: path.join(OUT, file) });
          shotCount++;
          report.shots.push({ file, consoleErrors: [] });
        }
      } catch (e) {
        entry.error = String(e.message ?? e).split("\n")[0].slice(0, 160);
      }
      report.examples.push(entry);
    }
    await ctx.close();
  }
  // 86 — a week forced into a phone-width box (`responsive={false}` on /docs/views): one-letter
  // weekday headers and title-only blocks
  {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 900 }, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    try {
      await page.goto(`${BASE}/docs/views`, { timeout: 90_000, waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-cal-day-header]", { timeout: 45_000 });
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await page.waitForTimeout(1200);
      const cal = page.locator('[data-kloq-root]:has(> [role="region"])').first();
      await cal.scrollIntoViewIfNeeded();
      const file = "86-narrow-week-docs-views--light-375.png";
      await cal.screenshot({ path: path.join(OUT, file) });
      shotCount++;
      report.shots.push({ file, consoleErrors: [] });
      report.examples.push({
        slug: "docs/views",
        width: 375,
        week: await cal.evaluate((root) => ({
          columnWidth: Math.round(root.querySelector("[data-cal-day-header]")?.getBoundingClientRect().width ?? 0),
          cramped: !!root.querySelector("[data-cramped]"),
        })),
      });
    } catch (e) {
      report.failures.push({ group: G, state: "86-narrow-week-docs-views", error: String(e.message ?? e).split("\n")[0].slice(0, 160) });
    }
    await ctx.close();
  }
}

await browser.close();

const reportFile = path.join(OUT, "_report.json");
if (fs.existsSync(reportFile)) {
  const prev = JSON.parse(fs.readFileSync(reportFile, "utf8"));
  const keep = (name) => !ran.has(groupOf(name));
  report.shots.unshift(...(prev.shots ?? []).filter((x) => keep(x.file)));
  report.contrast.unshift(...(prev.contrast ?? []).filter((x) => keep(x.shot)));
  report.targets.unshift(...(prev.targets ?? []).filter((x) => keep(x.shot)));
  report.failures.unshift(...(prev.failures ?? []).filter((x) => !ran.has(x.group)));
  report.notes.unshift(...(prev.notes ?? []).filter((x) => !ran.has(/^\[(\w+)\]/.exec(x)?.[1])));
  for (const key of ["perf", "hydration", "vitals", "toolbar", "keys", "heat", "examples"])
    if (!report[key] && prev[key]) report[key] = prev[key];
}
report.shots.sort((a, b) => a.file.localeCompare(b.file));
report.screenshots = report.shots.length;
fs.writeFileSync(reportFile, JSON.stringify(report, null, 1));

const overflow = report.shots.filter((s) => s.overflowX).map((s) => s.file);
const errored = report.shots.filter((s) => s.consoleErrors?.length);
console.log(`${shotCount} screenshots this run, ${report.screenshots} in the report → ${OUT}`);
console.log(`horizontal overflow: ${overflow.length ? overflow.join(", ") : "none"}`);
console.log(`shots with console errors: ${errored.length}`);
for (const s of errored.slice(0, 12)) console.log(`  ${s.file}: ${s.consoleErrors[0]}`);
console.log(`failed states: ${report.failures.length}`);
for (const f of report.failures) console.log(`  ${f.state}: ${f.error}`);
for (const n of report.notes) console.log(`note: ${n}`);
