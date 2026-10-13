// Round-2 independent re-audit probe for area `kloq-views`.
//
//   ONLY=highs,contrast,year,phone,toolbar,keys,docs,themes,perf,consistency,stale,extra node screenshots/audit/_scripts/verify-kloq-views.mjs
//   (groups are independent; run them as separate processes — the shared dev server is slow — each merges into the report)
//   → screenshots/audit/round-2/kloq-views/verify-NN-…--<scheme>-<width>.png
//   → screenshots/audit/round-2/kloq-views/verify-report.json  (merged per group)
//
// Read-only against the shared dev server; writes only verify-* files.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "../round-2/kloq-views");
const REPORT = path.join(OUT, "verify-report.json");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (g) => !ONLY || ONLY.has(g);

// groups run as separate processes in parallel: merge own keys into whatever is on disk
const report = {};
const save = () => {
  const disk = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, "utf8")) : {};
  fs.writeFileSync(REPORT, JSON.stringify({ ...disk, ...report }, null, 1));
};

const browser = await chromium.launch();
const fixedNow = new Date();
fixedNow.setHours(10, 30, 0, 0);

async function open({
  scheme = "light",
  width = 1440,
  height,
  theme,
  url = "/demo",
  touch = false,
  dpr,
  onboarded = true,
  js = true,
  locale,
  timezoneId,
  reducedMotion = "reduce",
  fixTime = true,
  init,
  wait = true,
  waitUntil = "domcontentloaded",
}) {
  const h = height ?? (width <= 400 ? 812 : width <= 768 ? 1024 : width === 1024 ? 768 : 900);
  const ctx = await browser.newContext({
    viewport: { width, height: h },
    deviceScaleFactor: dpr ?? (touch ? 2 : 1),
    hasTouch: touch,
    isMobile: touch,
    colorScheme: scheme,
    reducedMotion,
    javaScriptEnabled: js,
    ...(locale ? { locale } : {}),
    ...(timezoneId ? { timezoneId } : {}),
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 600));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 600)}`));
  if (fixTime && js) await page.clock.setFixedTime(fixedNow);
  if (js)
    await page.addInitScript(
      ({ scheme, theme, onboarded }) => {
        try {
          if (onboarded) localStorage.setItem("kloq-demo-onboarded", "1");
          localStorage.setItem("kloq-scheme", scheme);
          if (theme) localStorage.setItem("kloq-theme", theme);
          localStorage.removeItem("kloq:design-panel:v1");
        } catch {}
      },
      { scheme, theme, onboarded },
    );
  if (init) await init(page, ctx);
  await page.goto(`${BASE}${url}`, { timeout: 180_000, waitUntil });
  if (wait && js) {
    await page
      .waitForSelector("[data-cal-canvas], [data-month-day], [data-year-day], [data-agenda-day]", { timeout: 120_000 })
      .catch(() => {});
    // the shared dev server hydrates slowly: events only exist after hydration
    if (url.startsWith("/demo") && onboarded)
      await page.waitForSelector("[data-cal-event]", { timeout: 180_000 }).catch(() => errors.push("verify: no [data-cal-event] after 180s"));
    if (/[?&]events=/.test(url))
      await page.getByText(/events in store|loaded/).first().waitFor({ timeout: 120_000 }).catch(() => errors.push("verify: stress label never appeared"));
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await page.waitForTimeout(900);
  }
  const tag = `${scheme}-${width}`;
  const shot = async (name, opts = {}) => {
    const file = `verify-${name}--${tag}.png`;
    await page.screenshot({ path: path.join(OUT, file), ...opts });
    return file;
  };
  const focusCalendar = () => page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
  const key = async (k) => {
    await focusCalendar();
    await page.keyboard.press(k);
    await page.waitForTimeout(500);
  };
  return { page, ctx, shot, key, tag, errors, focusCalendar, close: () => ctx.close() };
}

const nav = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: Math.round(r.left * 10) / 10,
        y: Math.round(r.top * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
        font: `${cs.fontSize}/${cs.fontWeight}`,
        border: cs.borderTopColor,
        text: (el.textContent || "").trim().slice(0, 40),
      };
    };
    const bar = document.querySelector("[data-kloq-root] header");
    return {
      prev: box(document.querySelector('button[aria-label^="Previous"]')),
      next: box(document.querySelector('button[aria-label^="Next"]')),
      today: box([...(bar?.querySelectorAll("button") ?? [])].find((b) => b.textContent.trim() === "Today")),
      title: box(document.querySelector('button[aria-label*="jump to a month"]')),
      switcher: box(document.querySelector('button[aria-label$="calendar view"]')),
      toolbarH: bar ? Math.round(bar.getBoundingClientRect().height) : null,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });

// every visible text node in `root`: effective colour over the composited background
const contrastSweep = (rootSel) => {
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
  const root = document.querySelector(rootSel) ?? document.body;
  const seen = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    if (el.closest(".sr-only, [hidden]")) continue;
    // skip clipped sr-only style boxes
    if (r.width <= 1 && r.height <= 1) continue;
    let opacity = 1;
    const chain = [];
    for (let n = el; n; n = n.parentElement) {
      chain.unshift(n);
      opacity *= Number(getComputedStyle(n).opacity);
    }
    if (opacity === 0) continue;
    cx.clearRect(0, 0, 1, 1);
    paint(document.documentElement.classList.contains("dark") ? "#000" : "#fff");
    for (const n of chain) {
      const b = getComputedStyle(n).backgroundColor;
      paint(b);
    }
    const bg = [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    cx.globalAlpha = opacity;
    paint(cs.color);
    cx.globalAlpha = 1;
    const fg = [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    const ratio = Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
    const cls = (el.getAttribute("class") || "").split(/\s+/).filter((c) => /^(text-|bg-|font-)/.test(c)).join(" ");
    const sig = `${el.tagName.toLowerCase()}|${cls}|${cs.fontSize}|${el.closest("[data-cal-event]") ? "in-event" : ""}|${el.closest("[data-year-day]") ? "year-day" : ""}`;
    const prev = seen.get(sig);
    if (!prev || ratio < prev.ratio)
      seen.set(sig, { sig, ratio, fg: fg.join(","), bg: bg.join(","), fontSize: cs.fontSize, weight: cs.fontWeight, text: t.textContent.trim().slice(0, 24), n: (prev?.n ?? 0) + 1 });
    else prev.n++;
  }
  return [...seen.values()].sort((a, b) => a.ratio - b.ratio);
};

const setTheme = (page, theme, dark) =>
  page.evaluate(
    ({ theme, dark }) => {
      const d = document.documentElement;
      if (theme && theme !== "coss") d.setAttribute("data-kloq-theme", theme);
      else d.removeAttribute("data-kloq-theme");
      d.classList.toggle("dark", dark);
    },
    { theme, dark },
  );

const THEMES = [
  "coss", "midnight", "paper", "forest", "ultraviolet", "terminal", "rose",
  "dracula", "nord", "tokyo-night", "catppuccin", "gruvbox", "solarized", "one",
  "calcom", "graphite", "ember", "geist", "ivory",
];

// ───────────────────────────────────────────────────────────────── highs
if (want("highs")) {
  const R = (report.highs = {});

  // VIEW-35 — touch "+N more" in month (768 + 1024 touch) and lane (375 touch)
  R.view35 = [];
  for (const scheme of ["light", "dark"]) {
    for (const width of [768, 1024]) {
      const s = await open({ scheme, width, touch: true, url: "/demo?events=3000" });
      await s.key("m");
      await s.page.waitForTimeout(500);
      const m = await s.page.evaluate(() =>
        [...document.querySelectorAll("[data-month-day] [data-cal-more]")].map((el) => {
          const r = el.getBoundingClientRect();
          const c = el.closest("[data-month-day]").getBoundingClientRect();
          const chips = [...el.closest('[role="row"]').querySelectorAll("button[data-cal-event]")]
            .map((b) => b.getBoundingClientRect())
            .filter((b) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top);
          return {
            pos: getComputedStyle(el).position,
            w: Math.round(r.width),
            h: Math.round(r.height),
            rightGap: Math.round(c.right - r.right),
            insideCell: r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5 && r.left >= c.left - 0.5,
            bottomOverhang: Math.round(r.bottom - c.bottom),
            overlapsChips: chips.length,
            after: getComputedStyle(el, "::after").position,
          };
        }),
      );
      const bad = m.filter((x) => x.pos !== "absolute" || !x.insideCell || x.overlapsChips);
      R.view35.push({ where: `month touch ${s.tag}`, triggers: m.length, bad: bad.length, sample: m[0], badSample: bad.slice(0, 3) });
      await s.shot("01-month-more-touch", {});
      // tap one
      const first = s.page.locator("[data-month-day] [data-cal-more]").first();
      await first.tap().catch(() => {});
      await s.page.waitForTimeout(500);
      R.view35.push({ where: `month touch tap ${s.tag}`, expanded: await first.getAttribute("aria-expanded") });
      await s.shot("01b-month-more-touch-open", {});
      await s.close();
    }
    for (const width of [375, 320]) {
      const s = await open({ scheme, width, touch: true, url: "/demo?events=14000" });
      await s.key("d");
      const lane = await s.page.evaluate(() => {
        const el = document.querySelector("[data-cal-lane] [data-cal-more]");
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const l = document.querySelector("[data-cal-lane]").getBoundingClientRect();
        const overl = [...document.querySelectorAll("[data-cal-lane] [data-cal-event]")]
          .map((b) => b.getBoundingClientRect())
          .filter((b) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top).length;
        return {
          pos: getComputedStyle(el).position,
          w: Math.round(r.width), h: Math.round(r.height),
          rightGap: Math.round(l.right - r.right), bottomGap: Math.round(l.bottom - r.bottom),
          overlapsChips: overl,
          afterPos: getComputedStyle(el, "::after").position,
          afterInset: getComputedStyle(el, "::after").inset,
          text: el.textContent,
        };
      });
      R.view35.push({ where: `lane touch ${s.tag}`, lane });
      await s.shot("02-lane-more-touch", { clip: { x: 0, y: 0, width, height: 260 } });
      const t = s.page.locator("[data-cal-lane] [data-cal-more]").first();
      if (await t.count()) {
        await t.tap().catch(() => {});
        await s.page.waitForTimeout(500);
        R.view35.push({ where: `lane touch tap ${s.tag}`, expanded: await t.getAttribute("aria-expanded") });
        await s.shot("02b-lane-more-touch-open", { clip: { x: 0, y: 0, width, height: 420 } });
      }
      await s.close();
    }
  }

  // VIEW-34 — mouse click opens the lane overflow; dragging in the lane still works around it
  R.view34 = [];
  for (const scheme of ["light", "dark"]) {
    const s = await open({ scheme, width: 1440, url: "/demo?events=14000" });
    const { page } = s;
    await s.key("w");
    const t = page.locator("[data-cal-lane] [data-cal-more]").first();
    const box = await t.boundingBox();
    R.view34.push({ scheme, trigger: box });
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(500);
    R.view34.push({ scheme, step: "mouse click", expanded: await t.getAttribute("aria-expanded"), popup: await page.locator('[data-slot="popover-popup"]').count() });
    await s.shot("03-lane-more-mouse-open", { clip: { x: 700, y: 0, width: 740, height: 420 } });
    // rows
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('[data-slot="popover-popup"] button')].map((b) => {
        const r = b.getBoundingClientRect();
        return { name: b.getAttribute("aria-label") || b.textContent.trim().slice(0, 40), h: Math.round(r.height), font: getComputedStyle(b).fontSize };
      }),
    );
    R.view34.push({ scheme, rows: rows.slice(0, 4), rowCount: rows.length });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);

    // drag-create in the lane: start in an empty part of the lane, left of the trigger, drag 2 columns
    const lane = await page.locator("[data-cal-lane]").boundingBox();
    const before = await page.locator("[data-cal-lane] [data-cal-event]").count();
    const colW = lane.width / 7;
    const y = lane.y + lane.height - 9; // the +N more strip row
    const x0 = lane.x + colW * 3.5;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    await page.mouse.move(x0 + colW * 0.5, y, { steps: 4 });
    await page.mouse.move(x0 + colW * 1.2, y, { steps: 4 });
    await page.waitForTimeout(200);
    const draftVisible = await page.evaluate(() => {
      const d = document.querySelector("[data-cal-lane-draft]");
      return d ? { hidden: d.hidden, w: Math.round(d.getBoundingClientRect().width), bg: getComputedStyle(d).backgroundColor, border: getComputedStyle(d).borderColor } : null;
    });
    await s.shot("03b-lane-draft-drag", { clip: { x: 0, y: 0, width: 1440, height: 220 } });
    await page.mouse.up();
    await page.waitForTimeout(600);
    const panel = await page.locator('[role="dialog"], [data-cal-panel]').count();
    R.view34.push({ scheme, step: "lane create-drag in strip", draftVisible, panelOrDialog: panel });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);

    // pointerdown ON the trigger then drag: must not start a create-drag
    const b2 = await t.boundingBox();
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await page.mouse.down();
    await page.mouse.move(b2.x - 150, b2.y + b2.height / 2, { steps: 6 });
    await page.waitForTimeout(200);
    const draft2 = await page.evaluate(() => {
      const d = document.querySelector("[data-cal-lane-draft]");
      return d ? { hidden: d.hidden, w: Math.round(d.getBoundingClientRect().width) } : null;
    });
    await page.mouse.up();
    await page.waitForTimeout(400);
    R.view34.push({ scheme, step: "drag starting on trigger", draft: draft2, expanded: await t.getAttribute("aria-expanded").catch(() => null) });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");

    // an existing lane chip still drags (move one column right)
    const chip = page.locator("[data-cal-lane] [data-cal-event]").first();
    const cb = await chip.boundingBox();
    const idAttr = await chip.getAttribute("data-cal-event");
    await page.mouse.move(cb.x + Math.min(40, cb.width / 2), cb.y + cb.height / 2);
    await page.mouse.down();
    await page.mouse.move(cb.x + 40 + colW * 0.5, cb.y + cb.height / 2, { steps: 5 });
    await page.mouse.move(cb.x + 40 + colW, cb.y + cb.height / 2, { steps: 5 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(800);
    const cb2 = await page.locator(`[data-cal-lane] [data-cal-event="${idAttr}"]`).first().boundingBox().catch(() => null);
    R.view34.push({ scheme, step: "chip drag", before: cb && Math.round(cb.x), after: cb2 && Math.round(cb2.x), colW: Math.round(colW) });
    R.view34.push({ scheme, errors: s.errors.slice(0, 5), laneEventsBefore: before });
    await s.close();
  }
  save();
}

// ───────────────────────────────────────────────────────────────── contrast (VIEW-25)
if (want("contrast")) {
  const R = (report.contrast = { below: [], minByTheme: {} });
  for (const width of [1440, 375]) {
    const s = await open({ scheme: "light", width, touch: width === 375, url: "/demo?events=3000" });
    const views = width === 1440 ? [["w", "week"], ["m", "month"], ["y", "year"], ["a", "agenda"]] : [["d", "day"], ["m", "month"], ["y", "year"], ["a", "agenda"]];
    // colours are read mid-flight otherwise: cells carry transition-colors
    await s.page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important}" });
    for (const [k, view] of views) {
      await s.key(k);
      await s.page.mouse.move(2, 2);
      for (const theme of THEMES) {
        for (const dark of [false, true]) {
          await setTheme(s.page, theme, dark);
          await s.page.waitForTimeout(120);
          const res = await s.page.evaluate(contrastSweep, "[data-kloq-root] [role=region], [data-kloq-root]");
          const low = res.filter((r) => r.ratio < 4.5);
          const id = `${theme}/${dark ? "dark" : "light"}`;
          const min = res[0];
          const cur = R.minByTheme[id];
          if (!cur || (min && min.ratio < cur.ratio)) R.minByTheme[id] = { ratio: min?.ratio, view, width, sig: min?.sig, text: min?.text };
          for (const l of low) R.below.push({ theme: id, view, width, ...l });
        }
      }
      await setTheme(s.page, "coss", false);
    }
    await s.close();
  }
  // multi-zone gutter (zone captions + foreign hours) — unthemed both schemes
  for (const scheme of ["light", "dark"]) {
    const s = await open({ scheme, width: 1440 });
    R[`toolbar-${scheme}`] = await s.page.evaluate(contrastSweep, "[data-kloq-root] header");
    await s.close();
  }
  save();
}

// ───────────────────────────────────────────────────────────────── year narrow (VIEW-20)
if (want("year")) {
  const R = (report.year = []);
  for (const scheme of ["light", "dark"]) {
    for (const width of [375, 320, 1440]) {
      const touch = width < 500;
      const s = await open({ scheme, width, touch, height: width === 320 ? 568 : undefined });
      const { page } = s;
      // the Y key
      await s.key("y");
      const viaKey = await page.evaluate(() => ({
        view: document.querySelector('button[aria-label$="calendar view"]')?.textContent?.trim(),
        days: document.querySelectorAll("[data-year-day]").length,
      }));
      await s.shot("10-year", {});
      const m = await page.evaluate(() => {
        const days = [...document.querySelectorAll("[data-year-day]")];
        const rects = days.map((d) => d.getBoundingClientRect());
        const d0 = days[10];
        const cs = getComputedStyle(d0);
        const after = getComputedStyle(d0, "::after");
        const cell = d0.parentElement.getBoundingClientRect();
        const months = [...document.querySelectorAll("[data-year-month]")].map((x) => x.getBoundingClientRect());
        const cols = new Set(months.map((r) => Math.round(r.left))).size;
        const wk = document.querySelector('[data-year-month] [role="columnheader"]');
        const title = document.querySelector("[data-year-month] > button");
        const tr = title.getBoundingClientRect();
        const sc = document.querySelector("[data-year-month]").closest(".overflow-y-auto");
        const legend = [...document.querySelectorAll("span")].find((x) => x.textContent === "Less");
        return {
          cols,
          dayBox: { w: Math.round(rects[10].width * 10) / 10, h: Math.round(rects[10].height * 10) / 10 },
          minDayW: Math.min(...rects.map((r) => r.width)),
          minDayH: Math.min(...rects.map((r) => r.height)),
          cellPitch: { w: Math.round(cell.width * 10) / 10, h: Math.round(cell.height * 10) / 10 },
          dayFont: cs.fontSize,
          afterPos: after.position,
          afterInset: after.inset,
          coarse: matchMedia("(pointer: coarse)").matches,
          weekdayFont: getComputedStyle(wk).fontSize,
          title: { w: Math.round(tr.width), h: Math.round(tr.height), font: getComputedStyle(title).fontSize },
          scrollH: sc?.scrollHeight, clientH: sc?.clientHeight,
          overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          legendFont: legend ? getComputedStyle(legend.parentElement).fontSize : null,
        };
      });
      // the menu
      await s.key("d");
      await page.locator('button[aria-label$="calendar view"]').click();
      await page.waitForTimeout(400);
      const items = await page.evaluate(() =>
        [...document.querySelectorAll('[role="menuitemradio"]')].map((i) => ({
          text: i.textContent.trim(),
          disabled: i.getAttribute("aria-disabled") === "true" || i.hasAttribute("data-disabled"),
          h: Math.round(i.getBoundingClientRect().height),
        })),
      );
      await s.shot("11-view-menu", {});
      await page.getByRole("menuitemradio", { name: /Year/ }).click();
      await page.waitForTimeout(600);
      const viaMenu = await page.evaluate(() => ({
        view: document.querySelector('button[aria-label$="calendar view"]')?.textContent?.trim(),
        days: document.querySelectorAll("[data-year-day]").length,
      }));
      // tap a day → goes to day view
      const d = page.locator("[data-year-day]").nth(40);
      const lbl = await d.getAttribute("aria-label");
      if (touch) await d.tap();
      else await d.click();
      await page.waitForTimeout(600);
      const afterTap = await page.evaluate(() => ({
        view: document.querySelector('button[aria-label$="calendar view"]')?.textContent?.trim(),
        title: document.querySelector('button[aria-label*="jump to a month"]')?.textContent?.trim(),
      }));
      // back to year, scroll to bottom, shot
      await s.key("y");
      await page.evaluate(() => {
        const sc = document.querySelector("[data-year-month]")?.closest(".overflow-y-auto");
        if (sc) sc.scrollTop = sc.scrollHeight;
      });
      await page.waitForTimeout(250);
      await s.shot("12-year-bottom", {});
      // step year: Y-view next
      await page.locator('button[aria-label^="Next"]').click();
      await page.waitForTimeout(500);
      const stepped = await page.evaluate(() => document.querySelector('button[aria-label*="jump to a month"]')?.textContent?.trim());
      // contrast inside year at this width
      const contrast = (await page.evaluate(contrastSweep, "[data-kloq-root] [role=region], [data-kloq-root]")).slice(0, 4);
      R.push({ where: s.tag, viaKey, viaMenu, items, tappedDay: lbl, afterTap, stepped, m, contrast, errors: s.errors.slice(0, 3) });
      await s.close();
    }
  }
  save();
}

// ───────────────────────────────────────────────────────────────── /demo on phones (PERF-14)
if (want("phone")) {
  const R = (report.phone = {});
  // page source: static, no searchParams
  const html = await (await fetch(`${BASE}/demo`)).text();
  R.ssr = {
    bytes: html.length,
    hasRegion: /role="region"/.test(html),
    ssrDayHeaders: (html.match(/data-cal-day-header/g) || []).length,
    ssrEvents: (html.match(/data-cal-event=/g) || []).length,
    invisibleClass: /max-sm:\[&amp;_\[role=region\]\]:invisible|max-sm:\[&_\[role=region\]\]:invisible/.test(html),
  };

  // JS disabled at 390
  for (const scheme of ["light", "dark"]) {
    const s = await open({ scheme, width: 390, height: 844, touch: true, js: false, wait: false });
    await s.page.waitForTimeout(1500);
    const st = await s.page.evaluate(() => {
      const reg = document.querySelector("[role=region]");
      return {
        regionVisibility: reg ? getComputedStyle(reg).visibility : null,
        regionBox: reg ? [Math.round(reg.getBoundingClientRect().width), Math.round(reg.getBoundingClientRect().height)] : null,
        bodyTextLen: document.body.innerText.trim().length,
        visibleText: document.body.innerText.trim().slice(0, 200),
        dark: document.documentElement.classList.contains("dark"),
      };
    }).catch((e) => ({ err: String(e) }));
    R[`nojs-390-${scheme}`] = st;
    await s.shot("20-demo-nojs", {});
    await s.close();
    save();
  }
  // JS disabled at 1440 (desktop sees the SSR week?)
  {
    const s = await open({ scheme: "light", width: 1440, js: false, wait: false });
    await s.page.waitForTimeout(1200);
    R["nojs-1440"] = await s.page.evaluate(() => {
      const reg = document.querySelector("[role=region]");
      return { regionVisibility: reg ? getComputedStyle(reg).visibility : null, events: document.querySelectorAll("[data-cal-event]").length };
    }).catch((e) => ({ err: String(e) }));
    await s.shot("20-demo-nojs", {});
    await s.close();
  }

  // pre-hydration: hold every script, screenshot, then release
  for (const width of [390, 375]) {
    const held = [];
    let release = false;
    const s = await open({
      scheme: "light", width, height: 844, touch: true, wait: false, fixTime: false, waitUntil: "commit",
      init: async (page) => {
        await page.route("**/*.js*", async (route) => {
          if (release) return route.continue();
          held.push(route);
        });
      },
    });
    await s.page.waitForSelector("header", { timeout: 120_000 }).catch(() => {});
    await s.page.waitForTimeout(2500);
    const pre = await s.page.evaluate(() => {
      const reg = document.querySelector("[role=region]");
      return {
        regionVisibility: reg ? getComputedStyle(reg).visibility : null,
        visibleText: document.body.innerText.trim().slice(0, 120),
        headerButtons: [...document.querySelectorAll("header button")].map((b) => b.textContent.trim() || b.getAttribute("aria-label")),
      };
    }).catch((e) => ({ err: String(e) }));
    await s.shot("21-demo-prehydration", {});
    release = true;
    for (const r of held) await r.continue().catch(() => {});
    await s.page.waitForSelector("[data-cal-canvas]", { timeout: 90_000 }).catch(() => {});
    await s.page.waitForTimeout(2500);
    const post = await s.page.evaluate(() => {
      const reg = document.querySelector("[role=region]");
      return { regionVisibility: reg ? getComputedStyle(reg).visibility : null, view: document.querySelector('button[aria-label$="calendar view"]')?.textContent?.trim() };
    });
    R[`prehydration-${width}`] = { pre, post, heldScripts: held.length };
    await s.close();
    save();
  }

  // LCP / CLS / time-to-visible at 390 on the dev server, 5 runs, cold-ish
  R.vitals = [];
  for (let i = 0; i < 5; i++) {
    const s = await open({
      scheme: "light", width: 390, height: 844, touch: true, wait: false, fixTime: false, reducedMotion: "no-preference",
      init: async (page) => {
        await page.addInitScript(() => {
          window.__v = { cls: 0, shifts: [], lcp: 0, lcpEl: null, fcp: 0, visibleAt: null };
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) {
              if (e.hadRecentInput) continue;
              window.__v.cls += e.value;
              window.__v.shifts.push({ t: Math.round(e.startTime), v: Math.round(e.value * 1000) / 1000, src: (e.sources || []).slice(0, 3).map((s) => (s.node?.nodeName || "?") + "." + (s.node?.className?.toString?.().slice(0, 40) || "")) });
            }
          }).observe({ type: "layout-shift", buffered: true });
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) {
              window.__v.lcp = Math.round(e.startTime);
              window.__v.lcpEl = (e.element?.tagName || "?") + ":" + (e.element?.textContent || "").trim().slice(0, 30) + ":" + Math.round(e.size);
            }
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__v.fcp = Math.round(e.startTime);
          }).observe({ type: "paint", buffered: true });
          const tick = () => {
            const reg = document.querySelector("[role=region]");
            if (reg && getComputedStyle(reg).visibility === "visible" && document.querySelector("[data-cal-canvas]")) {
              if (window.__v.visibleAt === null) window.__v.visibleAt = Math.round(performance.now());
            } else requestAnimationFrame(tick);
          };
          document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(tick));
        });
      },
    });
    await s.page.waitForSelector("[data-cal-canvas]", { timeout: 90_000 }).catch(() => {});
    await s.page.waitForTimeout(4000);
    const v = await s.page.evaluate(() => ({ ...window.__v, shifts: window.__v.shifts.slice(0, 8), view: document.querySelector('button[aria-label$="calendar view"]')?.textContent?.trim() }));
    R.vitals.push(v);
    await s.close();
    save();
  }
  // same at 1440 for comparison (2 runs)
  R.vitals1440 = [];
  for (let i = 0; i < 2; i++) {
    const s = await open({
      scheme: "light", width: 1440, wait: false, fixTime: false, reducedMotion: "no-preference",
      init: async (page) => {
        await page.addInitScript(() => {
          window.__v = { cls: 0, lcp: 0, lcpEl: null, fcp: 0 };
          new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__v.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
          new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__v.lcp = Math.round(e.startTime); window.__v.lcpEl = (e.element?.tagName || "?") + ":" + (e.element?.textContent || "").trim().slice(0, 30); } }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__v.fcp = Math.round(e.startTime); }).observe({ type: "paint", buffered: true });
        });
      },
    });
    await s.page.waitForSelector("[data-cal-canvas]", { timeout: 90_000 }).catch(() => {});
    await s.page.waitForTimeout(3000);
    R.vitals1440.push(await s.page.evaluate(() => window.__v));
    await s.close();
  }
  // ?events= parsed on the client: the stress store appears
  {
    const s = await open({ scheme: "light", width: 1440, url: "/demo?events=3000" });
    R.stressClient = {
      label: await s.page.locator("header p").first().textContent().catch(() => null),
      events: await s.page.locator("[data-cal-event]").count(),
      errors: s.errors.slice(0, 5),
    };
    await s.close();
  }
  save();
}


const hydrated = (page, sel = "[data-kloq-root]") =>
  page
    .waitForFunction(
      (sel) => {
        const el = document.querySelector(sel);
        return !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber") || k.startsWith("__reactProps"));
      },
      sel,
      { timeout: 180_000 },
    )
    .catch(() => {});

const VIEWS = [["w", "week"], ["3", "3day"], ["d", "day"], ["m", "month"], ["y", "year"], ["a", "agenda"]];

// ───────────────────────────────────────────────────────────────── toolbar (VIEW-12, VIEW-21, VIEW-02)
if (want("toolbar")) {
  const R = (report.toolbar = {});
  for (const width of [1440, 1024, 768, 375, 320]) {
    const touch = width < 500;
    const s = await open({ scheme: width === 768 ? "dark" : "light", width, touch, height: width === 320 ? 568 : undefined });
    const { page } = s;
    const rows = [];
    for (const [k, name] of VIEWS) {
      await s.key(k);
      rows.push({ view: name, ...(await nav(page)) });
      if (name === "week" || name === "agenda" || name === "day")
        await s.shot(`30-toolbar-${name}`, { clip: { x: 0, y: 0, width, height: 120 } });
    }
    // stepping inside one view: does a longer title move the steppers?
    const steps = [];
    for (const [k, name] of [["w", "week"], ["d", "day"], ["m", "month"]]) {
      await s.key(k);
      await s.key("t");
      const xs = new Set();
      const titles = [];
      for (let i = 0; i < 14; i++) {
        const n = await nav(page);
        xs.add(n.prev?.x);
        titles.push([n.title?.text, n.title?.w, n.prev?.x]);
        await page.locator('button[aria-label^="Next"]').click();
        await page.waitForTimeout(160);
      }
      steps.push({ view: name, prevXs: [...xs], widest: titles.sort((a, b) => b[1] - a[1])[0], narrowest: titles[titles.length - 1] });
      await s.key("t");
    }
    // Today: standalone button, T key, popover entry
    await s.key("d");
    await page.locator('button[aria-label^="Next"]').click();
    await page.locator('button[aria-label^="Next"]').click();
    await page.waitForTimeout(300);
    const away = await nav(page);
    await page.locator('button[aria-label*="jump to a month"]').click();
    await page.waitForTimeout(450);
    const pop = await page.evaluate(() =>
      [...document.querySelectorAll('[data-slot="popover-popup"] button')].map((b) => {
        const r = b.getBoundingClientRect();
        return { name: b.getAttribute("aria-label") || b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), font: getComputedStyle(b).fontSize };
      }),
    );
    await s.shot("31-title-popover", {});
    const todayBtn = page.locator('[data-slot="popover-popup"] button', { hasText: "Today" });
    if (touch) await todayBtn.tap().catch(() => {});
    else await todayBtn.click().catch(() => {});
    await page.waitForTimeout(400);
    const back = await nav(page);
    await page.locator('button[aria-label^="Next"]').click();
    await page.waitForTimeout(200);
    await s.key("t");
    const viaT = await nav(page);
    const targets = await page.evaluate(() =>
      [...document.querySelectorAll("[data-kloq-root] header button, [data-kloq-root] header a")].map((b) => {
        const r = b.getBoundingClientRect();
        const before = getComputedStyle(b, "::before");
        const after = getComputedStyle(b, "::after");
        return { name: b.getAttribute("aria-label") || b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), pseudo: before.position === "absolute" || after.position === "absolute" };
      }),
    );
    R[width] = { rows, steps, todayStandalone: !!away.today, awayTitle: away.title?.text, popover: pop, backTitle: back.title?.text, viaT: viaT.title?.text, targets, errors: s.errors.slice(0, 3) };
    await s.close();
    save();
  }
}

// ───────────────────────────────────────────────────────────────── keyboard (VIEW-26)
if (want("keys")) {
  const R = (report.keys = {});
  const s = await open({ scheme: "light", width: 1440, url: "/demo?events=3000" });
  const { page } = s;
  const active = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return null;
      const cs = getComputedStyle(a);
      return {
        tag: a.tagName.toLowerCase(),
        name: (a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 70),
        inRegion: !!a.closest("[role=region]"),
        inHeader: !!a.closest("header"),
        kind: a.hasAttribute("data-month-open") ? "month-day" : a.hasAttribute("data-cal-more") ? "more" : a.hasAttribute("data-cal-event") ? "event" : a.hasAttribute("data-agenda-open") ? "agenda-heading" : a.hasAttribute("data-year-day") ? "year-day" : a.closest("[data-year-month]") ? "year-month-title" : "other",
        ring: cs.boxShadow !== "none" ? cs.boxShadow.slice(0, 80) : cs.outlineStyle !== "none" ? `outline ${cs.outlineWidth}` : "NONE",
        focusVisible: a.matches(":focus-visible"),
      };
    });
  const live = () => page.evaluate(() => [...document.querySelectorAll("[aria-live]")].map((n) => n.textContent.trim()).filter(Boolean));
  const tabStops = async (max = 120) => {
    // start from the document start
    await page.evaluate(() => {
      document.activeElement?.blur?.();
      window.getSelection()?.removeAllRanges();
    });
    await page.mouse.click(2, 2);
    const seen = [];
    for (let i = 0; i < max; i++) {
      await page.keyboard.press("Tab");
      const a = await active();
      if (!a) break;
      const sig = `${a.kind}|${a.name}`;
      if (seen.some((x) => x.sig === sig)) break;
      seen.push({ sig, ...a });
    }
    return seen;
  };

  for (const [k, name] of [["w", "week"], ["m", "month"], ["a", "agenda"], ["y", "year"]]) {
    await s.key(k);
    await page.keyboard.press("Escape");
    const stops = await tabStops();
    R[name] = {
      total: stops.length,
      inRegion: stops.filter((x) => x.inRegion).map((x) => `${x.kind}: ${x.name} [${x.ring === "NONE" ? "NO RING" : "ring"}]`),
      header: stops.filter((x) => x.inHeader).map((x) => x.name),
    };
    save();
  }

  // month: roving day buttons
  await s.key("m");
  const m = (R.monthRoving = {});
  m.counts = await page.evaluate(() => ({
    dayButtons: document.querySelectorAll("[data-month-open]").length,
    dayTab0: document.querySelectorAll('[data-month-open][tabindex="0"]').length,
    more: document.querySelectorAll("[data-month-day] [data-cal-more]").length,
    moreTab0: document.querySelectorAll('[data-month-day] [data-cal-more][tabindex="0"]').length,
    chips: document.querySelectorAll('[role="table"] button[data-cal-event]').length,
    chipTab0: document.querySelectorAll('[role="table"] button[data-cal-event][tabindex="0"]').length,
    hiddenEvents: [...document.querySelectorAll("[data-month-day] [data-cal-more]")].reduce((n, e) => n + Number(/\d+/.exec(e.textContent)?.[0] ?? 0), 0),
  }));
  await page.keyboard.press("Tab"); // establish keyboard modality
  await page.locator('[data-month-open][tabindex="0"]').focus();
  m.start = await active();
  m.trail = [];
  for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "End", "Home", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
    const a = await active();
    m.trail.push([key, a?.kind, a?.name, a?.ring === "NONE" ? "NO RING" : "ring", (await live()).join(" | ").slice(0, 80)]);
  }
  m.viewAfterArrows = (await nav(page)).title?.text;
  await s.shot("40-month-day-focus", {});
  // Tab from the roving day → its "+N more"
  await page.keyboard.press("Tab");
  m.tabFromDay = await active();
  if (m.tabFromDay?.kind === "more") {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    m.moreOpened = await page.locator('[data-slot="popover-popup"]').count();
    m.focusInPopover = await active();
    await page.keyboard.press("Tab");
    m.firstRow = await active();
    await s.shot("41-month-more-keyboard-open", {});
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    m.focusAfterEscape = await active();
  }
  // a day in the month with overflow whose "+N more" must be reachable: move with arrows to the first one
  m.moreReach = await page.evaluate(() => {
    const more = document.querySelector("[data-month-day] [data-cal-more]");
    return more ? { day: more.closest("[data-month-day]").dataset.monthDay, tabindex: more.getAttribute("tabindex") } : null;
  });
  // chips: arrow-walk from the roving chip
  await page.keyboard.press("Escape");
  const chip0 = page.locator('[role="table"] button[data-cal-event][tabindex="0"]').first();
  m.chipWalk = [];
  if (await chip0.count()) {
    await chip0.focus();
    m.chipStart = await active();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    m.afterEnter = { pressed: await page.locator('[role="table"] button[aria-pressed="true"]').count(), dialog: await page.locator('[role="dialog"]').count() };
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(250);
      const a = await active();
      const st = await page.evaluate(() => ({
        pressed: [...document.querySelectorAll('[role="table"] button[aria-pressed="true"]')].map((b) => b.getAttribute("aria-label").slice(0, 40)),
        dialog: document.querySelectorAll('[role="dialog"]').length,
        dialogTitle: document.querySelector('[role="dialog"] input, [role="dialog"] [data-slot="event-title"]')?.value ?? null,
      }));
      m.chipWalk.push([a?.kind, a?.name?.slice(0, 40), st.pressed.join(";"), st.dialog, st.dialogTitle, (await live()).join(" | ").slice(0, 60)]);
    }
    await s.shot("42-month-arrow-walk", {});
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }
  save();

  // agenda: headings rove, rows walk
  await s.key("a");
  await page.keyboard.press("Escape");
  const a = (R.agendaRoving = {});
  a.counts = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("button[data-cal-event]")];
    return {
      headings: document.querySelectorAll("[data-agenda-open]").length,
      headingTab0: document.querySelectorAll('[data-agenda-open][tabindex="0"]').length,
      rows: rows.length,
      rowTab0: rows.filter((r) => r.tabIndex === 0).length,
      uniqueEvents: new Set(rows.map((r) => r.dataset.calEvent)).size,
      allDayRows: rows.filter((r) => /^All day|^Continues/.test(r.textContent.trim())).length,
      headingLevels: [...document.querySelectorAll("[role=region] h1,[role=region] h2,[role=region] h3")].reduce((o, h) => ((o[h.tagName] = (o[h.tagName] ?? 0) + 1), o), {}),
    };
  });
  await page.keyboard.press("Tab");
  await page.locator('[data-agenda-open][tabindex="0"]').focus();
  a.headingTrail = [];
  for (const key of ["ArrowDown", "ArrowDown", "ArrowUp", "ArrowDown", "ArrowDown"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
    const x = await active();
    a.headingTrail.push([key, x?.kind, x?.name, x?.ring === "NONE" ? "NO RING" : "ring"]);
  }
  await s.shot("43-agenda-heading-focus", {});
  await page.keyboard.press("Tab");
  a.tabFromHeading = await active();
  // walk the rows with ArrowDown and count distinct events that receive focus
  const reached = new Set();
  const first = page.locator('button[data-cal-event][tabindex="0"]').first();
  await first.focus();
  let x = await active();
  if (x) reached.add(x.name);
  a.walk = [];
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(30);
    x = await active();
    if (!x || x.kind !== "event") { a.walk.push(["left-rows", x?.kind, x?.name]); break; }
    if (reached.has(x.name)) { a.walk.push(["stuck-at", x.name.slice(0, 50), i]); break; }
    reached.add(x.name);
  }
  a.reachedByArrowDown = reached.size;
  a.reachedAllDay = [...reached].filter((n) => /^All day|^Continues/.test(n)).length;
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  save();

  // week: is an all-day chip reachable?
  await s.key("w");
  await page.keyboard.press("Escape");
  const w = (R.weekRoving = {});
  w.counts = await page.evaluate(() => ({
    lane: document.querySelectorAll("[data-cal-lane] [data-cal-event]").length,
    laneTab0: document.querySelectorAll('[data-cal-lane] [data-cal-event][tabindex="0"]').length,
    timed: document.querySelectorAll("[data-cal-canvas] [data-cal-event]").length,
    timedTab0: document.querySelectorAll('[data-cal-canvas] [data-cal-event][tabindex="0"]').length,
    laneMoreTab: document.querySelector("[data-cal-lane] [data-cal-more]")?.tabIndex ?? null,
  }));
  save();
  await s.close();
}

// ───────────────────────────────────────────────────────────────── docs: routed library bugs
if (want("docs")) {
  const R = (report.docs = { align: [], constraints: [], conference: {} });
  const alignProbe = () =>
    [...document.querySelectorAll("[data-kloq-root]")].map((root) => {
      const canvas = root.querySelector("[data-cal-canvas]");
      const heads = [...root.querySelectorAll("[data-cal-day-header]")].filter((h) => !h.closest('[role="table"]'));
      if (!canvas || !heads.length) return null;
      const c = canvas.getBoundingClientRect();
      const n = heads.length;
      const cols = heads.map((h, i) => {
        const r = h.getBoundingClientRect();
        const cx = c.left + (i * c.width) / n;
        return { dx: Math.round((r.left - cx) * 10) / 10, dw: Math.round((r.width - c.width / n) * 10) / 10, w: Math.round(r.width * 10) / 10, scrollW: h.scrollWidth, clientW: h.clientWidth, text: h.textContent.trim() };
      });
      const lane = root.querySelector("[data-cal-lane]")?.getBoundingClientRect();
      return {
        rootW: Math.round(root.getBoundingClientRect().width),
        n,
        maxDx: Math.max(...cols.map((x) => Math.abs(x.dx))),
        maxDw: Math.max(...cols.map((x) => Math.abs(x.dw))),
        colW: Math.round((c.width / n) * 10) / 10,
        laneDx: lane ? Math.round((lane.left - c.left) * 10) / 10 : null,
        headerOverflow: cols.filter((x) => x.scrollW > x.clientW + 1).length,
        sample: cols.slice(0, 2),
        rootOverflowX: root.scrollWidth > root.clientWidth + 1,
      };
    }).filter(Boolean);

  const pages = [
    ["/docs/playground", [375, 1024]],
    ["/docs", [768]],
    ["/docs/examples/server-sync", [375, 768]],
    ["/docs/examples/range-fetching", [375, 768]],
    ["/docs/examples/url-state", [375, 768]],
    ["/docs/examples/custom-persistence", [375, 768]],
  ];
  for (const [url, widths] of pages) {
    for (const width of widths) {
      const s = await open({ scheme: "light", width, touch: width < 500, url, wait: false });
      await s.page.waitForSelector("[data-kloq-root] [data-cal-canvas]", { timeout: 180_000 }).catch(() => {});
      await hydrated(s.page);
      await s.page.evaluate(() => document.fonts.ready);
      await s.page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
      await s.page.waitForTimeout(1500);
      const res = await s.page.evaluate(alignProbe).catch((e) => [{ err: String(e) }]);
      const pageOverflow = await s.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      R.align.push({ url, width, roots: res, pageOverflow, errors: s.errors.filter((e) => !/favicon|Failed to load resource/.test(e)).slice(0, 3) });
      const root = s.page.locator("[data-kloq-root]:has([data-cal-canvas])").first();
      await root.scrollIntoViewIfNeeded().catch(() => {});
      await s.page.waitForTimeout(300);
      const name = `50-docs-align-${url.replace(/^\/docs\/?/, "").replace(/\//g, "-") || "home"}`;
      await root.screenshot({ path: path.join(OUT, `verify-${name}--light-${width}.png`) }).catch(() => {});
      await s.close();
      save();
    }
  }

  // /docs/constraints under other locales / zones
  for (const [locale, timezoneId] of [["de-DE", "Asia/Tokyo"], ["en-US", "America/Los_Angeles"], ["ar-EG", "Pacific/Auckland"], ["en-GB", "Europe/London"]]) {
    const s = await open({ scheme: "light", width: 1440, url: "/docs/constraints", wait: false, locale, timezoneId, fixTime: false });
    await s.page.waitForSelector("[data-kloq-root]", { timeout: 180_000 }).catch(() => {});
    await hydrated(s.page);
    await s.page.waitForTimeout(4000);
    const hyd = s.errors.filter((e) => /hydrat|did not match|server rendered/i.test(e));
    R.constraints.push({ locale, timezoneId, roots: await s.page.locator("[data-kloq-root]").count(), hydrationErrors: hyd.length, first: hyd[0]?.slice(0, 300) ?? null, otherErrors: s.errors.filter((e) => !/hydrat|did not match|server rendered/i.test(e)).slice(0, 2) });
    await s.close();
    save();
  }

  // conference-agenda: a selected block must not paint over the details sheet
  for (const width of [1440, 768]) {
    const s = await open({ scheme: "light", width, url: "/docs/examples/conference-agenda", wait: false });
    const { page } = s;
    await page.waitForSelector("[data-kloq-root] [data-cal-event]", { timeout: 180_000 }).catch(() => {});
    await hydrated(page);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await page.waitForTimeout(1500);
    const ev = page.locator("[data-kloq-root] [data-cal-event]").first();
    await ev.scrollIntoViewIfNeeded();
    await ev.click();
    await page.waitForTimeout(900);
    const st = await page.evaluate(() => {
      const root = document.querySelector("[data-kloq-root]:has([data-cal-event])");
      const sel = root.querySelector('[data-cal-event][data-selected], [data-cal-event][aria-pressed="true"]');
      const region = root.querySelector("[role=region]");
      const out = { selected: !!sel, regionIsolation: region ? getComputedStyle(region).isolation : null, hits: [] };
      if (!sel) return out;
      // every positioned sibling of the region inside the root (slot content): does the block out-rank it?
      for (const sib of root.children) {
        if (sib === region || sib.contains(region)) continue;
        const r = sib.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        out.hits.push({ tag: sib.tagName, cls: (sib.className || "").toString().slice(0, 80), z: getComputedStyle(sib).zIndex, pos: getComputedStyle(sib).position, w: Math.round(r.width), h: Math.round(r.height) });
      }
      // sample points of the selected block: what is on top?
      const b = sel.getBoundingClientRect();
      const pts = [[b.left + 6, b.top + 6], [b.right - 6, b.top + 6], [b.left + b.width / 2, b.top + b.height / 2], [b.right - 6, b.bottom - 6]];
      out.top = pts.map(([x, y]) => {
        const el = document.elementFromPoint(x, y);
        return el ? (el.closest("[data-cal-event]") ? "block" : (el.closest('[role="dialog"]') ? "dialog" : el.tagName + "." + (el.className || "").toString().slice(0, 30))) : null;
      });
      const sheet = [...document.querySelectorAll('[role="dialog"], aside, [data-slot*="sheet"]')].map((d) => {
        const r = d.getBoundingClientRect();
        return { tag: d.tagName, role: d.getAttribute("role"), inRoot: root.contains(d), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), overlapsBlock: r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top };
      });
      out.sheets = sheet;
      out.block = { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
      return out;
    }).catch((e) => ({ err: String(e) }));
    R.conference[width] = { ...st, errors: s.errors.slice(0, 3) };
    await page.screenshot({ path: path.join(OUT, `verify-51-conference-selected--light-${width}.png`) });
    await s.close();
    save();
  }

  // calendar list on a touch device: are the reveal-on-hover actions visible?
  {
    const s = await open({ scheme: "light", width: 375, touch: true, url: "/docs/examples/team-schedule", wait: false });
    const { page } = s;
    const list = page.locator('[data-craft="calendar-list"]').first();
    await list.waitFor({ timeout: 180_000 }).catch(() => {});
    await hydrated(page, '[data-craft="calendar-list"]');
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await page.waitForTimeout(1000);
    R.listTouch = await page.evaluate(() => {
      const list = document.querySelector('[data-craft="calendar-list"]');
      if (!list) return null;
      return [...list.querySelectorAll("button, [role=checkbox], [role=radio]")].map((b) => {
        const r = b.getBoundingClientRect();
        return { name: (b.getAttribute("aria-label") || b.textContent || b.getAttribute("role") || "").trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), opacity: getComputedStyle(b).opacity, pointerEvents: getComputedStyle(b).pointerEvents };
      });
    }).catch((e) => ({ err: String(e) }));
    await list.scrollIntoViewIfNeeded().catch(() => {});
    await list.screenshot({ path: path.join(OUT, "verify-52-calendar-list-touch--light-375.png") }).catch(() => {});
    await s.close();
    save();
  }
}

// ───────────────────────────────────────────────────────────────── themes: draft, now line, radii
if (want("themes")) {
  const R = (report.themes = { draft: [], radii: [], lane: [] });
  const s = await open({ scheme: "light", width: 1440, url: "/demo?events=3000" });
  const { page } = s;
  const SET = [["coss", false], ["coss", true], ["forest", false], ["forest", true], ["terminal", false], ["terminal", true], ["ultraviolet", false], ["paper", false], ["dracula", true], ["solarized", false], ["calcom", false], ["midnight", true], ["rose", false], ["gruvbox", true], ["nord", true], ["geist", true], ["ivory", false]];
  await s.key("w");
  for (const [theme, dark] of SET) {
    await setTheme(page, theme, dark);
    await page.waitForTimeout(150);
    const box = await page.locator("[data-cal-canvas]").boundingBox();
    const x = box.x + box.width * (6.5 / 7);
    const y = 300;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 40, { steps: 4 });
    await page.mouse.move(x, y + 130, { steps: 6 });
    await page.waitForTimeout(250);
    const d = await page.evaluate(() => {
      const el = document.querySelector("[data-cal-draft]");
      if (!el || el.hidden) return null;
      const cv = document.createElement("canvas");
      cv.width = cv.height = 1;
      const cx = cv.getContext("2d", { willReadFrequently: true });
      const paint = (c) => { cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); };
      const px = () => [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const root = document.querySelector("[data-kloq-root]");
      const rs = getComputedStyle(root);
      paint(rs.backgroundColor === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.body).backgroundColor : rs.backgroundColor);
      paint(getComputedStyle(document.body).backgroundColor);
      const bgOnly = px();
      paint(getComputedStyle(el).backgroundColor);
      const bg = px();
      const label = el.querySelector('[data-slot="draft-label"]');
      const bar = el.querySelector('[data-slot="draft-bar"]');
      cx.clearRect(0, 0, 1, 1); paint(getComputedStyle(label).color); const fg = px();
      cx.clearRect(0, 0, 1, 1); paint(getComputedStyle(bar).backgroundColor); const barC = px();
      cx.clearRect(0, 0, 1, 1); paint(rs.getPropertyValue("--primary")); const primary = px();
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
      const now = document.querySelector('[class*="kloq-now"]');
      cx.clearRect(0, 0, 1, 1); if (now) paint(getComputedStyle(now).backgroundColor); const nowC = now ? px() : null;
      return {
        bar: barC.join(","), primary: primary.join(","), barIsPrimary: barC.join(",") === primary.join(","),
        label: fg.join(","), labelOnDraft: ratio(fg, bg), draftVsBg: ratio(bg, bgOnly), barVsBg: ratio(barC, bgOnly),
        radius: getComputedStyle(el).borderRadius, labelText: label.textContent,
        now: nowC?.join(","), nowVsBg: nowC ? ratio(nowC, bgOnly) : null,
        eventRadius: getComputedStyle(document.querySelector("[data-cal-canvas] [data-cal-event]")).borderRadius,
        laneChipRadius: document.querySelector("[data-cal-lane] [data-cal-event]") ? getComputedStyle(document.querySelector("[data-cal-lane] [data-cal-event]")).borderRadius : null,
        rootRadius: rs.getPropertyValue("--radius"),
      };
    });
    const id = `${theme}-${dark ? "dark" : "light"}`;
    R.draft.push({ theme: id, ...d });
    await page.screenshot({ path: path.join(OUT, `verify-60-draft-${theme}--${dark ? "dark" : "light"}-1440.png`), clip: { x: 900, y: 40, width: 540, height: 520 } });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.waitForTimeout(250);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
  }
  save();
  // radii in month and year under four shapes
  for (const [k, name] of [["m", "month"], ["y", "year"]]) {
    await s.key(k);
    for (const theme of ["coss", "paper", "terminal", "ultraviolet", "calcom", "geist"]) {
      await setTheme(page, theme, false);
      await page.waitForTimeout(100);
      R.radii.push({
        theme, view: name,
        ...(await page.evaluate(() => {
          const r = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).borderRadius : null; };
          return {
            radiusVar: getComputedStyle(document.querySelector("[data-kloq-root]")).getPropertyValue("--radius"),
            monthChip: r('[role="table"] button[data-cal-event]'),
            more: r("[data-cal-more]"),
            yearDay: r("[data-year-day]:not([aria-current])"),
            legend: r("[data-year-month]") && (() => { const l = [...document.querySelectorAll("span")].find((x) => x.textContent === "Less"); return l ? getComputedStyle(l.nextElementSibling).borderRadius : null; })(),
            switcher: r('button[aria-label$="calendar view"]'),
          };
        })),
      });
    }
    if (name === "month") {
      for (const theme of ["terminal", "ultraviolet"]) {
        await setTheme(page, theme, theme === "terminal");
        await page.waitForTimeout(150);
        await page.screenshot({ path: path.join(OUT, `verify-61-month-${theme}--${theme === "terminal" ? "dark" : "light"}-1440.png`), clip: { x: 0, y: 0, width: 900, height: 420 } });
      }
    }
    await setTheme(page, "coss", false);
  }
  await s.close();
  save();
}

// ───────────────────────────────────────────────────────────────── perf: React commits / renders (dev build)
if (want("perf")) {
  const R = (report.perf = {});
  const s = await open({
    scheme: "light", width: 1440, url: "/demo?events=3000", reducedMotion: "reduce",
    init: async (page) => {
      await page.addInitScript(() => {
        const stats = { commits: 0, renders: {}, mounts: {} };
        const nameOf = (f) => {
          const t = f.type;
          if (!t || typeof t === "string") return null;
          return t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.displayName || t.render?.name || null;
        };
        const walk = (f) => {
          for (; f; f = f.sibling) {
            const n = nameOf(f);
            if (f.alternate === null) {
              if (n) stats.mounts[n] = (stats.mounts[n] ?? 0) + 1;
              walk(f.child);
            } else {
              if (n && f.flags & 1) stats.renders[n] = (stats.renders[n] ?? 0) + 1;
              if (f.child !== f.alternate.child) walk(f.child);
            }
          }
        };
        window.__commits = stats;
        window.__resetCommits = () => { stats.commits = 0; stats.renders = {}; stats.mounts = {}; };
        const renderers = new Map();
        window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
          supportsFiber: true, renderers, isDisabled: false,
          inject(r) { const id = renderers.size + 1; renderers.set(id, r); return id; },
          onCommitFiberRoot(_id, root) { stats.commits++; try { walk(root.current.child); } catch {} },
          onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, setStrictMode() {}, checkDCE() {},
          on() {}, off() {}, sub() { return () => {}; }, emit() {},
        };
      });
    },
  });
  const { page } = s;
  const top = (o, n = 14) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n));
  const measure = async (label, fn) => {
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__resetCommits());
    const t0 = Date.now();
    await fn();
    await page.waitForTimeout(700);
    const st = await page.evaluate(() => JSON.parse(JSON.stringify(window.__commits)));
    R[label] = { commits: st.commits, renders: top(st.renders), mounts: top(st.mounts, 8), wallMs: Date.now() - t0 - 700 };
    save();
  };
  R.hookInstalled = await page.evaluate(() => window.__REACT_DEVTOOLS_GLOBAL_HOOK__?.renderers?.size ?? 0);

  await s.key("w");
  await page.keyboard.press("Escape");
  await measure("week: 40 hover moves over the canvas", async () => {
    const b = await page.locator("[data-cal-canvas]").boundingBox();
    for (let i = 0; i < 40; i++) await page.mouse.move(b.x + 60 + i * 20, 300 + (i % 5) * 30);
  });
  await measure("week: select an event (click) then Escape×2", async () => {
    await page.locator("[data-cal-canvas] [data-cal-event]").nth(3).click();
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
  });
  await measure("week: step next", async () => {
    await page.locator('button[aria-label^="Next"]').click();
  });
  await s.key("t");
  await measure("switch week → month (key m)", async () => {
    await s.focusCalendar();
    await page.keyboard.press("m");
  });
  await measure("month: select a chip (click) then Escape×2", async () => {
    await page.locator('[role="table"] button[data-cal-event]').nth(5).click();
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
  });
  await measure("month: 5 arrow keys on day buttons", async () => {
    await page.locator('[data-month-open][tabindex="0"]').focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  });
  await measure("switch month → year (key y)", async () => {
    await s.focusCalendar();
    await page.keyboard.press("y");
  });
  await measure("year: 5 arrow keys within a month", async () => {
    await page.locator('[data-year-day][tabindex="0"]').focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  });
  await measure("year: step next year", async () => {
    await page.locator('button[aria-label^="Next"]').click();
  });
  await s.key("t");
  await measure("switch year → agenda (key a)", async () => {
    await s.focusCalendar();
    await page.keyboard.press("a");
  });
  await measure("agenda: select a row (click) then Escape×2", async () => {
    // the range may be empty here (the year step above moved the anchor); `extra` measures the agenda on its own
    await page.locator("button[data-cal-event]").nth(4).click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
  });
  R.agendaDom = await page.evaluate(() => ({
    rows: document.querySelectorAll("button[data-cal-event]").length,
    nodes: document.querySelector("[role=region]").querySelectorAll("*").length,
    blurred: [...document.querySelectorAll("[role=region] h2")].filter((h) => getComputedStyle(h).backdropFilter !== "none").length,
    contentVisibility: document.querySelector("[data-agenda-day]") ? getComputedStyle(document.querySelector("[data-agenda-day]")).contentVisibility : null,
  }));
  R.errors = s.errors.slice(0, 5);
  await s.close();
  save();
}

// ───────────────────────────────────────────────────────────────── consistency: headers, "+N more", hover, focus, touch sizes
if (want("consistency")) {
  const R = (report.consistency = {});
  const s = await open({ scheme: "light", width: 1440, url: "/demo?events=14000" });
  const { page } = s;
  const style = (sel, pseudo) =>
    page.evaluate(
      ([sel]) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { font: `${cs.fontSize}/${cs.fontWeight}`, lh: cs.lineHeight, color: cs.color, transform: cs.textTransform, tracking: cs.letterSpacing, pad: cs.padding, radius: cs.borderRadius, bg: cs.backgroundColor, w: Math.round(r.width), h: Math.round(r.height), text: el.textContent.trim().slice(0, 20), align: cs.textAlign };
      },
      [sel],
    );
  await s.key("w");
  R.weekHeader = await style("[data-cal-day-header] span.truncate.text-muted-foreground");
  R.weekHeaderCell = await style("[data-cal-day-header]");
  R.laneMore = await style("[data-cal-lane] [data-cal-more]");
  await page.locator("[data-cal-lane] [data-cal-more]").hover();
  await page.waitForTimeout(300);
  R.laneMoreHover = await style("[data-cal-lane] [data-cal-more]");
  await s.shot("70-lane-more-hover", { clip: { x: 900, y: 40, width: 540, height: 180 } });
  await s.key("m");
  R.monthHeader = await style('[role="columnheader"][data-cal-day-header]');
  R.monthMore = await style("[data-month-day] [data-cal-more]");
  await page.locator("[data-month-day] [data-cal-more]").first().hover();
  await page.waitForTimeout(300);
  R.monthMoreHover = await style("[data-month-day] [data-cal-more]");
  R.monthDay = await style("[data-month-open]:not([aria-current])");
  await page.locator("[data-month-open]:not([aria-current])").first().hover();
  await page.waitForTimeout(300);
  R.monthDayHover = await style("[data-month-open]:not([aria-current])");
  await s.key("y");
  R.yearHeader = await style('[data-year-month] [role="columnheader"]');
  R.yearDay = await style("[data-year-day]:not([aria-current])");
  await page.locator("[data-year-day]:not([aria-current])").nth(3).hover();
  await page.waitForTimeout(300);
  R.yearDayHover = await page.evaluate(() => { const e = document.querySelectorAll("[data-year-day]:not([aria-current])")[3]; const cs = getComputedStyle(e); return { bg: cs.backgroundColor, shadow: cs.boxShadow }; });
  R.yearTitle = await style("[data-year-month] > button");
  await s.key("a");
  R.agendaHeading = await style("[data-agenda-open]");
  R.agendaRowTime = await style("button[data-cal-event] span");
  await page.locator("button[data-cal-event]").nth(2).hover();
  await page.waitForTimeout(300);
  R.agendaRowHover = await page.evaluate(() => getComputedStyle(document.querySelectorAll("button[data-cal-event]")[2]).backgroundColor);
  R.accent = await page.evaluate(() => { const d = document.createElement("div"); d.className = "bg-accent"; document.querySelector("[data-kloq-root]").appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; });

  // focus rings: keyboard-modality focus on one of each control
  await page.keyboard.press("Tab");
  const ring = async (sel, viewKey) => {
    if (viewKey) { await s.key(viewKey); await page.keyboard.press("Escape"); await page.keyboard.press("Tab"); }
    return page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return "missing";
      el.focus();
      const cs = getComputedStyle(el);
      return { fv: el.matches(":focus-visible"), shadow: cs.boxShadow.slice(0, 110), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineOffset}` };
    }, sel);
  };
  R.rings = {
    step: await ring('button[aria-label^="Previous"]', "w"),
    title: await ring('button[aria-label*="jump to a month"]'),
    switcher: await ring('button[aria-label$="calendar view"]'),
    eventBlock: await ring("[data-cal-canvas] [data-cal-event]"),
    laneChip: await ring("[data-cal-lane] [data-cal-event]"),
    laneMore: await ring("[data-cal-lane] [data-cal-more]"),
    monthDay: await ring("[data-month-open]", "m"),
    monthChip: await ring('[role="table"] button[data-cal-event]'),
    monthMore: await ring("[data-month-day] [data-cal-more]"),
    yearDay: await ring("[data-year-day]", "y"),
    yearTitle: await ring("[data-year-month] > button"),
    agendaHeading: await ring("[data-agenda-open]", "a"),
    agendaRow: await ring("button[data-cal-event]"),
  };
  await s.close();
  save();

  // touch sizes across views at 375 and 768
  R.touch = {};
  for (const width of [375, 768]) {
    const t = await open({ scheme: "light", width, touch: true, url: "/demo?events=3000" });
    for (const [k, name] of [["d", "day"], ["m", "month"], ["y", "year"], ["a", "agenda"]]) {
      await t.key(k);
      R.touch[`${name}-${width}`] = await t.page.evaluate(() => {
        const out = {};
        const root = document.querySelector("[data-kloq-root]");
        for (const el of root.querySelectorAll('button, [role="button"], a[href]')) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || el.getAttribute("aria-hidden") === "true") continue;
          const b = getComputedStyle(el, "::before");
          const a = getComputedStyle(el, "::after");
          const grow = (ps) => (ps.position === "absolute" && ps.content !== "none" ? { w: parseFloat(ps.width) || 0, h: parseFloat(ps.height) || 0 } : null);
          const ext = grow(b) ?? grow(a);
          const hitW = Math.max(r.width, ext?.w ?? 0);
          const hitH = Math.max(r.height, ext?.h ?? 0);
          if (hitW >= 24 && hitH >= 24) continue;
          const kind = el.hasAttribute("data-month-open") ? "month-day" : el.hasAttribute("data-cal-more") ? "more" : el.hasAttribute("data-year-day") ? "year-day" : el.hasAttribute("data-cal-event") ? "event" : (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 24);
          out[kind] = out[kind] ?? { n: 0, box: [Math.round(r.width), Math.round(r.height)], hit: [Math.round(hitW), Math.round(hitH)] };
          out[kind].n++;
        }
        // month chips on touch: 24px min-height against a 20px pitch
        const chips = [...document.querySelectorAll('[role="table"] button[data-cal-event]')].map((c) => c.getBoundingClientRect());
        let overlaps = 0;
        for (let i = 0; i < chips.length; i++)
          for (let j = i + 1; j < chips.length; j++) {
            const p = chips[i], q = chips[j];
            if (p.left < q.right - 1 && p.right > q.left + 1 && p.top < q.bottom - 0.5 && p.bottom > q.top + 0.5) overlaps++;
          }
        const laneChips = [...document.querySelectorAll("[data-cal-lane] [data-cal-event]")].map((c) => c.getBoundingClientRect());
        return { small: out, monthChips: chips.length, monthChipH: chips[0] ? Math.round(chips[0].height) : null, monthChipOverlaps: overlaps, laneChipH: laneChips[0] ? Math.round(laneChips[0].height) : null, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
      });
      if (name === "month" && width === 768) await t.page.screenshot({ path: path.join(OUT, `verify-71-month-touch-chip-overlap--light-768.png`), clip: { x: 0, y: 380, width: 768, height: 220 } });
    }
    await t.close();
    save();
  }
}


// ───────────────────────────────────────────────────────────────── stale "today": client date ≠ the date the HTML was rendered on
// (a visitor in another time zone, or — now that /demo is static — any visit after the build day)
if (want("stale")) {
  const R = (report.stale = []);
  const cases = [
    ["/demo", "tokyo", { timezoneId: "Asia/Tokyo" }, 0],
    ["/demo", "plus9d", {}, 9],
    ["/demo", "plus40d", {}, 40],
    ["/demo", "control", {}, 0],
    ["/docs/examples/url-state", "plus9d", {}, 9],
    ["/docs", "plus9d", {}, 9],
  ];
  for (const [url, label, opts, plusDays] of cases) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push("PAGEERROR " + e.message.slice(0, 160)));
    page.on("console", (m) => m.type() === "error" && errs.push("CONSOLE " + m.text().slice(0, 160)));
    if (plusDays) await page.clock.setFixedTime(new Date(Date.now() + plusDays * 86400000));
    await page.addInitScript(() => localStorage.setItem("kloq-demo-onboarded", "1"));
    await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
    await page.waitForSelector("[data-cal-day-header]", { timeout: 180_000 }).catch(() => {});
    await hydrated(page, "[data-cal-canvas]");
    await page.waitForSelector("[data-cal-event]", { timeout: 120_000 }).catch(() => errs.push("no events"));
    await page.waitForTimeout(2500);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    const st = await page.evaluate(() => {
      const canvasEl = document.querySelector("[data-cal-canvas]");
      const root = canvasEl.closest("[role=region]");
      const heads = [...root.querySelectorAll("[data-cal-day-header]")];
      const nowLine = root.querySelector('[class*="kloq-now"]')?.closest(".absolute");
      const canvas = canvasEl.getBoundingClientRect();
      return {
        clientToday: new Date().toDateString(),
        headers: heads.map((h) => h.textContent),
        todayPill: heads.findIndex((h) => h.querySelector(".bg-primary")),
        nowLineCol: nowLine ? Math.round(((nowLine.getBoundingClientRect().left - canvas.left) / canvas.width) * heads.length) : null,
        title: document.querySelector('button[aria-label*="jump to a month"]')?.textContent ?? null,
        regionLabel: root.getAttribute("aria-label"),
        gridColumns: [...canvasEl.querySelectorAll('[role="list"]')].map((l) => l.getAttribute("aria-label").split(",").slice(0, 2).join(",")).slice(0, 7),
      };
    }).catch((e) => ({ err: String(e) }));
    const name = `80-stale-today-${url.replace(/^\//, "").replace(/\//g, "-")}-${label}`;
    const target = url === "/demo" ? page : page.locator("[role=region]:has([data-cal-canvas])").first();
    if (url === "/demo") await page.screenshot({ path: path.join(OUT, `verify-${name}--light-1440.png`), clip: { x: 0, y: 0, width: 1440, height: 360 } });
    else { await target.scrollIntoViewIfNeeded().catch(() => {}); await target.screenshot({ path: path.join(OUT, `verify-${name}--light-1440.png`) }).catch(() => {}); }
    R.push({ url, label, ...st, errors: errs.slice(0, 2) });
    await ctx.close();
    save();
  }
}

// ───────────────────────────────────────────────────────────────── extra: retries and follow-ups
if (want("extra")) {
  const R = (report.extra = {});

  // (a) no-JS at 390 after the stylesheet has loaded
  {
    const s = await open({ scheme: "light", width: 390, height: 844, touch: true, js: false, wait: false, waitUntil: "load" });
    await s.page.waitForTimeout(1500);
    R.nojs390 = await s.page.evaluate(() => {
      const reg = document.querySelector("[role=region]");
      const bar = document.querySelector("header");
      return {
        regionVisibility: reg ? getComputedStyle(reg).visibility : null,
        toolbarH: bar ? Math.round(bar.getBoundingClientRect().height) : null,
        visibleText: document.body.innerText.trim().replace(/\s+/g, " ").slice(0, 120),
        sheets: document.styleSheets.length,
      };
    });
    await s.shot("21b-demo-nojs-loaded", {});
    await s.close();
    save();
  }

  // (b) the library-level collapse on a docs page (no demo wrapper hiding it): CLS at 390
  R.docsCls = [];
  for (const url of ["/docs/playground", "/docs"]) {
    const s = await open({
      scheme: "light", width: 390, height: 844, touch: true, wait: false, fixTime: false, reducedMotion: "no-preference", url,
      init: async (page) => {
        await page.addInitScript(() => {
          window.__v = { cls: 0, shifts: [] };
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) {
              if (e.hadRecentInput) continue;
              window.__v.cls += e.value;
              window.__v.shifts.push({ t: Math.round(e.startTime), v: Math.round(e.value * 1000) / 1000, src: (e.sources || []).slice(0, 3).map((s) => (s.node?.nodeName || "?") + "." + (s.node?.className?.toString?.().slice(0, 50) || "")) });
            }
          }).observe({ type: "layout-shift", buffered: true });
        });
      },
    });
    await s.page.waitForSelector("[data-cal-canvas]", { timeout: 180_000 }).catch(() => {});
    await hydrated(s.page, "[data-cal-canvas]");
    await s.page.waitForTimeout(4000);
    R.docsCls.push({ url, ...(await s.page.evaluate(() => ({ cls: Math.round(window.__v.cls * 1000) / 1000, shifts: window.__v.shifts.slice(0, 6), headers: document.querySelectorAll("[data-cal-day-header]").length }))) });
    await s.close();
    save();
  }

  // (c) docs alignment retries + a crop of the calendar itself
  R.align = [];
  for (const [url, width] of [["/docs/examples/server-sync", 375], ["/docs/examples/server-sync", 768], ["/docs/examples/range-fetching", 375], ["/docs/examples/range-fetching", 768], ["/docs/examples/url-state", 768], ["/docs/examples/url-state", 375]]) {
    const s = await open({ scheme: "light", width, touch: width < 500, url, wait: false });
    const { page } = s;
    await page.waitForSelector("[data-cal-canvas]", { timeout: 180_000, state: "attached" }).catch(() => s.errors.push("verify: no canvas"));
    await hydrated(page, "[data-cal-canvas]");
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await page.waitForTimeout(1500);
    const res = await page.evaluate(() => {
      const canvas = document.querySelector("[data-cal-canvas]");
      if (!canvas) return null;
      const region = canvas.closest("[role=region]");
      const heads = [...region.querySelectorAll("[data-cal-day-header]")];
      const c = canvas.getBoundingClientRect();
      const n = heads.length;
      const cols = heads.map((h, i) => {
        const r = h.getBoundingClientRect();
        const name = h.querySelector("span");
        return { dx: Math.round((r.left - (c.left + (i * c.width) / n)) * 10) / 10, dw: Math.round((r.width - c.width / n) * 10) / 10, nameW: Math.round(name.getBoundingClientRect().width * 10) / 10, nameFull: name.scrollWidth, text: h.textContent };
      });
      return { regionW: Math.round(region.getBoundingClientRect().width), n, colW: Math.round((c.width / n) * 10) / 10, maxDx: Math.max(...cols.map((x) => Math.abs(x.dx))), maxDw: Math.max(...cols.map((x) => Math.abs(x.dw))), names: cols.map((x) => `${x.text}:${x.nameW}/${x.nameFull}`) };
    }).catch((e) => ({ err: String(e) }));
    R.align.push({ url, width, res, errors: s.errors.slice(0, 2) });
    const reg = page.locator("[role=region]:has([data-cal-canvas])").first();
    await reg.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(300);
    await reg.screenshot({ path: path.join(OUT, `verify-53-docs-week-${url.split("/").pop()}--light-${width}.png`) }).catch(() => {});
    await s.close();
    save();
  }

  // (d) keyboard: can the all-day chips be reached? + a long day title at 1440 + agenda render counts
  {
    const s = await open({
      scheme: "light", width: 1440, url: "/demo?events=14000",
      init: async (page) => {
        await page.addInitScript(() => {
          const stats = { commits: 0, renders: {}, mounts: {} };
          const nameOf = (f) => { const t = f.type; if (!t || typeof t === "string") return null; return t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.displayName || t.render?.name || null; };
          const walk = (f) => { for (; f; f = f.sibling) { const n = nameOf(f); if (f.alternate === null) { if (n) stats.mounts[n] = (stats.mounts[n] ?? 0) + 1; walk(f.child); } else { if (n && f.flags & 1) stats.renders[n] = (stats.renders[n] ?? 0) + 1; if (f.child !== f.alternate.child) walk(f.child); } } };
          window.__commits = stats;
          window.__resetCommits = () => { stats.commits = 0; stats.renders = {}; stats.mounts = {}; };
          const renderers = new Map();
          window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers, isDisabled: false, inject(r) { const id = renderers.size + 1; renderers.set(id, r); return id; }, onCommitFiberRoot(_i, root) { stats.commits++; try { walk(root.current.child); } catch {} }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, setStrictMode() {}, checkDCE() {}, on() {}, off() {}, sub() { return () => {}; }, emit() {} };
        });
      },
    });
    const { page } = s;
    await s.key("w");
    await page.keyboard.press("Escape");
    const lane = () => page.evaluate(() => {
      const a = document.activeElement;
      return { activeIsLaneChip: !!a?.closest?.("[data-cal-lane]") && a.hasAttribute("data-cal-event"), active: (a?.getAttribute?.("aria-label") || a?.tagName || "").slice(0, 50), laneChips: document.querySelectorAll("[data-cal-lane] [data-cal-event]").length, laneTab0: document.querySelectorAll('[data-cal-lane] [data-cal-event][tabindex="0"]').length, moreTab: document.querySelector("[data-cal-lane] [data-cal-more]")?.tabIndex ?? null };
    });
    const k = (R.laneKeys = { start: await lane(), reached: [] });
    await page.keyboard.press("Tab");
    await page.locator('[data-cal-lane] [data-cal-event][tabindex="0"]').focus().catch(() => {});
    const seen = new Set();
    const a0 = await lane();
    if (a0.activeIsLaneChip) seen.add(a0.active);
    for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp"]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
      const a = await lane();
      if (a.activeIsLaneChip) seen.add(a.active);
      k.reached.push([key, a.activeIsLaneChip ? "LANE" : "grid", a.active]);
    }
    k.distinctLaneChipsFocused = seen.size;
    k.reached = k.reached.slice(0, 8);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    save();

    // long day title: does the fixed min width hold?
    await s.key("d");
    await s.key("t");
    const xs = [];
    for (let i = 0; i < 16; i++) {
      await page.locator('button[aria-label^="Previous"]').click();
      await page.waitForTimeout(120);
      const n = await nav(page);
      xs.push([n.title?.text, n.title?.w, n.prev?.x]);
    }
    R.dayTitle = { distinctPrevX: [...new Set(xs.map((x) => x[2]))], widest: xs.slice().sort((a, b) => b[1] - a[1])[0] };
    await s.shot("32-toolbar-long-day-title", { clip: { x: 700, y: 0, width: 740, height: 60 } });
    await s.key("t");
    save();

    // agenda: render counts when one row is selected
    await s.focusCalendar();
    await page.keyboard.press("a");
    await page.waitForSelector("button[data-cal-event]", { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(800);
    R.agendaDom = await page.evaluate(() => ({
      rows: document.querySelectorAll("button[data-cal-event]").length,
      nodes: document.querySelector("[role=region]").querySelectorAll("*").length,
      blurredHeadings: [...document.querySelectorAll("[role=region] h2")].filter((h) => getComputedStyle(h).backdropFilter !== "none").length,
      contentVisibility: getComputedStyle(document.querySelector("[data-agenda-day]")).contentVisibility,
    })).catch((e) => ({ err: String(e) }));
    await page.evaluate(() => window.__resetCommits());
    await page.locator("button[data-cal-event]").nth(4).click().catch(() => {});
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    const st = await page.evaluate(() => JSON.parse(JSON.stringify(window.__commits)));
    R.agendaSelect = { commits: st.commits, AgendaRow: st.renders.AgendaRow ?? 0, AgendaView: st.renders.AgendaView ?? 0 };
    await s.close();
    save();
  }
}

await browser.close();
save();
console.log("done", Object.keys(report));
