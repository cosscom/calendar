// Independent round-2 verification probes for the free tools.
//
//   PART=sweep|builder|explainer|quickadd|spring|tz|site|hydrate|stress|selftest|extras node screenshots/audit/_scripts/verify-tools.mjs
//   → screenshots/audit/round-2/tools/verify-*.png and verify-report.json (merged per PART)
//
// Read-only: never writes outside round-2/tools/verify-*.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, "screenshots/audit/round-2/tools");
const REPORT = process.env.VERIFY_REPORT ? path.join(OUT, process.env.VERIFY_REPORT) : path.join(OUT, "verify-report.json");
const PARTS = (process.env.PART ?? "selftest,sweep,builder,explainer,quickadd,spring,tz,site,hydrate,extras,stress").split(",");
const FIXED_NOW = "2026-10-12T10:30:00+01:00";
const TZ = "Europe/London";

const PAGES = {
  index: "/tools",
  quickadd: "/tools/quick-add",
  builder: "/tools/rrule-builder",
  explainer: "/tools/rrule",
  spring: "/tools/spring-easing",
  tz: "/tools/timezones",
};

// each part owns its top-level key; merge on write so parts can run in separate processes
const report = {};
const save = () => {
  const disk = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, "utf8")) : {};
  fs.writeFileSync(REPORT, JSON.stringify({ ...disk, ...report }, null, 1));
};

const STILL_CSS = `
  .landing-rise { animation: none !important; }
  .landing-reveal { opacity: 1 !important; translate: none !important; transition: none !important; }
  html { scroll-behavior: auto !important; }
  nextjs-portal { display: none !important; }
  html.audit-crop header.sticky { position: static !important; }
`;

async function ctxFor(browser, { scheme = "light", w = 1440, h = 900, tz = TZ, touch = false, fixed = FIXED_NOW, reduced = false, dpr = 1 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: dpr,
    hasTouch: touch,
    colorScheme: scheme,
    timezoneId: tz,
    locale: "en-GB",
    reducedMotion: reduced ? "reduce" : "no-preference",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addInitScript((s) => {
    try { localStorage.setItem("kloq-scheme", s); localStorage.removeItem("kloq-theme"); } catch {}
  }, scheme);
  ctx._fixed = fixed;
  return ctx;
}

async function open(ctx, url, { still = true } = {}) {
  const page = await ctx.newPage();
  page._log = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") page._log.push(`${m.type()}: ${m.text().slice(0, 500)}`);
  });
  page.on("pageerror", (e) => page._log.push(`pageerror: ${String(e.message).slice(0, 500)}`));
  if (ctx._fixed) await page.clock.setFixedTime(new Date(ctx._fixed));
  await page.goto(`${BASE}${url}`, { waitUntil: "load", timeout: 90_000 });
  if (still) await page.addStyleTag({ content: STILL_CSS });
  await page.waitForFunction(
    () => {
      const el = document.querySelector("main h1");
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber"));
    },
    null,
    { timeout: 90_000 },
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return page;
}

const shot = async (page, name, { el = null, full = false } = {}) => {
  const file = path.join(OUT, `verify-${name}.png`);
  await page.evaluate((crop) => document.documentElement.classList.toggle("audit-crop", crop), !!el || full);
  await page.waitForTimeout(250);
  if (el) await el.screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: full });
  return path.basename(file);
};

const tool = (page) => page.locator("main [data-tool-card]").first();

/* ---------- in-page measurement ---------- */

function measure() {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const out = { vw, scrollWidth: de.scrollWidth, pageOverflow: de.scrollWidth > vw + 1, wide: [], clipped: [], cut: [] };

  // 1. anything wider than the viewport that is not inside a scroller
  for (const el of document.querySelectorAll("main *")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      const cs = getComputedStyle(el);
      if (cs.position === "absolute" && cs.clip !== "auto") continue; // sr-only
      if (el.closest(".sr-only")) continue;
      out.wide.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).slice(0, 50)} l=${Math.round(r.left)} r=${Math.round(r.right)}`);
      if (out.wide.length > 6) break;
    }
  }
  // 2. boxes that hide their own overflow
  for (const el of document.querySelectorAll("main *")) {
    if (el.clientWidth < 8) continue;
    const cs = getComputedStyle(el);
    const hidesX = cs.overflowX === "hidden" || cs.overflowX === "clip";
    const hidesY = cs.overflowY === "hidden" || cs.overflowY === "clip";
    if (el.tagName === "INPUT" || el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
    if (hidesX && el.scrollWidth > el.clientWidth + 1) {
      out.clipped.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(" ").slice(0, 4).join(".")} x+${el.scrollWidth - el.clientWidth} ellipsis=${cs.textOverflow === "ellipsis"} text="${el.textContent.trim().slice(0, 30)}"`);
    }
    if (hidesY && el.scrollHeight > el.clientHeight + 1 && cs.textOverflow !== "ellipsis") {
      out.clipped.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(" ").slice(0, 4).join(".")} y+${el.scrollHeight - el.clientHeight}`);
    }
  }
  return out;
}

// WCAG contrast of every visible text node against what is painted behind it, sampled by elementsFromPoint
// (so absolutely-positioned overlays — the map's numerals — are measured against the cell under them).
function contrastPass(rootSel) {
  const root = document.querySelector(rootSel) ?? document.body;
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const px = () => [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  const paint = (color, alpha = 1) => { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); };
  const out = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue.trim()) continue;
    const el = t.parentElement;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || el.closest(".sr-only") || el.closest("[hidden]")) continue;
    const range = document.createRange();
    range.selectNodeContents(t);
    const r = range.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const x = r.left + Math.min(r.width / 2, 6);
    const y = r.top + r.height / 2;
    if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) continue;
    // stack under the text, back to front
    const stack = document.elementsFromPoint(x, y).reverse();
    paint("#fff");
    for (const n of stack) {
      const ncs = getComputedStyle(n);
      if (ncs.backgroundColor && ncs.backgroundColor !== "rgba(0, 0, 0, 0)") {
        let op = 1;
        for (let p = n; p; p = p.parentElement) op *= Number(getComputedStyle(p).opacity);
        paint(ncs.backgroundColor, op);
      }
    }
    const bg = px();
    let alpha = 1;
    for (let p = el; p; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
    if (alpha === 0) continue;
    paint(cs.color, alpha);
    const fg = px();
    const [a, b] = [lum(fg), lum(bg)].sort((p, q) => q - p);
    const ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      const cls = String(el.className.baseVal ?? el.className).split(/\s+/).filter((k) => /^(text-|bg-|opacity|placeholder)/.test(k)).join(" ");
      const key = `${el.tagName.toLowerCase()}|${cls}|${size}px|fg ${fg.join(",")}|bg ${bg.join(",")}`;
      const prev = out.get(key);
      if (prev) prev.n++;
      else out.set(key, { ratio: Math.round(ratio * 100) / 100, sample: t.nodeValue.trim().slice(0, 28), n: 1 });
    }
  }
  return [...out.entries()].map(([k, v]) => ({ el: k, ...v }));
}

function controls(rootSel) {
  const root = document.querySelector(rootSel);
  if (!root) return [];
  const els = [...root.querySelectorAll("button, input, select, textarea, a[href], [tabindex], [role=radio], [role=combobox], [role=slider]")];
  return els
    .filter((el) => el.getAttribute("aria-hidden") !== "true" && !el.closest("[aria-hidden=true]"))
    .map((el) => {
      const box = el.closest("[data-slot=slider-thumb]") ?? el;
      const r = box.getBoundingClientRect();
      const cs = getComputedStyle(el);
      // the coarse-pointer hit area is an ::after on the primitive
      const after = getComputedStyle(el, "::after");
      const name =
        el.getAttribute("aria-label") ||
        (el.getAttribute("aria-labelledby") && el.getAttribute("aria-labelledby").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ")) ||
        (el.labels && el.labels[0]?.textContent) ||
        el.textContent.trim() ||
        "";
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role"),
        type: el.getAttribute("type"),
        slot: el.getAttribute("data-slot") ?? el.closest("[data-slot]")?.getAttribute("data-slot") ?? null,
        name: name.slice(0, 44),
        w: Math.round(r.width),
        h: Math.round(r.height),
        font: cs.fontSize,
        family: cs.fontFamily.split(",")[0].replace(/"/g, "").slice(0, 18),
        weight: cs.fontWeight,
        radius: cs.borderRadius,
        tab: el.tabIndex,
        afterH: after.content !== "none" ? after.height : null,
        afterW: after.content !== "none" ? after.width : null,
      };
    });
}

/* ---------- parts ---------- */

async function sweep(browser) {
  const res = (report.sweep = {});
  const widths = [320, 375, 768, 1024, 1440];
  for (const scheme of ["light", "dark"]) {
    for (const w of widths) {
      const ctx = await ctxFor(browser, { scheme, w, h: w < 500 ? 812 : 900, touch: w < 500 });
      for (const [id, url] of Object.entries(PAGES)) {
        const key = `${id}--${scheme}-${w}`;
        try {
          const page = await open(ctx, url);
          if (id !== "index") await page.waitForTimeout(300);
          const m = await page.evaluate(measure);
          // contrast with the tool scrolled into view
          const hasTool = await page.locator("main [data-tool-card]").count();
          let low = [];
          if (hasTool) {
            const h = await tool(page).evaluate((el) => el.getBoundingClientRect().height);
            await page.setViewportSize({ width: w, height: Math.max(900, Math.ceil(h) + 400) });
            await tool(page).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80));
            await page.waitForTimeout(150);
            low = await page.evaluate(contrastPass, "main [data-tool-card]");
          } else {
            const h = await page.evaluate(() => document.documentElement.scrollHeight);
            await page.setViewportSize({ width: w, height: h });
            await page.waitForTimeout(150);
            low = await page.evaluate(contrastPass, "main");
          }
          const edges = await page.evaluate(() => {
            const left = (sel) => {
              const el = document.querySelector(sel);
              return el ? Math.round(el.getBoundingClientRect().left) : null;
            };
            const h1 = document.querySelector("main h1");
            const cs = h1 ? getComputedStyle(h1) : null;
            return {
              headerLogo: left("header a"),
              h1: left("main h1"),
              h1Font: cs?.fontSize,
              h1Weight: cs?.fontWeight,
              h1Lh: cs?.lineHeight,
              h1Track: cs?.letterSpacing,
              toolCard: left("main [data-tool-card]"),
              footer: left("footer a"),
            };
          });
          res[key] = { ...m, low, edges, log: page._log };
          await page.close();
        } catch (e) {
          res[key] = { error: String(e.message).split("\n")[0] };
        }
      }
      await ctx.close();
      console.log("sweep done", scheme, w);
      save();
    }
  }
}

async function builder(browser) {
  const res = (report.builder = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.builder);
  const t = tool(page);
  const radio = (name) => t.getByRole("radio", { name, exact: true });
  const rule = async () => (await t.locator("[data-code-pane] pre").first().innerText()).trim();
  const english = async () => (await t.locator("p.font-heading").first().innerText()).trim();
  const dates = async () => t.locator("ol li").allInnerTexts();
  await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });

  res.controls = await page.evaluate(controls, "main [data-tool-card]");
  res.default = { rule: await rule(), english: await english() };
  res.toggleStates = await t.evaluate((root) => {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const card = getComputedStyle(root).backgroundColor;
    const rgb = (color) => { ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = card; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
    const on = root.querySelector("[data-slot=toggle-group] [aria-pressed=true]");
    const off = root.querySelector("[data-slot=toggle-group] [aria-pressed=false]");
    const a = rgb(getComputedStyle(on).backgroundColor);
    const b = rgb(getComputedStyle(off).backgroundColor);
    return { pressed: a.join(","), unpressed: b.join(","), ratio: ratio(a, b), pressedWeight: getComputedStyle(on).fontWeight, unpressedWeight: getComputedStyle(off).fontWeight, pressedColor: getComputedStyle(on).color, unpressedColor: getComputedStyle(off).color };
  });

  // roles / names
  res.groups = await t.evaluate((root) =>
    [...root.querySelectorAll("[role=radiogroup],[role=group],[data-slot=toggle-group]")].map((g) => ({
      role: g.getAttribute("role"),
      labelledby: g.getAttribute("aria-labelledby") ? document.getElementById(g.getAttribute("aria-labelledby"))?.textContent : null,
      label: g.getAttribute("aria-label"),
    })),
  );

  // every frequency
  res.freq = {};
  for (const f of ["Day", "Week", "Month", "Year"]) {
    await radio(f).click();
    await page.waitForTimeout(150);
    res.freq[f] = { rule: await rule(), english: await english(), dates: (await dates()).length, label: await t.getByText(/^Every N /).innerText() };
  }
  await radio("Week").click();

  // keyboard on the segmented control
  await radio("Week").focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  res.segArrowRight = { rule: await rule(), focused: await page.evaluate(() => document.activeElement?.textContent) };
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(150);

  // number field: empty, zero, over max, negative, decimals, steppers
  const interval = t.getByLabel(/^Every N/);
  const nf = {};
  await interval.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(150);
  nf.emptied = { value: await interval.inputValue(), rule: await rule(), english: await english(), ariaInvalid: await interval.getAttribute("aria-invalid") };
  nf.emptiedShot = await shot(page, "10-builder-interval-emptied--light-1440", { el: t });
  await page.keyboard.press("Tab");
  await page.waitForTimeout(150);
  nf.emptiedAfterBlur = { value: await interval.inputValue(), rule: await rule() };
  nf.emptiedBlurShot = await shot(page, "11-builder-interval-emptied-blurred--light-1440", { el: t });
  for (const typed of ["0", "500", "-3", "2.5", "abc", "3"]) {
    await interval.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(typed);
    await page.waitForTimeout(150);
    const during = { value: await interval.inputValue(), rule: await rule(), english: await english() };
    await page.keyboard.press("Tab");
    await page.waitForTimeout(150);
    nf[`typed ${typed}`] = { during, after: { value: await interval.inputValue(), rule: await rule() } };
  }
  await interval.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("1");
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(100);
  nf.arrowUp = await interval.inputValue();
  await t.getByRole("button", { name: "Increase" }).first().click();
  await page.waitForTimeout(100);
  nf.incClick = { value: await interval.inputValue(), decDisabled: await t.getByRole("button", { name: "Decrease" }).first().isDisabled() };
  await interval.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("2.5");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(200);
  nf.decimal = { value: await interval.inputValue(), rule: await rule(), english: await english(), dates: await dates() };
  nf.decimalShot = await shot(page, "19-builder-interval-decimal--light-1440", { el: t });
  await interval.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("1");
  await page.keyboard.press("Tab");
  nf.stepperNames = await t.locator("[data-slot=number-field] button, [data-slot=number-field-group] button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")));
  res.numberField = nf;

  // weekly, no days / all days
  for (const d of ["Monday", "Wednesday", "Friday"]) await t.getByRole("button", { name: d, exact: true }).click();
  await page.waitForTimeout(150);
  res.noDays = { rule: await rule(), english: await english(), dates: await dates(), pressed: await t.locator("[data-slot=toggle-group] [aria-pressed=true]").count() };
  await t.getByRole("button", { name: "Sunday", exact: true }).click();
  await t.getByRole("button", { name: "Monday", exact: true }).click();
  await page.waitForTimeout(150);
  res.dayOrder = { rule: await rule(), english: await english() };
  // toggle group keyboard
  await t.getByRole("button", { name: "Monday", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  res.toggleArrow = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  res.toggleSpace = await rule();

  // monthly: day-of-month 31, nth weekday incl. fifth
  await radio("Month").click();
  const day = t.getByLabel("Day", { exact: true });
  await day.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("45");
  await page.waitForTimeout(150);
  res.day45 = { during: { value: await day.inputValue(), rule: await rule(), english: await english() } };
  await page.keyboard.press("Tab");
  await page.waitForTimeout(150);
  res.day45.after = { value: await day.inputValue(), rule: await rule(), english: await english(), dates: await dates() };
  await radio("Nth weekday").click();
  const pick = async (label, option) => {
    await t.getByRole("combobox", { name: label }).click();
    await page.waitForTimeout(250);
    await page.getByRole("option", { name: option, exact: true }).click();
    await page.waitForTimeout(250);
  };
  res.nth = {};
  for (const o of ["first", "fifth", "last"]) {
    await pick("Which", o);
    res.nth[o] = { rule: await rule(), english: await english(), dates: await dates() };
  }
  await pick("Which", "fifth");
  await pick("Weekday", "Friday");
  res.nth.fifthFriday = { rule: await rule(), english: await english(), dates: await dates() };
  res.nthShot = await shot(page, "12-builder-monthly-fifth-friday--light-1440", { el: t });
  // open select shot
  await t.getByRole("combobox", { name: "Which" }).click();
  await page.waitForTimeout(350);
  res.selectOpenShot = await shot(page, "13-builder-select-open--light-1440", {});
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);

  // yearly Feb 30/31
  await radio("Year").click();
  await pick("Month", "February");
  const yday = t.getByLabel("Day", { exact: true });
  await yday.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("30");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(200);
  res.feb30 = { rule: await rule(), english: await english(), dates: await dates(), heading: await t.locator("h2").allInnerTexts() };

  // ends
  await radio("Week").click();
  await radio("After N").click();
  await page.waitForTimeout(150);
  res.endsCount = { rule: await rule(), english: await english(), dates: (await dates()).length };
  const occ = t.getByLabel("Occurrences");
  await occ.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("3");
  await page.waitForTimeout(150);
  res.endsCount3 = { rule: await rule(), dates: (await dates()).length, heading: await t.locator("h2").allInnerTexts() };
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(150);
  res.endsCountEmpty = { value: await occ.inputValue(), rule: await rule(), english: await english() };
  await radio("On a date").click();
  await page.waitForTimeout(150);
  const until = t.getByLabel("Last date");
  res.endsUntil = { value: await until.inputValue(), rule: await rule(), english: await english(), type: await until.getAttribute("type"), box: await until.evaluate((el) => ({ h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width, font: getComputedStyle(el).fontFamily.split(",")[0] })) };
  await until.fill("");
  await page.waitForTimeout(150);
  res.endsUntilEmpty = { value: await until.inputValue(), rule: await rule(), english: await english() };
  res.endsUntilEmptyShot = await shot(page, "14-builder-until-empty--light-1440", { el: t });
  await until.fill("2020-01-01");
  await page.waitForTimeout(150);
  res.endsUntilPast = { rule: await rule(), english: await english(), dates: await dates(), panes: await t.locator("h2").allInnerTexts(), emptyText: await t.locator("section p.text-sm.text-muted-foreground").allInnerTexts() };
  res.endsUntilPastShot = await shot(page, "15-builder-until-past--light-1440", { el: t });
  await radio("Never").click();

  // presets: each loads the rule it advertises?
  res.presets = [];
  const presetPane = t.locator("section", { hasText: "start from a preset" }).last();
  const n = await presetPane.getByRole("button").count();
  for (let i = 0; i < n; i++) {
    const b = presetPane.getByRole("button").nth(i);
    const label = await b.innerText();
    await b.click();
    await page.waitForTimeout(200);
    res.presets.push({ label, rule: await rule(), english: await english(), first: (await dates())[0] });
  }
  // expected rules straight from kloq
  res.presetShot = await shot(page, "16-builder-preset-annual-loaded--light-1440", { el: t });

  // preset after a state that the loader does not reset
  await radio("Week").click();
  await radio("After N").click();
  await presetPane.getByRole("button").first().click();
  await page.waitForTimeout(200);
  res.presetAfterCount = { rule: await rule() };

  // copy
  await t.getByRole("button", { name: "Copy rule" }).click();
  await page.waitForTimeout(200);
  res.copy = { clipboard: await page.evaluate(() => navigator.clipboard.readText()), rule: await rule(), nameAfter: await t.locator("[data-code-pane] button").first().getAttribute("aria-label") };
  res.log = page._log;
  await page.close();
  await ctx.close();

  // 375 dark + touch: hit areas and shots of states
  for (const [scheme, w] of [["dark", 375], ["light", 375], ["light", 768], ["dark", 1024]]) {
    const c2 = await ctxFor(browser, { scheme, w, h: 900, touch: w < 500, dpr: w < 500 ? 2 : 1 });
    const p2 = await open(c2, PAGES.builder);
    const t2 = tool(p2);
    await p2.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
    await t2.getByRole("radio", { name: "Month", exact: true }).click();
    await t2.getByRole("radio", { name: "Nth weekday", exact: true }).click();
    await t2.getByRole("radio", { name: "On a date", exact: true }).click();
    await p2.waitForTimeout(250);
    res[`controls-${scheme}-${w}`] = await p2.evaluate(controls, "main [data-tool-card]");
    res[`measure-${scheme}-${w}`] = await p2.evaluate(measure);
    await shot(p2, `17-builder-monthly-nth-until--${scheme}-${w}`, { el: t2 });
    await t2.getByRole("radio", { name: "Year", exact: true }).click();
    await t2.getByRole("radio", { name: "After N", exact: true }).click();
    await p2.waitForTimeout(250);
    res[`measure-yearly-${scheme}-${w}`] = await p2.evaluate(measure);
    await shot(p2, `18-builder-yearly-count--${scheme}-${w}`, { el: t2 });
    await p2.close();
    await c2.close();
  }
  save();
}

async function explainer(browser) {
  const res = (report.explainer = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.explainer);
  const t = tool(page);
  const input = t.getByLabel("An RFC 5545 recurrence rule");
  const state = async () => ({
    value: await input.inputValue(),
    english: (await t.locator("section").nth(1).innerText()).replace(/\s+/g, " ").slice(0, 160),
    panes: await t.locator("h2").allInnerTexts(),
    dates: await t.locator("ol li").count(),
    codePanes: await t.locator("[data-code-pane]").count(),
    invalid: await input.getAttribute("aria-invalid"),
    describedby: await input.getAttribute("aria-describedby"),
    live: await t.locator("[aria-live],[role=status],[role=alert]").count(),
  });
  await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
  res.default = await state();
  res.controls = await page.evaluate(controls, "main [data-tool-card]");
  const cases = {
    empty: "",
    malformed: "FREQ=SOMETIMES;BYDAY=XX",
    garbage: "hello world",
    noFreq: "BYDAY=MO",
    prefix: "RRULE:FREQ=DAILY;COUNT=3",
    lower: "freq=weekly;byday=mo",
    whitespace: "  FREQ=DAILY  ",
    long: "FREQ=MONTHLY;INTERVAL=2;BYDAY=1MO,2TU,3WE,4TH,-1FR;BYMONTH=1,2,3,4,5,6,7,8,9,10,11,12;BYSETPOS=1,2,3;WKST=SU;UNTIL=20301231T235959Z",
    fifth: "FREQ=MONTHLY;BYDAY=5FR",
    past: "FREQ=DAILY;UNTIL=20200101T000000Z",
    count1: "FREQ=DAILY;COUNT=1",
    dtstart: "DTSTART:20260101T090000Z\nRRULE:FREQ=DAILY",
    badInterval: "FREQ=DAILY;INTERVAL=0",
    badDay: "FREQ=WEEKLY;BYDAY=ZZ",
  };
  for (const [k, v] of Object.entries(cases)) {
    await input.fill(v);
    await page.waitForTimeout(200);
    res[k] = await state();
    if (["malformed", "empty", "long", "past", "count1"].includes(k)) res[`${k}Shot`] = await shot(page, `20-explainer-${k}--light-1440`, { el: t });
  }
  // example chips
  await t.getByRole("button", { name: "every third day, until" }).click();
  await page.waitForTimeout(200);
  res.exampleUntil = await state();
  // copy JSON
  await t.getByRole("button", { name: "Copy parsed rule" }).click();
  await page.waitForTimeout(200);
  res.copy = (await page.evaluate(() => navigator.clipboard.readText())).slice(0, 80);
  // focusable scroller
  res.pre = await t.locator("[data-code-pane] pre").first().evaluate((el) => ({ tab: el.tabIndex, label: el.getAttribute("aria-label"), role: el.getAttribute("role"), sw: el.scrollWidth, cw: el.clientWidth }));
  // hash
  await page.goto(`${BASE}${PAGES.explainer}#${encodeURIComponent("FREQ=WEEKLY;BYDAY=TU")}`);
  await page.waitForTimeout(800);
  res.hash = await state();
  await input.fill("FREQ=DAILY");
  await page.evaluate(() => { location.hash = encodeURIComponent("FREQ=YEARLY"); });
  await page.waitForTimeout(400);
  res.hashChange = await state();
  await page.goto(`${BASE}${PAGES.explainer}#%E0%A4%A`);
  await page.waitForTimeout(800);
  res.badHash = await state();
  res.log = page._log;
  await page.close();
  await ctx.close();
  for (const [scheme, w] of [["dark", 375], ["light", 375], ["dark", 768]]) {
    const c2 = await ctxFor(browser, { scheme, w, touch: w < 500, dpr: w < 500 ? 2 : 1 });
    const p2 = await open(c2, PAGES.explainer);
    await p2.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
    await tool(p2).getByLabel("An RFC 5545 recurrence rule").fill(cases.long);
    await p2.waitForTimeout(250);
    res[`long-measure-${scheme}-${w}`] = await p2.evaluate(measure);
    await shot(p2, `21-explainer-long--${scheme}-${w}`, { el: tool(p2) });
    await tool(p2).getByLabel("An RFC 5545 recurrence rule").fill(cases.malformed);
    await p2.waitForTimeout(250);
    await shot(p2, `22-explainer-malformed--${scheme}-${w}`, { el: tool(p2) });
    await p2.close();
    await c2.close();
  }
  save();
}

async function quickadd(browser) {
  const res = (report.quickadd = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.quickadd);
  const t = tool(page);
  const input = t.getByLabel("Type a sentence");
  const state = async () => ({
    facts: (await t.locator("dl").innerText()).replace(/\n+/g, " | "),
    marked: await t.locator("p.font-mono span.underline").evaluateAll((els) => els.map((e) => e.textContent)),
    legend: await t.locator("p[aria-hidden] > span").allInnerTexts(),
  });
  await page.waitForFunction(() => !document.querySelector("main dl")?.textContent.includes("…"), null, { timeout: 30_000 });
  res.default = await state();
  res.controls = await page.evaluate(controls, "main [data-tool-card]");
  const cases = {
    empty: "",
    spaces: "   ",
    unrecognised: "asdf qwerty zxcv",
    allDay: "flight to Lisbon on 14 Nov all day",
    long: "quarterly planning with sam@acme.com and jo@team.dev next Thursday 3-4pm in the Blue Room for 90 minutes",
    emoji: "🎉 party tomorrow 8pm",
    veryLong: "a".repeat(180) + " tomorrow 9am",
    html: "<b>x</b> tomorrow 9am",
  };
  for (const [k, v] of Object.entries(cases)) {
    await input.fill(v);
    await page.waitForTimeout(200);
    res[k] = { ...(await state()), m: (await page.evaluate(measure)).clipped };
    if (["veryLong", "empty", "spaces"].includes(k)) res[`${k}Shot`] = await shot(page, `30-quickadd-${k}--light-1440`, { el: t });
  }
  res.status = await t.locator("[role=status]").evaluateAll((els) => els.map((e) => ({ text: e.textContent, live: e.getAttribute("aria-live") })));
  res.log = page._log;
  await page.close();
  await ctx.close();
  for (const [scheme, w] of [["dark", 375], ["light", 320]]) {
    const c2 = await ctxFor(browser, { scheme, w, touch: true, dpr: 2 });
    const p2 = await open(c2, PAGES.quickadd);
    await p2.waitForTimeout(400);
    await tool(p2).getByLabel("Type a sentence").fill(cases.veryLong);
    await p2.waitForTimeout(250);
    res[`veryLong-measure-${scheme}-${w}`] = await p2.evaluate(measure);
    await shot(p2, `31-quickadd-verylong--${scheme}-${w}`, { el: tool(p2) });
    res[`controls-${scheme}-${w}`] = await p2.evaluate(controls, "main [data-tool-card]");
    await p2.close();
    await c2.close();
  }
  save();
}

async function spring(browser) {
  const res = (report.spring = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.spring);
  const t = tool(page);
  const readout = async () => ({
    overshoot: await t.getByText(/^overshoot/).innerText(),
    values: await t.locator("[data-slot=slider-value]").allInnerTexts(),
    code: (await t.locator("[data-code-pane] pre").innerText()).slice(0, 90),
    codeLen: (await t.locator("[data-code-pane] pre").innerText()).length,
    svgLabel: await t.locator("svg[role=img]").getAttribute("aria-label"),
  });
  res.default = await readout();
  res.controls = await page.evaluate(controls, "main [data-tool-card]");
  res.sliders = await t.locator("input[type=range]").evaluateAll((els) =>
    els.map((el) => ({
      name: el.getAttribute("aria-label") || (el.getAttribute("aria-labelledby") && document.getElementById(el.getAttribute("aria-labelledby"))?.textContent) || (el.labels && el.labels[0]?.textContent) || null,
      labelledby: el.getAttribute("aria-labelledby"),
      now: el.getAttribute("aria-valuenow"),
      value: el.value,
      min: el.min,
      max: el.max,
      step: el.step,
      valuetext: el.getAttribute("aria-valuetext"),
    })),
  );
  // keyboard
  const s0 = t.locator("input[type=range]").first();
  await page.keyboard.press("Tab");
  await s0.focus();
  await page.waitForTimeout(150);
  res.focusShot = await shot(page, "40-spring-slider-kbfocus--light-1440", { el: t });
  const kb = {};
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "PageUp", "PageDown", "Shift+ArrowRight", "Home", "End"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(120);
    kb[key] = (await readout()).values[0];
  }
  res.keyboard = kb;
  res.afterEnd = await readout();
  // extremes: min damping, max stiffness
  const s1 = t.locator("input[type=range]").nth(1);
  await s1.focus();
  await page.keyboard.press("Home");
  await page.waitForTimeout(300);
  res.extreme = await readout();
  res.extremeShot = await shot(page, "41-spring-extreme--light-1440", { el: t });
  // demo block: does the peak stay inside the track?
  const geom = await t.evaluate(async (root) => {
    const block = root.querySelector(".bg-brand.h-10");
    const track = block.parentElement;
    const frame = track.parentElement;
    const anims = block.getAnimations();
    const a = anims[0];
    let maxRight = 0;
    if (a) {
      const dur = a.effect.getTiming().duration;
      a.pause();
      for (let i = 0; i <= 200; i++) {
        a.currentTime = (dur * i) / 200;
        maxRight = Math.max(maxRight, block.getBoundingClientRect().right);
      }
      a.finish();
    }
    return { anims: anims.length, maxRight: Math.round(maxRight), trackRight: Math.round(track.getBoundingClientRect().right), frameRight: Math.round(frame.getBoundingClientRect().right), restLeft: Math.round(block.getBoundingClientRect().left), trackLeft: Math.round(track.getBoundingClientRect().left) };
  });
  res.demoGeometry = geom;
  // where the block rests after the animation (fill none → snaps back to 0?)
  await t.getByRole("button", { name: "Replay" }).click();
  await page.waitForTimeout(1800);
  res.restAfterReplay = await t.evaluate((root) => {
    const block = root.querySelector(".bg-brand.h-10");
    return { left: Math.round(block.getBoundingClientRect().left - block.parentElement.getBoundingClientRect().left), anims: block.getAnimations().length };
  });
  res.restShot = await shot(page, "42-spring-rest-after-replay--light-1440", { el: t });
  // presets
  res.presets = {};
  for (const p of ["drag settle", "resize", "keyboard", "loose"]) {
    await t.getByRole("button", { name: p, exact: true }).click();
    await page.waitForTimeout(200);
    res.presets[p] = { ...(await readout()), pressed: await t.getByRole("button", { name: p, exact: true }).getAttribute("aria-pressed") };
  }
  // over-damped min
  await s0.focus();
  await page.keyboard.press("Home");
  await s1.focus();
  await page.keyboard.press("End");
  await page.waitForTimeout(300);
  res.overdamped = await readout();
  res.overdampedShot = await shot(page, "43-spring-overdamped--light-1440", { el: t });
  // copy
  await t.getByRole("button", { name: "Copy easing" }).click();
  await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  res.copy = { head: clip.slice(0, 60), tail: clip.slice(-12), sameAsShown: clip === (await t.locator("[data-code-pane] pre").innerText()).trim(), validCss: await page.evaluate((v) => CSS.supports(v.replace(/;$/, "")), clip) };
  res.liveRegions = await t.locator("[aria-live],[role=status]").count();
  res.log = page._log;
  await page.close();
  await ctx.close();

  // pointer: drag a thumb, hit area at touch
  for (const [scheme, w] of [["dark", 375], ["light", 375], ["dark", 768], ["light", 1024], ["dark", 1440]]) {
    const c2 = await ctxFor(browser, { scheme, w, touch: w < 500, dpr: w < 500 ? 2 : 1 });
    const p2 = await open(c2, PAGES.spring);
    const t2 = tool(p2);
    res[`measure-${scheme}-${w}`] = await p2.evaluate(measure);
    res[`controls-${scheme}-${w}`] = (await p2.evaluate(controls, "main [data-tool-card]")).filter((c) => c.type === "range" || c.tag === "button");
    await t2.getByRole("button", { name: "loose", exact: true }).click();
    await p2.waitForTimeout(1600);
    await shot(p2, `44-spring-loose--${scheme}-${w}`, { el: t2 });
    await p2.close();
    await c2.close();
  }
  // reduced motion
  const c3 = await ctxFor(browser, { w: 1440, reduced: true });
  const p3 = await open(c3, PAGES.spring);
  res.reduced = await tool(p3).evaluate((root) => ({ onMount: root.querySelector(".bg-brand.h-10").getAnimations().length }));
  await tool(p3).getByRole("button", { name: "Replay" }).click();
  await p3.waitForTimeout(60);
  res.reduced.onReplay = await tool(p3).evaluate((root) => root.querySelector(".bg-brand.h-10").getAnimations().length);
  await p3.close();
  await c3.close();
  save();
}

async function tz(browser) {
  const res = (report.tz = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.tz);
  const t = tool(page);
  await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
  const grid = t.getByRole("grid");
  const snap = async () =>
    t.evaluate((root) => {
      const g = root.querySelector("[role=grid]");
      const rows = [...g.querySelectorAll("[role=row]")].map((r) => r.querySelector("[role=rowheader] span")?.textContent);
      const a = document.activeElement;
      return {
        rows,
        cells: g.querySelectorAll("[role=gridcell]").length,
        tabStops: [...root.querySelectorAll("button, input, a[href], [tabindex]")].filter((el) => el.tabIndex >= 0 && !el.disabled).map((el) => el.getAttribute("aria-label") || el.textContent.trim().slice(0, 20) || el.tagName),
        active: g.dataset.active,
        col: g.style.getPropertyValue("--tz-col"),
        focus: a ? `${a.tagName}${a.getAttribute("role") ? `[${a.getAttribute("role")}]` : ""} ${a.getAttribute("aria-label") ?? a.textContent.trim().slice(0, 20)}` : null,
        heading: root.querySelectorAll("h2")[0]?.textContent,
        overlap: root.querySelector("p.font-heading")?.textContent,
        readout: [...root.querySelectorAll("ul li")].map((li) => li.textContent),
      };
    });
  res.default = await snap();
  res.controls = (await page.evaluate(controls, "main [data-tool-card]")).filter((c) => c.role !== "gridcell");
  res.aria = await t.evaluate((root) => {
    const g = root.querySelector("[role=grid]");
    return {
      gridLabel: g.getAttribute("aria-label"),
      rowcount: g.getAttribute("aria-rowcount"),
      colcount: g.getAttribute("aria-colcount"),
      directChildrenRoles: [...g.children].map((c) => c.getAttribute("role") ?? (c.getAttribute("aria-hidden") ? "hidden" : "none")),
      cellSample: g.querySelector("[role=gridcell]").getAttribute("aria-label"),
      cellSelected: g.querySelector("[role=gridcell][aria-selected]") !== null,
      nowCellMarked: [...g.querySelectorAll("[role=gridcell]")].some((c) => c.getAttribute("aria-current") || /now/i.test(c.getAttribute("aria-label"))),
      live: [...root.querySelectorAll("[aria-live]")].map((el) => ({ live: el.getAttribute("aria-live"), atomic: el.getAttribute("aria-atomic"), text: el.textContent.slice(0, 50) })),
      overlapInGrid: !!g.querySelector("[aria-hidden] .bg-brand"),
    };
  });

  // numeral contrast against each band, both schemes handled in the per-scheme loop below

  // keyboard: tab order through the tool
  await page.locator("main h1").evaluate((el) => el.scrollIntoView());
  await t.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 120));
  const order = [];
  await page.evaluate(() => { document.querySelector("main [data-tool-card]").setAttribute("tabindex", "-1"); document.querySelector("main [data-tool-card]").focus(); document.querySelector("main [data-tool-card]").removeAttribute("tabindex"); });
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const a = document.activeElement;
      const inTool = !!a.closest("[data-tool-card]");
      return inTool ? `${a.getAttribute("role") ?? a.tagName.toLowerCase()}: ${a.getAttribute("aria-label") ?? a.textContent.trim().slice(0, 24)}` : `OUT ${a.tagName.toLowerCase()} ${a.textContent.trim().slice(0, 20)}`;
    });
    order.push(f);
    if (f.startsWith("OUT")) break;
  }
  res.tabOrder = order;

  // arrows
  const firstCell = grid.locator("[role=gridcell][tabindex='0']");
  await firstCell.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const nav = {};
  nav.start = (await snap()).focus;
  for (const key of ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowLeft", "Home", "End", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowUp", "PageDown", "Enter", " "]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
    const s = await snap();
    nav[`${Object.keys(nav).length} ${key}`] = `${s.focus} | col ${s.col} | ${s.heading} | scrollY ${await page.evaluate(() => Math.round(scrollY))}`;
  }
  res.nav = nav;
  await grid.locator("[data-row='1'][data-col='14']").focus();
  await page.waitForTimeout(150);
  res.focusState = await snap();
  res.focusRing = await grid.locator("[data-row='1'][data-col='14']").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset}`, bg: cs.backgroundColor, visible: el.matches(":focus-visible") };
  });
  res.focusShot = await shot(page, "50-tz-cell-kbfocus--light-1440", { el: t });
  // leaving the grid by Tab: does the readout go back to "right now"?
  await page.keyboard.press("Tab");
  await page.waitForTimeout(150);
  res.afterTabOut = await snap();

  // remove a zone by keyboard: where does focus go?
  const rm = t.getByRole("button", { name: /^Remove / }).first();
  await rm.focus();
  res.removeName = await rm.getAttribute("aria-label");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
  res.afterRemove = await snap();
  // remove all
  while ((await t.getByRole("button", { name: /^Remove / }).count()) > 0) {
    await t.getByRole("button", { name: /^Remove / }).first().click();
    await page.waitForTimeout(120);
  }
  res.single = await snap();
  res.singleShot = await shot(page, "51-tz-single-zone--light-1440", { el: t });

  // picker
  const input = t.getByRole("combobox", { name: "Add a time zone" });
  const pk = {};
  await input.click();
  await page.waitForTimeout(500);
  const opts = () => page.getByRole("option").allInnerTexts();
  pk.openOptions = (await opts()).length;
  pk.openFirst = (await opts()).slice(0, 4);
  pk.popup = await page.evaluate(() => {
    const p = document.querySelector("[data-slot=combobox-popup]");
    if (!p) return null;
    const r = p.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth };
  });
  pk.openShot = await shot(page, "52-tz-picker-open--light-1440", {});
  await input.fill("zzzzqq");
  await page.waitForTimeout(350);
  pk.noResults = { options: (await opts()).length, empty: await page.locator("[data-slot=combobox-empty]").allInnerTexts(), expanded: await input.getAttribute("aria-expanded") };
  pk.noResultsShot = await shot(page, "53-tz-picker-no-results--light-1440", {});
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  pk.enterOnEmpty = (await snap()).rows;
  for (const q of ["tokyo", "ho chi minh", "kolkata", "new york", "utc", "pst", "+5:30", "São", "sao paulo"]) {
    await input.fill(q);
    await page.waitForTimeout(300);
    pk[`q:${q}`] = (await opts()).slice(0, 3);
  }
  await input.fill("tokyo");
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  pk.afterEnter = { ...(await snap()), inputValue: await input.inputValue(), expanded: await input.getAttribute("aria-expanded") };
  await input.fill("lon");
  await page.waitForTimeout(300);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  pk.afterEscape = { inputValue: await input.inputValue(), expanded: await input.getAttribute("aria-expanded"), focus: (await snap()).focus };
  // click an option with the mouse
  await input.fill("auckland");
  await page.waitForTimeout(300);
  await page.getByRole("option").first().click();
  await page.waitForTimeout(400);
  pk.afterClick = { rows: (await snap()).rows, inputValue: await input.inputValue(), focus: (await snap()).focus, expanded: await input.getAttribute("aria-expanded") };
  // already-added zone can't be added again; own zone
  await input.fill("london");
  await page.waitForTimeout(300);
  pk.ownZone = (await opts()).slice(0, 3);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  res.picker = pk;

  // many zones
  for (const q of ["sydney", "kolkata", "los angeles", "dubai", "honolulu", "kathmandu", "lagos", "berlin", "new york", "sao paulo"]) {
    await input.fill(q);
    await page.waitForTimeout(280);
    if ((await page.getByRole("option").count()) > 0) {
      await page.keyboard.press("Enter");
      await page.waitForTimeout(200);
    }
  }
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 2);
  await page.waitForTimeout(200);
  res.many = await snap();
  res.manyMeasure = await page.evaluate(measure);
  res.manyShot = await shot(page, "54-tz-many-zones--light-1440", { el: t });
  // hover a cell
  await grid.locator("[data-row='2'][data-col='20']").hover();
  await page.waitForTimeout(200);
  res.hover = await snap();
  res.hoverShot = await shot(page, "55-tz-many-hover--light-1440", { el: t });
  res.log = page._log;
  await page.close();
  await ctx.close();

  // per scheme / width: band colours, numeral contrast, layout, touch
  for (const scheme of ["light", "dark"]) {
    for (const w of [320, 375, 640, 768, 1024, 1440]) {
      const c2 = await ctxFor(browser, { scheme, w, h: 1100, touch: w < 500, dpr: w < 500 ? 2 : 1 });
      const p2 = await open(c2, PAGES.tz);
      const t2 = tool(p2);
      await p2.waitForSelector("main [role=grid]", { timeout: 30_000 });
      const key = `${scheme}-${w}`;
      res[`bands-${key}`] = await t2.evaluate((root) => {
        const c = document.createElement("canvas");
        c.width = c.height = 1;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        const rgb = (color, over = "#fff") => { ctx.globalAlpha = 1; ctx.fillStyle = over; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
        const card = rgb(getComputedStyle(root).backgroundColor);
        const overlay = root.querySelector("[role=row] [aria-hidden].absolute span");
        const fg = rgb(getComputedStyle(overlay).color);
        const out = { card: card.join(","), numeral: fg.join(","), numeralFont: getComputedStyle(overlay).fontSize, numeralsShown: getComputedStyle(overlay.parentElement).display !== "none" };
        const seen = {};
        for (const cell of root.querySelectorAll("[role=gridcell]")) {
          const cls = [...cell.classList].find((k) => k.startsWith("bg-("));
          if (seen[cls]) continue;
          seen[cls] = 1;
          const bg = rgb(getComputedStyle(cell).backgroundColor);
          out[cls] = { bg: bg.join(","), numeralRatio: ratio(fg, bg), vsCard: ratio(bg, card) };
        }
        const cells = [...root.querySelectorAll("[role=gridcell]")];
        const r0 = cells[0].getBoundingClientRect();
        out.cell = { w: Math.round(r0.width * 10) / 10, h: Math.round(r0.height) };
        const ruler = root.querySelector("[role=grid] > [aria-hidden] .grid");
        out.rulerLabels = [...ruler.children].filter((s) => s.textContent.trim()).map((s) => { const r = s.getBoundingClientRect(); return `${s.textContent}@${Math.round(r.left)}-${Math.round(r.right)}`; });
        // do neighbouring ruler labels collide?
        const boxes = [...ruler.children].filter((s) => s.textContent.trim()).map((s) => { const range = document.createRange(); range.selectNodeContents(s); return range.getBoundingClientRect(); });
        out.rulerCollisions = boxes.filter((b, i) => i > 0 && b.left < boxes[i - 1].right + 1).length;
        const now = root.querySelector("[role=grid] > [aria-hidden] .text-brand-foreground");
        out.nowLabel = now ? { ratio: ratio(rgb(getComputedStyle(now).color), card), font: getComputedStyle(now).fontSize } : null;
        const head = root.querySelector("[role=rowheader]").getBoundingClientRect();
        const strip = root.querySelector("[role=gridcell]").parentElement.getBoundingClientRect();
        out.layout = { headW: Math.round(head.width), stripW: Math.round(strip.width), stacked: strip.top > head.bottom - 2 };
        out.truncated = [...root.querySelectorAll("[role=rowheader] .truncate")].filter((s) => s.scrollWidth > s.clientWidth).map((s) => s.textContent);
        return out;
      });
      res[`measure-${key}`] = await p2.evaluate(measure);
      res[`controls-${key}`] = (await p2.evaluate(controls, "main [data-tool-card]")).filter((c) => c.role !== "gridcell");
      res[`low-${key}`] = await (async () => {
        await t2.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 40));
        await p2.waitForTimeout(100);
        return p2.evaluate(contrastPass, "main [data-tool-card]");
      })();
      if ([375, 768, 1440].includes(w)) {
        // focus a work cell and a night cell, measure the numeral actually painted
        const g2 = t2.getByRole("grid");
        if (w >= 768) {
          await g2.locator("[data-row='1'][data-col='14']").hover();
          await p2.waitForTimeout(200);
          await shot(p2, `56-tz-hover-col14--${scheme}-${w}`, { el: t2 });
          res[`low-hover-${key}`] = await p2.evaluate(contrastPass, "main [data-tool-card] [role=grid]");
          await p2.mouse.move(2, 2);
        } else {
          await g2.locator("[data-row='1'][data-col='14']").tap();
          await p2.waitForTimeout(250);
          res[`tap-${key}`] = await t2.evaluate((root) => ({ active: root.querySelector("[role=grid]").dataset.active, heading: root.querySelector("h2").textContent, focus: document.activeElement?.getAttribute("aria-label") }));
          await shot(p2, `57-tz-tap-col14--${scheme}-${w}`, { el: t2 });
        }
        // picker at this width
        const inp = t2.getByRole("combobox", { name: "Add a time zone" });
        await inp.click();
        await p2.waitForTimeout(500);
        await inp.fill("san");
        await p2.waitForTimeout(350);
        res[`picker-${key}`] = await p2.evaluate(() => {
          const p = document.querySelector("[data-slot=combobox-popup]");
          const i = document.querySelector("[role=combobox]");
          if (!p) return null;
          const r = p.getBoundingClientRect();
          const ir = i.getBoundingClientRect();
          const opt = p.querySelector("[role=option]");
          return { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, inputW: Math.round(ir.width), inputH: Math.round(ir.height), inputFont: getComputedStyle(i).fontSize, optH: opt ? Math.round(opt.getBoundingClientRect().height) : null, optFont: opt ? getComputedStyle(opt).fontSize : null, n: p.querySelectorAll("[role=option]").length, pageOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
        });
        await shot(p2, `58-tz-picker-results--${scheme}-${w}`, {});
        await inp.fill("zzzz");
        await p2.waitForTimeout(350);
        await shot(p2, `59-tz-picker-no-results--${scheme}-${w}`, {});
        await p2.keyboard.press("Escape");
      }
      await p2.close();
      await c2.close();
    }
  }

  // readers elsewhere: does the default state show an overlap? real clock, different zones
  res.elsewhere = {};
  for (const zone of ["America/Los_Angeles", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Europe/Berlin", "America/New_York", "Pacific/Honolulu", "UTC"]) {
    const c4 = await ctxFor(browser, { w: 1440, tz: zone });
    const p4 = await open(c4, PAGES.tz);
    await p4.waitForSelector("main [role=grid]", { timeout: 30_000 });
    res.elsewhere[zone] = await tool(p4).evaluate((root) => ({
      rows: [...root.querySelectorAll("[role=rowheader] span:first-child")].map((s) => s.textContent),
      overlap: root.querySelector("p.font-heading")?.textContent,
    }));
    await p4.close();
    await c4.close();
  }
  save();
}

async function site(browser) {
  const res = (report.site = {});
  for (const w of [375, 768, 1024, 1440]) {
    const ctx = await ctxFor(browser, { w });
    const row = {};
    for (const url of ["/", "/compare", "/waitlist", "/tools", "/tools/quick-add", "/tools/rrule-builder", "/tools/rrule", "/tools/spring-easing", "/tools/timezones"]) {
      try {
        const page = await open(ctx, url);
        row[url] = await page.evaluate(() => {
          const rect = (el) => (el ? { l: Math.round(el.getBoundingClientRect().left), r: Math.round(innerWidth - el.getBoundingClientRect().right), h: Math.round(el.getBoundingClientRect().height) } : null);
          const header = document.querySelector("header");
          const h1 = document.querySelector("main h1");
          const cs = h1 ? getComputedStyle(h1) : null;
          const hero = h1?.closest("section");
          const heroCs = hero ? getComputedStyle(hero) : null;
          const eyebrow = hero?.querySelector(".font-mono");
          const lede = hero?.querySelector("p");
          const secondSection = document.querySelectorAll("main > section")[1];
          const pane = document.querySelector("main [data-code-pane]");
          const paneBar = pane?.firstElementChild;
          const pre = pane?.querySelector("pre");
          const copy = pane?.querySelector("button");
          return {
            header: { h: Math.round(header.getBoundingClientRect().height), first: rect([...header.querySelectorAll("a")].find((a) => a.getBoundingClientRect().width > 8 && !a.classList.contains("sr-only") && getComputedStyle(a).position !== "absolute")), last: rect([...header.querySelectorAll("a,button")].filter((e) => e.getBoundingClientRect().width > 0).pop()), links: [...header.querySelectorAll("nav a")].filter((e) => e.getBoundingClientRect().width > 0).map((a) => `${a.textContent.trim()}${a.getAttribute("aria-current") ? "*" : ""}`) },
            h1: h1 ? { ...rect(h1), font: cs.fontSize, lh: cs.lineHeight, weight: cs.fontWeight, track: cs.letterSpacing, cls: h1.className.split(" ").filter((k) => k.startsWith("page-title")).join(" ") } : null,
            heroTop: hero ? Math.round(hero.getBoundingClientRect().top + scrollY) : null,
            heroPad: heroCs ? `${heroCs.paddingTop}/${heroCs.paddingBottom}` : null,
            eyebrow: eyebrow ? { font: getComputedStyle(eyebrow).fontSize, l: rect(eyebrow).l } : null,
            lede: lede ? { font: getComputedStyle(lede).fontSize, lh: getComputedStyle(lede).lineHeight, l: rect(lede).l, w: Math.round(lede.getBoundingClientRect().width) } : null,
            section2: secondSection ? { pad: `${getComputedStyle(secondSection).paddingTop}/${getComputedStyle(secondSection).paddingBottom}`, inner: rect(secondSection.firstElementChild) } : null,
            codePane: pane ? { radius: getComputedStyle(pane).borderRadius, bg: getComputedStyle(pane).backgroundColor, barH: Math.round(paneBar.getBoundingClientRect().height), barFont: getComputedStyle(paneBar).fontSize, preFont: getComputedStyle(pre).fontSize, preLh: getComputedStyle(pre).lineHeight, prePad: getComputedStyle(pre).padding, copy: copy ? `${Math.round(copy.getBoundingClientRect().width)}x${Math.round(copy.getBoundingClientRect().height)}` : null } : null,
            footer: rect(document.querySelector("footer a")),
          };
        });
        await page.close();
      } catch (e) {
        row[url] = { error: String(e.message).split("\n")[0] };
      }
    }
    res[w] = row;
    await ctx.close();
    save();
  }
}

async function hydrate(browser) {
  const res = (report.hydrate = {});
  // a reader in another zone/day, real HTML compared against first client render
  for (const [zone, when] of [["Pacific/Auckland", "2027-02-20T08:00:00Z"], ["America/Los_Angeles", "2026-12-31T23:30:00-08:00"], ["Asia/Kolkata", null]]) {
    const ctx = await ctxFor(browser, { w: 1440, tz: zone, fixed: when });
    for (const [id, url] of Object.entries(PAGES)) {
      const page = await open(ctx, url, { still: false });
      await page.waitForTimeout(800);
      res[`${id}@${zone}`] = page._log.filter((l) => /hydrat|did not match|mismatch|mounted yet|Warning|error/i.test(l));
      await page.close();
    }
    await ctx.close();
  }
  // layout shift between the server HTML and the settled page
  const ctx = await ctxFor(browser, { w: 1440 });
  for (const [id, url] of Object.entries(PAGES)) {
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date(FIXED_NOW));
    await page.addInitScript(() => {
      window.__cls = 0;
      window.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.hadRecentInput) continue;
          window.__cls += e.value;
          window.__shifts.push({ v: Math.round(e.value * 10000) / 10000, src: (e.sources ?? []).map((s) => (s.node?.tagName ?? "?") + "." + String(s.node?.className ?? "").slice(0, 40)).slice(0, 3) });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(`${BASE}${url}`, { waitUntil: "load", timeout: 90_000 });
    await page.waitForTimeout(2500);
    res[`cls-${id}`] = await page.evaluate(() => ({ cls: Math.round(window.__cls * 10000) / 10000, shifts: window.__shifts.slice(0, 6) }));
    await page.close();
  }
  await ctx.close();
  for (const w of [375]) {
    const c2 = await ctxFor(browser, { w, touch: true });
    for (const [id, url] of Object.entries(PAGES)) {
      const page = await c2.newPage();
      await page.clock.setFixedTime(new Date(FIXED_NOW));
      await page.addInitScript(() => {
        window.__cls = 0;
        window.__shifts = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (e.hadRecentInput) continue;
            window.__cls += e.value;
            window.__shifts.push({ v: Math.round(e.value * 10000) / 10000, src: (e.sources ?? []).map((s) => (s.node?.tagName ?? "?") + "." + String(s.node?.className ?? "").slice(0, 40)).slice(0, 3) });
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(`${BASE}${url}`, { waitUntil: "load", timeout: 90_000 });
      await page.waitForTimeout(2500);
      res[`cls-${id}-375`] = await page.evaluate(() => ({ cls: Math.round(window.__cls * 10000) / 10000, shifts: window.__shifts.slice(0, 6) }));
      await page.close();
    }
    await c2.close();
  }
  save();
}

// The fixer saw "Can't perform a React state update on a component that hasn't mounted yet" on 2 of 56 loads of quick-add.
// Record the JS call stack of the console.error (who scheduled the update) and whether an HMR frame preceded it.
async function stress(browser) {
  const res = (report.stress = { loads: {}, hits: [], hmrFrames: 0 });
  const N = Number(process.env.STRESS ?? 30);
  const targets = (process.env.STRESS_PAGES ?? "quickadd,explainer,builder,tz,spring,index").split(",");
  const variants = (process.env.STRESS_VARIANTS ?? "plain,throttled,fixedClock,typing").split(",");
  for (const id of targets) {
    for (const variant of variants) {
      const ctx = await ctxFor(browser, { w: variant === "throttled" ? 375 : 768, touch: variant === "throttled", fixed: null });
      await ctx.addInitScript(() => {
        window.__hits = [];
        const orig = console.error;
        console.error = function (...args) {
          try {
            const msg = String(args[0]);
            if (/mounted yet|hydrat|did not match|Cannot update a component/i.test(msg)) {
              window.__hits.push({ msg: msg.slice(0, 160), extra: args.slice(1).map((a) => String(a).slice(0, 600)), stack: new Error().stack.split("\n").slice(2, 26).map((l) => l.trim().replace(/https?:\/\/[^/]+\/_next\/static\/chunks\//, "")), t: Math.round(performance.now()), ready: document.readyState });
            }
          } catch {}
          return orig.apply(this, args);
        };
      });
      let hits = 0;
      for (let i = 0; i < N; i++) {
        const page = await ctx.newPage();
        const frames = [];
        page.on("websocket", (ws) => {
          ws.on("framereceived", (f) => {
            const p = typeof f.payload === "string" ? f.payload : "";
            if (/"(type|action)":"(built|sync|building|serverComponentChanges|turbopack-message|isrManifest)/.test(p) || /hmr|update/i.test(p.slice(0, 80))) frames.push(`${Date.now()} ${p.slice(0, 120)}`);
          });
        });
        if (variant === "fixedClock") await page.clock.setFixedTime(new Date(FIXED_NOW));
        if (variant === "throttled") {
          const cdp = await ctx.newCDPSession(page);
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
        }
        const t0 = Date.now();
        await page.goto(`${BASE}${PAGES[id]}`, { waitUntil: variant === "typing" ? "commit" : "load", timeout: 90_000 });
        if (variant === "typing") {
          // interact with the field before and while React hydrates it
          const input = page.locator("main input").first();
          await input.waitFor({ timeout: 30_000 }).catch(() => {});
          for (let k = 0; k < 6; k++) {
            await input.click({ timeout: 2000 }).catch(() => {});
            await page.keyboard.type("ab").catch(() => {});
            await page.waitForTimeout(60);
          }
        }
        await page.waitForTimeout(1200);
        const got = await page.evaluate(() => window.__hits ?? []).catch(() => []);
        res.hmrFrames += frames.length;
        if (got.length) {
          hits++;
          res.hits.push({ id, variant, i, loadedAt: t0, frames: frames.slice(-6), got });
        }
        await page.close();
      }
      await ctx.close();
      res.loads[`${id}-${variant}`] = { n: N, hits };
      save();
      console.log("stress", id, variant, hits, "/", N);
    }
  }
}

// One-off measurements behind individual round-2 findings.
async function extras(browser) {
  const res = (report.extras = {});

  // builder: the same Count field drives Day and Occurrences; toggle pressed state in both schemes; 320 labels
  for (const scheme of ["light", "dark"]) {
    const ctx = await ctxFor(browser, { scheme, w: 1440 });
    const page = await open(ctx, PAGES.builder);
    const t = tool(page);
    await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 60_000 });
    const rule = async () => (await t.locator("[data-code-pane] pre").first().innerText()).trim();
    res[`togglePressed-${scheme}`] = await t.evaluate((root) => {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const g = c.getContext("2d", { willReadFrequently: true });
      const card = getComputedStyle(root).backgroundColor;
      const rgb = (color) => { g.globalAlpha = 1; g.fillStyle = "#fff"; g.fillRect(0, 0, 1, 1); g.fillStyle = card; g.fillRect(0, 0, 1, 1); g.fillStyle = color; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
      const lum = ([r, gg, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b); };
      const on = rgb(getComputedStyle(root.querySelector("[data-slot=toggle-group] [aria-pressed=true]")).backgroundColor);
      const off = rgb(getComputedStyle(root.querySelector("[data-slot=toggle-group] [aria-pressed=false]")).backgroundColor);
      const [x, y] = [lum(on), lum(off)].sort((p, q) => q - p);
      return { pressed: on.join(","), unpressed: off.join(","), ratio: Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100 };
    });
    if (scheme === "light") {
      await t.getByRole("radio", { name: "Month", exact: true }).click();
      const day = t.getByLabel("Day", { exact: true });
      await day.click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("2.5"); await page.keyboard.press("Tab"); await page.waitForTimeout(200);
      res.dayDecimal = { value: await day.inputValue(), rule: await rule() };
      await day.click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("1"); await page.keyboard.press("Tab");
      await t.getByRole("radio", { name: "After N", exact: true }).click();
      const occ = t.getByLabel("Occurrences");
      await occ.click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("2.5"); await page.keyboard.press("Tab"); await page.waitForTimeout(200);
      res.countDecimal = { value: await occ.inputValue(), rule: await rule(), english: (await t.locator("p.font-heading").first().innerText()).trim() };
    }
    await ctx.close();
  }
  {
    const ctx = await ctxFor(browser, { w: 320, touch: true });
    const page = await open(ctx, PAGES.builder);
    const t = tool(page);
    await t.getByRole("radio", { name: "On a date", exact: true }).click();
    await page.waitForTimeout(300);
    res.builderTruncated320 = await t.evaluate((root) => [...root.querySelectorAll(".truncate")].filter((x) => x.scrollWidth > x.clientWidth).map((x) => `${x.textContent} ${x.clientWidth}/${x.scrollWidth}`));
    await shot(page, "23-builder-truncated-labels--light-320", { el: t });
    await ctx.close();
  }

  // heading scale: page h1 against the section h2s under it
  res.type = {};
  for (const w of [375, 768, 1024, 1440]) {
    const ctx = await ctxFor(browser, { w });
    for (const url of [PAGES.builder, "/compare"]) {
      const page = await open(ctx, url);
      res.type[`${url}@${w}`] = await page.evaluate(() => ({ h1: getComputedStyle(document.querySelector("main h1")).fontSize, h2: [...new Set([...document.querySelectorAll("main h2")].filter((h) => !h.closest("[data-tool-card]")).map((h) => getComputedStyle(h).fontSize))] }));
      await page.close();
    }
    await ctx.close();
  }

  // quick-add: realistic unbroken tokens in the result list
  for (const w of [375, 1440]) {
    const ctx = await ctxFor(browser, { w, touch: w < 500 });
    const page = await open(ctx, PAGES.quickadd);
    const input = tool(page).getByLabel("Type a sentence");
    for (const [k, v] of [["url", "review https://github.com/calcom/cal.com/pull/12345/files tomorrow 9am"], ["email", "sync with a.very.long.name.for.somebody@engineering.example-company.co.uk fri 2pm"]]) {
      await input.fill(v);
      await page.waitForTimeout(250);
      res[`quickadd-${k}-${w}`] = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, vw: innerWidth, card: Math.round(document.querySelector("main [data-tool-card]").getBoundingClientRect().right), widest: Math.round(Math.max(...[...document.querySelectorAll("main dl dd")].map((d) => d.getBoundingClientRect().left + d.scrollWidth))) }));
      if (w === 375 && k === "url") {
        await shot(page, "32-quickadd-url-title-overflow--light-375", { el: tool(page) });
        await shot(page, "33-quickadd-url-page-overflow--light-375", { full: true });
      }
    }
    await ctx.close();
  }

  // spring: where the block's right edge peaks, sampled from the WAAPI animation itself
  for (const w of [1440, 375]) {
    const ctx = await ctxFor(browser, { w, touch: w < 500 });
    const page = await open(ctx, PAGES.spring);
    const t = tool(page);
    for (const [name, setup] of [["default", async () => {}], ["loose", async () => t.getByRole("button", { name: "loose", exact: true }).click()], ["extreme", async () => { await t.locator("input[type=range]").nth(0).focus(); await page.keyboard.press("End"); await t.locator("input[type=range]").nth(1).focus(); await page.keyboard.press("Home"); }]]) {
      await setup();
      await page.waitForTimeout(1700);
      res[`springPeak-${name}-${w}`] = await t.evaluate((root) => {
        [...root.querySelectorAll("button")].find((x) => x.textContent.trim() === "Replay").click();
        const block = root.querySelector(".bg-brand.h-10");
        const track = block.parentElement;
        const a = block.getAnimations()[0];
        if (!a) return { anims: 0 };
        a.pause();
        const dur = a.effect.getTiming().duration;
        let peak = 0;
        for (let i = 0; i < 400; i++) { a.currentTime = (dur * i) / 400; peak = Math.max(peak, block.getBoundingClientRect().right); }
        a.cancel();
        return { peakRight: Math.round(peak), trackRight: Math.round(track.getBoundingClientRect().right), frameOverflow: getComputedStyle(track.parentElement).overflow, restOffset: Math.round(block.getBoundingClientRect().left - track.getBoundingClientRect().left) };
      });
    }
    await ctx.close();
  }

  // time zones: readout names at 640-700, the picker row, a zone that is already on the map, hover work
  for (const [scheme, w] of [["light", 640], ["dark", 700], ["light", 1440]]) {
    const ctx = await ctxFor(browser, { scheme, w, h: 1000 });
    const page = await open(ctx, PAGES.tz);
    await page.waitForSelector("main [role=grid]", { timeout: 60_000 });
    const t = tool(page);
    res[`tzReadout-${w}`] = await t.evaluate((root) => [...root.querySelectorAll("ul li span.truncate")].map((x) => `${x.textContent}: ${x.clientWidth}/${x.scrollWidth}`));
    res[`tzPickerRow-${w}`] = await t.evaluate((root) => {
      const i = root.querySelector("[role=combobox]");
      const wrap = i.closest("section").firstElementChild;
      const legend = root.querySelector("section:last-child p");
      const r = (e) => { const x = e.getBoundingClientRect(); return `${Math.round(x.left)}-${Math.round(x.right)} y${Math.round(x.top)}`; };
      return { input: r(i), wrapper: r(wrap), legend: r(legend), pane: r(i.closest("section")) };
    });
    if (w !== 1440) await shot(page, `60-tz-readout-truncated--${scheme}-${w}`, { el: t });
    if (w === 1440) {
      const input = t.getByRole("combobox", { name: "Add a time zone" });
      await input.click();
      await page.waitForTimeout(400);
      await input.fill("berlin");
      await page.waitForTimeout(400);
      res.tzTakenZone = { options: await page.getByRole("option").count(), empty: await page.locator("[data-slot=combobox-empty]").allInnerTexts() };
      await shot(page, "61-tz-picker-taken-zone-says-no-match--light-1440", {});
      await input.fill("São");
      await page.waitForTimeout(400);
      res.tzDiacritic = { options: await page.getByRole("option").count() };
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await page.mouse.move(2, 2);
      await t.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80));
      await page.evaluate(() => {
        const g = document.querySelector("main [role=grid]");
        window.__m = { rows: 0, grid: 0, other: 0 };
        new MutationObserver((list) => { for (const m of list) { if (m.target === g) window.__m.grid++; else if (m.target.closest?.("[role=row]") || m.target.parentElement?.closest("[role=row]")) window.__m.rows++; else window.__m.other++; } }).observe(document.querySelector("main [data-tool-card]"), { subtree: true, attributes: true, childList: true, characterData: true });
      });
      const grid = t.getByRole("grid");
      const a = await grid.locator("[data-row='0'][data-col='0']").boundingBox();
      const z = await grid.locator("[data-row='3'][data-col='23']").boundingBox();
      for (let i = 0; i <= 120; i++) await page.mouse.move(a.x + 5 + ((z.x - a.x) * i) / 120, a.y + 10 + ((z.y - a.y) * i) / 120);
      res.tzHoverMutations = await page.evaluate(() => window.__m);
    }
    await ctx.close();
  }

  // the fixer's load conditions for the unreproduced warning: three fresh contexts at once, index first, fixed clock
  {
    const hits = [];
    let loads = 0;
    const one = async (w, round) => {
      const ctx = await ctxFor(browser, { w, touch: w < 500, dpr: w < 500 ? 2 : 1 });
      await ctx.addInitScript(() => {
        window.__hits = [];
        const orig = console.error;
        console.error = function (...args) {
          try { const msg = String(args[0]); if (/mounted yet|hydrat|did not match/i.test(msg)) window.__hits.push({ msg: msg.slice(0, 120), stack: new Error().stack.split("\n").slice(2, 30).map((l) => l.trim()) }); } catch {}
          return orig.apply(this, args);
        };
      });
      for (const url of [PAGES.index, PAGES.quickadd, PAGES.builder]) {
        const page = await ctx.newPage();
        await page.clock.setFixedTime(new Date(FIXED_NOW));
        try { await page.goto(`${BASE}${url}`, { waitUntil: "load", timeout: 120_000 }); } catch { await page.close(); continue; }
        await page.addStyleTag({ content: STILL_CSS });
        await page.waitForTimeout(1500);
        loads++;
        const got = await page.evaluate(() => window.__hits ?? []).catch(() => []);
        if (got.length) hits.push({ w, round, url, got });
        await page.close();
      }
      await ctx.close();
    };
    for (let round = 0; round < Number(process.env.REPRO_ROUNDS ?? 7); round++) await Promise.all([1024, 768, 375].map((w) => one(w, round)));
    res.concurrentRepro = { loads, hits };
  }
}

// proves the contrast pass can fail: inject known-bad text into the tool card and expect it reported
async function selftest(browser) {
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.quickadd);
  await tool(page).evaluate((el) => {
    const p = document.createElement("p");
    p.id = "verify-selftest";
    p.style.color = "#c8c8c8";
    p.textContent = "low contrast canary";
    el.prepend(p);
    window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80);
  });
  await page.waitForTimeout(100);
  const low = await page.evaluate(contrastPass, "main [data-tool-card]");
  report.selftest = { canaryCaught: low.some((l) => /canary/.test(l.sample)), low };
  await page.close();
  await ctx.close();
}

const browser = await chromium.launch();
const table = { sweep, builder, explainer, quickadd, spring, tz, site, hydrate, stress, selftest, extras };
report.failures = {};
for (const part of PARTS) {
  const t0 = Date.now();
  try {
    await table[part](browser);
  } catch (e) {
    report.failures[part] = String(e.stack).split("\n").slice(0, 4).join(" | ");
    console.log("FAILED", part, String(e.message).split("\n")[0]);
  }
  save();
  console.log("part", part, Math.round((Date.now() - t0) / 1000), "s");
}
await browser.close();
