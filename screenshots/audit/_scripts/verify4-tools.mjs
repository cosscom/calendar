// The round-3 auditor's probes (verify3-tools.mjs), re-pointed at round-4 and kept in step with the DOM.
//
//   PART=sweep|reduced|builder|builderNarrow|explainer|quickadd|spring|tz|tzZones|tzReadoutLong|tzTouch|site|hydrate|perf|perfThrottle|extras|stress \
//     node screenshots/audit/_scripts/verify3-tools.mjs
//   → screenshots/audit/round-3/tools/verify-*.png and verify-report.json (merged per PART)
//
//   KLOQ_LIB_BUNDLES=<dir>  esbuild bundles of packages/kloq/src/lib/{quick-add,rrule}.ts (quick-add.mjs, rrule.mjs),
//                           built outside the repo, to compare the page against the library as it is right now
//   VERIFY_REPORT=<file>    write to another report file (parts run as separate processes, merged afterwards)
//   SWEEP_ONLY, ZONES_ONLY  re-run single loads that timed out on the shared dev server
//
// Read-only for source: writes nothing outside round-3/tools/verify-*.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, process.env.VERIFY_OUT ?? "screenshots/audit/round-4/tools");
const REPORT = path.join(OUT, process.env.VERIFY_REPORT ?? "verify-report.json");
const PARTS = (process.env.PART ?? "sweep,reduced,builder,builderNarrow,explainer,quickadd,spring,tz,tzZones,tzReadoutLong,tzTouch,site,hydrate,perf,perfThrottle,extras,stress").split(",");
const FIXED_NOW = "2026-10-12T10:30:00+01:00";
const TZ = "Europe/London";
/* esbuild bundles of packages/kloq/src/lib/{quick-add,rrule}.ts, built outside the repo */
const LIB = process.env.KLOQ_LIB_BUNDLES;

const PAGES = {
  index: "/tools",
  quickadd: "/tools/quick-add",
  builder: "/tools/rrule-builder",
  explainer: "/tools/rrule",
  spring: "/tools/spring-easing",
  tz: "/tools/timezones",
};

const report = {};
const save = () => {
  const disk = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, "utf8")) : {};
  fs.writeFileSync(REPORT, JSON.stringify({ ...disk, ...report }, null, 1));
};

const PORTAL_CSS = `nextjs-portal { display: none !important; } html.audit-crop header.sticky { position: static !important; }`;
const STILL_CSS = `
  .landing-rise { animation: none !important; }
  .landing-reveal { animation: none !important; opacity: 1 !important; translate: none !important; }
  html { scroll-behavior: auto !important; }
`;

async function ctxFor(browser, { scheme = "light", w = 1440, h = 900, tz = TZ, touch = false, fixed = FIXED_NOW, reduced = false, dpr = 1 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: dpr,
    hasTouch: touch,
    isMobile: touch,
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

async function open(ctx, url, { still = true, init = null } = {}) {
  const page = await ctx.newPage();
  page._log = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") page._log.push(`${m.type()}: ${m.text().slice(0, 400)}`);
  });
  page.on("pageerror", (e) => page._log.push(`pageerror: ${String(e.message).slice(0, 400)}`));
  if (init) await page.addInitScript(init);
  if (ctx._fixed) await page.clock.setFixedTime(new Date(ctx._fixed));
  await page.goto(`${BASE}${url}`, { waitUntil: "load", timeout: 120_000 });
  await page.addStyleTag({ content: PORTAL_CSS + (still ? STILL_CSS : "") });
  await page.waitForFunction(
    () => {
      const el = document.querySelector("main h1");
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber"));
    },
    null,
    { timeout: 120_000 },
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return page;
}

const shot = async (page, name, { el = null, full = false } = {}) => {
  const file = path.join(OUT, `verify-${name}.png`);
  await page.evaluate((crop) => document.documentElement.classList.toggle("audit-crop", crop), !!el || full);
  await page.waitForTimeout(200);
  if (el) await el.screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: full });
  return path.basename(file);
};

const tool = (page) => page.locator("main [data-tool-card]").first();
const errorsOf = (page) => page._log.filter((l) => !/Download the React DevTools|\[Fast Refresh\]|\[HMR\]/.test(l));

/* ---------- in-page measurement (same technique as round 2) ---------- */

function measure() {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const out = { vw, scrollWidth: de.scrollWidth, pageOverflow: de.scrollWidth > vw + 1, wide: [], clipped: [], outOfPane: [] };
  for (const el of document.querySelectorAll("main *")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      const cs = getComputedStyle(el);
      if (cs.position === "absolute" && cs.clip !== "auto") continue;
      if (el.closest(".sr-only")) continue;
      out.wide.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).slice(0, 50)} l=${Math.round(r.left)} r=${Math.round(r.right)}`);
      if (out.wide.length > 6) break;
    }
  }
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
  // anything inside a tool pane that pokes out of the pane's content box (the card does not clip, so it shows)
  for (const pane of document.querySelectorAll("main [data-tool-card] section")) {
    const cs = getComputedStyle(pane);
    const pr = pane.getBoundingClientRect();
    const right = pr.right - parseFloat(cs.paddingRight);
    const left = pr.left + parseFloat(cs.paddingLeft);
    for (const el of pane.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
      const ecs = getComputedStyle(el);
      if (ecs.position === "absolute") continue;
      if (r.right > right + 1 || r.left < left - 1) {
        out.outOfPane.push(`${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 28)}" r=${Math.round(r.right * 10) / 10} paneRight=${Math.round(right * 10) / 10}`);
        break;
      }
    }
  }
  return out;
}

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
  const els = [...root.querySelectorAll("button, input, select, textarea, a[href], [role=radio], [role=combobox], [role=slider]")];
  return els
    .filter((el) => el.getAttribute("aria-hidden") !== "true" && !el.closest("[aria-hidden=true]") && el.type !== "hidden")
    .map((el) => {
      const box = el.closest("[data-slot=slider-thumb]") ?? el;
      const r = box.getBoundingClientRect();
      const after = getComputedStyle(box, "::after");
      const hasAfter = after.content !== "none" && after.position === "absolute";
      const name =
        el.getAttribute("aria-label") ||
        (el.getAttribute("aria-labelledby") && el.getAttribute("aria-labelledby").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ")) ||
        (el.labels && el.labels[0]?.textContent) ||
        el.textContent.trim() ||
        "";
      const ah = hasAfter ? parseFloat(after.height) : 0;
      const aw = hasAfter ? parseFloat(after.width) : 0;
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role"),
        slot: el.getAttribute("data-slot") ?? el.closest("[data-slot]")?.getAttribute("data-slot") ?? null,
        name: name.slice(0, 40),
        w: Math.round(r.width),
        h: Math.round(r.height),
        hitW: Math.round(Math.max(r.width, aw)),
        hitH: Math.round(Math.max(r.height, ah)),
        font: getComputedStyle(el).fontSize,
      };
    })
    .filter((c) => c.w > 0 && c.h > 0);
}

/** every Reveal, put just fully inside the viewport (or top-aligned when taller than it): must be at rest */
async function revealCheck(page) {
  return page.evaluate(async () => {
    const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const out = [];
    for (const el of document.querySelectorAll(".landing-reveal")) {
      const r0 = el.getBoundingClientRect();
      const fits = r0.height <= innerHeight - 8;
      const y = fits ? r0.bottom + scrollY - innerHeight + 4 : r0.top + scrollY - 70;
      window.scrollTo(0, Math.max(0, y));
      await frames();
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      out.push({
        fits,
        inView: r.top >= -1 && r.bottom <= innerHeight + 1,
        opacity: cs.opacity,
        translate: cs.translate,
        anim: cs.animationName,
        text: el.textContent.trim().slice(0, 28),
      });
    }
    window.scrollTo(0, 0);
    await frames();
    return out;
  });
}

/* ---------- parts ---------- */

async function sweepCore(browser, key, { reduced }) {
  const res = (report[key] = {});
  const widths = reduced ? [375, 1440] : [320, 375, 768, 1024, 1440];
  for (const scheme of reduced ? ["light"] : ["light", "dark"]) {
    for (const w of widths) {
      const ctx = await ctxFor(browser, { scheme, w, h: w < 500 ? 812 : 900, touch: w < 500, reduced });
      for (const [id, url] of Object.entries(PAGES)) {
        const k = `${id}--${scheme}-${w}`;
        // SWEEP_ONLY=quickadd--light-1440,… re-runs single cells (a load that timed out on the shared server)
        if (process.env.SWEEP_ONLY && !process.env.SWEEP_ONLY.split(",").some((f) => k.includes(f))) continue;
        try {
          const page = await open(ctx, url, { still: false });
          await page.waitForTimeout(700);
          const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
          const m = await page.evaluate(measure);
          const reveals = await revealCheck(page);
          const badReveal = reveals.filter((r) => Number(r.opacity) < 0.999 || !(r.translate === "none" || /^0px( 0px)?$/.test(r.translate)));
          const hasTool = await page.locator("main [data-tool-card]").count();
          let low = [];
          // before the full-page shot: taking one drops the coarse-pointer emulation
          const small = hasTool ? (await page.evaluate(controls, "main [data-tool-card]")).filter((c) => c.hitH < 24 || c.hitW < 24 || (coarse && c.hitH < 44)) : [];
          const shotName = reduced || process.env.NO_SHOTS ? null : await shot(page, `00-sweep-${id}--${scheme}-${w}`, { full: true });
          if (hasTool) {
            const h = await tool(page).evaluate((el) => el.getBoundingClientRect().height);
            await page.setViewportSize({ width: w, height: Math.max(900, Math.ceil(h) + 400) });
            await tool(page).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80));
            await page.waitForTimeout(200);
            low = await page.evaluate(contrastPass, "main [data-tool-card]");
          } else {
            const h = await page.evaluate(() => document.documentElement.scrollHeight);
            await page.setViewportSize({ width: w, height: h });
            await page.waitForTimeout(300);
            low = await page.evaluate(contrastPass, "main");
          }
          const type = await page.evaluate(() => {
            const px = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : null);
            return { h1: px(document.querySelector("main h1")), h2: [...document.querySelectorAll("main h2.font-heading")].map(px) };
          });
          res[k] = { coarse, scrollWidth: m.scrollWidth, vw: m.vw, pageOverflow: m.pageOverflow, wide: m.wide, clipped: m.clipped, outOfPane: m.outOfPane, reveals: reveals.length, badReveal, low, small, type, log: errorsOf(page), shot: shotName };
          await page.close();
        } catch (e) {
          res[k] = { error: String(e.message).split("\n")[0] };
        }
      }
      await ctx.close();
      console.log(key, "done", scheme, w);
      save();
    }
  }
}
const sweep = (browser) => sweepCore(browser, "sweep", { reduced: false });
const reduced = (browser) => sweepCore(browser, "reduced", { reduced: true });

const validRule = (s) => {
  const parts = Object.fromEntries(s.split(";").map((p) => p.split("=")));
  const int = (v, lo, hi) => /^\d+$/.test(v) && +v >= lo && +v <= hi;
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(parts.FREQ ?? "")) return false;
  if ("INTERVAL" in parts && !int(parts.INTERVAL, 1, 99)) return false;
  if ("COUNT" in parts && !int(parts.COUNT, 1, 999)) return false;
  if ("BYMONTHDAY" in parts && !int(parts.BYMONTHDAY, 1, 31)) return false;
  if ("BYMONTH" in parts && !int(parts.BYMONTH, 1, 12)) return false;
  if ("UNTIL" in parts && !/^\d{8}(T\d{6}Z?)?$/.test(parts.UNTIL)) return false;
  if ("BYDAY" in parts && !/^((-?[1-5])?(MO|TU|WE|TH|FR|SA|SU))(,(-?[1-5])?(MO|TU|WE|TH|FR|SA|SU))*$/.test(parts.BYDAY)) return false;
  return Object.keys(parts).every((k) => ["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "WKST"].includes(k));
};

async function builder(browser) {
  const res = (report.builder = {});
  const lib = LIB ? await import(pathToFileURL(path.join(LIB, "rrule.mjs")).href) : null;
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.builder);
  const t = tool(page);
  const radio = (name) => t.getByRole("radio", { name, exact: true });
  const rule = async () => (await t.locator("[data-code-pane] pre").first().innerText()).trim();
  const english = async () => (await t.locator("p[role=status]").first().innerText()).trim();
  const field = (i = 0) => t.locator("[data-slot=number-field-input]").nth(i);
  await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });

  // every rule and sentence the page ever paints, including between keystrokes
  await page.evaluate(() => {
    window.__seen = [];
    const card = document.querySelector("main [data-tool-card]");
    const rec = () => {
      const pre = card.querySelector("[data-code-pane] pre");
      const p = card.querySelector("p[role=status]");
      const last = window.__seen[window.__seen.length - 1];
      const now = { rule: pre?.textContent ?? "", english: p?.textContent ?? "" };
      if (!last || last.rule !== now.rule || last.english !== now.english) window.__seen.push(now);
    };
    new MutationObserver(rec).observe(card, { subtree: true, childList: true, characterData: true });
    rec();
  });

  res.default = { rule: await rule(), english: await english(), fieldName: await field().evaluate((el) => ({ role: el.getAttribute("role"), labelledby: el.getAttribute("aria-labelledby"), label: el.labels?.[0]?.textContent ?? null, inputmode: el.inputMode, type: el.type, roledescription: el.getAttribute("aria-roledescription") })) };
  res.aria = await t.ariaSnapshot().catch((e) => String(e.message).slice(0, 200));

  const typeCases = ["2.5", "2,5", "-5", "0", "00", "007", "e", "1e2", "500", "99", "100", "123456789012345678901234567890", " ", "abc", "٣", "３", "2.4999", "0.4", "+3", "1.", ".5", "12abc", "1 000"];
  const typed = {};
  for (const text of typeCases) {
    await field().click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Backspace");
    const cleared = { field: await field().inputValue(), rule: await rule() };
    const steps = [];
    for (const ch of text) {
      await page.keyboard.type(ch);
      await page.waitForTimeout(40);
      steps.push(`${JSON.stringify(await field().inputValue())}→${await rule()}`);
    }
    const before = { field: await field().inputValue(), rule: await rule(), english: await english() };
    await page.keyboard.press("Enter");
    await page.waitForTimeout(60);
    const afterEnter = { field: await field().inputValue(), rule: await rule() };
    await page.keyboard.press("Tab");
    await page.waitForTimeout(120);
    const after = { field: await field().inputValue(), rule: await rule(), english: await english() };
    typed[text] = { cleared, steps, before, afterEnter, after, shownMatchesRule: after.rule.includes(`INTERVAL=${after.field}`) || (after.field === "1" && !after.rule.includes("INTERVAL")) };
  }
  res.typed = typed;
  // the transient the fixer admits to: shoot it
  await field().click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("2.5");
  await page.waitForTimeout(100);
  res.transient = { field: await field().inputValue(), rule: await rule(), english: await english(), shot: await shot(page, "10-builder-interval-2.5-typing--light-1440", { el: t }) };
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("500");
  await page.waitForTimeout(100);
  res.transient500 = { field: await field().inputValue(), rule: await rule(), english: await english(), shot: await shot(page, "11-builder-interval-500-typing--light-1440", { el: t }) };
  await page.keyboard.press("Tab");

  // emptied: while focused, then blurred
  await field().click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(80);
  res.emptied = { focused: { field: await field().inputValue(), rule: await rule(), english: await english() } };
  await page.keyboard.press("Tab");
  await page.waitForTimeout(120);
  res.emptied.blurred = { field: await field().inputValue(), rule: await rule() };

  // paste
  const pasted = {};
  for (const text of ["7.9", "-12", "1e3", "3 weeks", "42"]) {
    await page.evaluate((v) => navigator.clipboard.writeText(v), text);
    await field().click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("ControlOrMeta+V");
    await page.waitForTimeout(100);
    const before = { field: await field().inputValue(), rule: await rule() };
    await page.keyboard.press("Tab");
    await page.waitForTimeout(120);
    pasted[text] = { before, after: { field: await field().inputValue(), rule: await rule() } };
  }
  res.pasted = pasted;

  // keys
  const keys = {};
  await field().click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("5");
  for (const key of ["ArrowUp", "ArrowUp", "ArrowDown", "Shift+ArrowUp", "Alt+ArrowUp", "Alt+ArrowUp", "Alt+ArrowUp", "Alt+ArrowUp", "Alt+ArrowUp", "Alt+ArrowUp", "PageUp", "PageDown", "End", "ArrowUp", "Home", "ArrowDown", "ArrowDown"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(60);
    keys[`${Object.keys(keys).length} ${key}`] = `${await field().inputValue()} → ${await rule()}`;
  }
  await page.keyboard.press("Tab");
  res.keys = keys;

  // steppers, press and hold, wheel
  const inc = t.locator("[data-slot=number-field-increment]").first();
  const dec = t.locator("[data-slot=number-field-decrement]").first();
  const steppers = {};
  steppers.start = await field().inputValue();
  steppers.decDisabledAtMin = await dec.isDisabled();
  await inc.click();
  await inc.click();
  await inc.click();
  steppers.afterThree = `${await field().inputValue()} → ${await rule()}`;
  const box = await inc.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(9000);
  await page.mouse.up();
  await page.waitForTimeout(150);
  steppers.afterHold = `${await field().inputValue()} → ${await rule()}`;
  steppers.incDisabledAtMax = await inc.isDisabled();
  await field().click();
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(150);
  steppers.afterWheel = await field().inputValue();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("1");
  await page.keyboard.press("Tab");
  await page.evaluate(() => window.scrollTo(0, 0));
  res.steppers = steppers;

  // day-of-month and yearly
  await radio("Month").click();
  await page.waitForTimeout(150);
  const day = {};
  for (const text of ["31", "32", "0", "2.5", "-1", ""]) {
    await field(1).click();
    await page.keyboard.press("ControlOrMeta+A");
    if (text) await page.keyboard.type(text);
    else await page.keyboard.press("Backspace");
    await page.waitForTimeout(80);
    const before = { field: await field(1).inputValue(), rule: await rule() };
    await page.keyboard.press("Tab");
    await page.waitForTimeout(120);
    day[text || "(empty)"] = { before, after: { field: await field(1).inputValue(), rule: await rule(), english: await english() } };
  }
  res.day = day;
  await radio("Weekday").click();
  await page.waitForTimeout(150);
  res.nth = { rule: await rule(), english: await english(), selects: await t.locator("[data-slot=select-trigger]").allInnerTexts() };
  await t.locator("[data-slot=select-trigger]").first().click();
  await page.waitForTimeout(300);
  res.nth.ordinalOptions = await page.getByRole("option").allInnerTexts();
  await page.keyboard.press("Escape");

  await radio("Year").click();
  await page.waitForTimeout(150);
  const yearly = {};
  const pickMonth = async (name) => {
    await t.locator("[data-slot=select-trigger]").first().click();
    await page.waitForTimeout(250);
    await page.getByRole("option", { name, exact: true }).click();
    await page.waitForTimeout(200);
  };
  for (const [month, d] of [["February", "30"], ["February", "29"], ["April", "31"], ["December", "25"]]) {
    await pickMonth(month);
    await field(1).click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(d);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(200);
    yearly[`${d} ${month}`] = { rule: await rule(), english: await english(), label: await t.locator("h2").nth(0).innerText().catch(() => null), labels: await t.locator("h2").allInnerTexts(), dates: await t.locator("ol li").allInnerTexts(), empty: await t.locator("section p.text-sm.text-muted-foreground").allInnerTexts() };
  }
  res.yearly = yearly;
  res.yearlyShot = await shot(page, "12-builder-yearly-29-feb--light-1440", { el: t });

  // ends
  await radio("Week").click();
  await radio("After N").click();
  await page.waitForTimeout(150);
  const count = {};
  for (const text of ["1000", "0", "2.5", "1", ""]) {
    await field(1).click();
    await page.keyboard.press("ControlOrMeta+A");
    if (text) await page.keyboard.type(text);
    else await page.keyboard.press("Backspace");
    await page.waitForTimeout(80);
    const before = { field: await field(1).inputValue(), rule: await rule(), english: await english() };
    await page.keyboard.press("Tab");
    await page.waitForTimeout(150);
    count[text || "(empty)"] = { before, after: { field: await field(1).inputValue(), rule: await rule(), english: await english(), labels: await t.locator("h2").allInnerTexts() } };
  }
  res.count = count;

  await radio("On date").click();
  await page.waitForTimeout(150);
  const date = t.locator("input[type=date]");
  res.until = { value: await date.inputValue(), rule: await rule(), family: await date.evaluate((el) => getComputedStyle(el).fontFamily.split(",")[0]), numberFamily: await field().evaluate((el) => getComputedStyle(el).fontFamily.split(",")[0]), font: await date.evaluate((el) => getComputedStyle(el).fontSize) };
  await date.fill("2020-01-01");
  await page.waitForTimeout(150);
  res.until.past = { rule: await rule(), english: await english(), empty: await t.locator("section p.text-sm.text-muted-foreground").allInnerTexts() };
  await date.fill("");
  await page.waitForTimeout(150);
  res.until.cleared = { value: await date.inputValue(), rule: await rule(), english: await english() };
  res.untilShot = await shot(page, "13-builder-until-cleared--light-1440", { el: t });
  await date.fill("2027-03-01");

  // every rule ever painted
  const seen = await page.evaluate(() => window.__seen);
  res.seenCount = seen.length;
  res.invalidSeen = seen.filter((s) => !validRule(s.rule) || (lib && lib.parseRRule(s.rule) === null));
  res.oddSentences = seen.filter((s) => /\d\.\d|NaN|undefined|null|Infinity|, once$| 0 /.test(s.english)).slice(0, 10);

  // copy
  await radio("Never").click();
  await page.waitForTimeout(100);
  await t.getByRole("button", { name: /Copy rule/ }).click();
  await page.waitForTimeout(200);
  res.copy = { clipboard: await page.evaluate(() => navigator.clipboard.readText()), shown: await rule(), paneTitle: await t.locator("[data-code-pane] figcaption").first().innerText(), mentionsPrefix: await page.evaluate(() => /RRULE:/.test(document.querySelector("main").innerText)) };
  res.copy.same = res.copy.clipboard === res.copy.shown;

  // status regions
  res.status = await t.evaluate((root) => [...root.querySelectorAll("[role=status],[aria-live]")].map((el) => ({ tag: el.tagName, role: el.getAttribute("role"), live: el.getAttribute("aria-live"), text: el.textContent.slice(0, 60) })));

  // presets
  const presets = {};
  const names = await t.locator("section").last().locator("button").allInnerTexts();
  for (const name of names) {
    await t.getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(200);
    presets[name] = `${await rule()} | ${await english()}`;
  }
  res.presets = presets;
  res.casing = {
    radios: await t.getByRole("radio").allInnerTexts(),
    labels: await t.locator("label, [data-slot=label], [data-slot=field-label]").allInnerTexts(),
    paneTitles: await t.locator("h2, figcaption").allInnerTexts(),
  };
  res.log = errorsOf(page);
  await page.close();
  await ctx.close();
}

async function builderNarrow(browser) {
  const res = (report.builderNarrow = {});
  for (const scheme of ["light", "dark"]) {
    for (const w of [320, 375]) {
      const ctx = await ctxFor(browser, { scheme, w, h: 812, touch: true, dpr: 2 });
      const page = await open(ctx, PAGES.builder);
      const t = tool(page);
      const radio = (name) => t.getByRole("radio", { name, exact: true });
      await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
      const k = `${scheme}-${w}`;
      const probe = () =>
        t.evaluate((root) => {
          const trunc = [...root.querySelectorAll(".truncate")].filter((el) => el.scrollWidth > el.clientWidth + 0.5).map((el) => `${el.textContent.trim().slice(0, 24)} (${el.scrollWidth}>${el.clientWidth})`);
          const days = [...root.querySelectorAll("[data-slot=toggle-group] button")].map((b) => ({ text: b.innerText.trim(), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), name: b.getAttribute("aria-label") }));
          const groups = [...root.querySelectorAll("[data-slot=segmented-control]")].map((g) => ({
            display: getComputedStyle(g).display,
            cols: getComputedStyle(g).gridTemplateColumns,
            h: Math.round(g.getBoundingClientRect().height),
            items: [...g.querySelectorAll("[role=radio]")].map((r) => {
              const b = r.getBoundingClientRect();
              const a = getComputedStyle(r, "::after");
              return { text: r.innerText.trim(), x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), afterH: a.content !== "none" ? a.height : null };
            }),
          }));
          return { trunc, days, groups };
        });
      res[`${k}-weekly`] = await probe();
      // the two-row frequency control: what does a tap near the shared edge of the rows select?
      const first = (await t.locator("[data-slot=segmented-control]").first().locator("[role=radio]").all());
      const boxes = [];
      for (const r of first) boxes.push(await r.boundingBox());
      const twoRows = boxes[2].y > boxes[0].y + 4;
      const hit = {};
      if (twoRows) {
        for (const dy of [-1, -3, -5, -7, -9]) {
          const x = boxes[0].x + boxes[0].width / 2;
          const y = boxes[0].y + boxes[0].height + dy;
          hit[`Day bottom${dy}`] = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("[role=radio]")?.innerText.trim() ?? null, [x, y]);
        }
        for (const dy of [1, 3, 5, 7]) {
          const x = boxes[2].x + boxes[2].width / 2;
          const y = boxes[2].y - 2 + dy - 1;
          hit[`Month top+${dy - 3}`] = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("[role=radio]")?.innerText.trim() ?? null, [x, y]);
        }
        // a real tap 4px above the bottom edge of "Day"
        await radio("Week").tap();
        await page.touchscreen.tap(boxes[0].x + boxes[0].width / 2, boxes[0].y + boxes[0].height - 4);
        await page.waitForTimeout(200);
        hit.tapDayBottomMinus4Selected = await t.locator("[data-slot=segmented-control]").first().locator("[role=radio][aria-checked=true]").innerText();
        await radio("Week").tap();
        // keyboard order in the 2×2
        await radio("Week").focus();
        const order = [];
        for (const key of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowDown", "ArrowUp", "ArrowLeft"]) {
          await page.keyboard.press(key);
          await page.waitForTimeout(60);
          order.push(`${key}:${await page.evaluate(() => document.activeElement?.innerText?.trim())}`);
        }
        hit.keyboard = order;
        await radio("Week").tap();
      }
      res[`${k}-hit`] = { twoRows, boxes: boxes.map((b) => `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`), ...hit };
      res[`${k}-shotWeekly`] = await shot(page, `20-builder-controls-weekly--${k}`, { el: t.locator("section").first() });
      await radio("Month").tap();
      await page.waitForTimeout(150);
      res[`${k}-monthly`] = await probe();
      await radio("Weekday").tap();
      await page.waitForTimeout(150);
      res[`${k}-nth`] = await probe();
      res[`${k}-shotNth`] = await shot(page, `21-builder-controls-monthly-nth--${k}`, { el: t.locator("section").first() });
      await radio("Year").tap();
      await radio("On date").tap();
      await page.waitForTimeout(150);
      res[`${k}-yearly`] = await probe();
      res[`${k}-shotYearly`] = await shot(page, `22-builder-controls-yearly-until--${k}`, { el: t.locator("section").first() });
      res[`${k}-measure`] = await page.evaluate(measure);
      res[`${k}-presets`] = await t.evaluate((root) => {
        const pane = [...root.querySelectorAll("section")].pop();
        const cs = getComputedStyle(pane);
        const right = pane.getBoundingClientRect().right - parseFloat(cs.paddingRight);
        return [...pane.querySelectorAll("button")].map((b) => ({ text: b.innerText, right: Math.round(b.getBoundingClientRect().right * 10) / 10, paneRight: Math.round(right * 10) / 10, over: Math.round((b.getBoundingClientRect().right - right) * 10) / 10 }));
      });
      res[`${k}-shotPresets`] = await shot(page, `23-builder-presets--${k}`, { el: t.locator("section").last() });
      res[`${k}-log`] = errorsOf(page);
      await page.close();
      await ctx.close();
    }
  }
  // preset labels follow today's date: the longest ones (a fourth Wednesday in September)
  {
    const c = await ctxFor(browser, { w: 320, h: 812, touch: true, dpr: 2, fixed: "2026-09-23T10:30:00+01:00" });
    const p = await open(c, PAGES.builder);
    await p.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
    const m = await p.evaluate(measure);
    res.longPresets320 = {
      over: m.scrollWidth - m.vw,
      wide: m.wide,
      presets: await tool(p).evaluate((root) => {
        const pane = [...root.querySelectorAll("section")].pop();
        const right = pane.getBoundingClientRect().right - parseFloat(getComputedStyle(pane).paddingRight);
        const card = root.getBoundingClientRect().right;
        return [...pane.querySelectorAll("button")].map((b) => `${b.innerText}: past pane content by ${Math.round((b.getBoundingClientRect().right - right) * 10) / 10}, past card by ${Math.round((b.getBoundingClientRect().right - card) * 10) / 10}`);
      }),
      shot: await shot(p, "24-builder-presets-longest-labels--light-320", { el: tool(p).locator("section").last() }),
    };
    await p.close();
    await c.close();
  }
  // truncation across every width between the phone sizes and the split
  const ctx = await ctxFor(browser, { w: 320, h: 900 });
  const page = await open(ctx, PAGES.builder);
  const t = tool(page);
  await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
  const widths = {};
  for (let w = 300; w <= 1100; w += w < 480 ? 6 : 40) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(90);
    const r = await t.evaluate((root) => ({
      trunc: [...root.querySelectorAll(".truncate")].filter((el) => el.scrollWidth > el.clientWidth + 0.5).map((el) => el.textContent.trim()),
      day0: root.querySelector("[data-slot=toggle-group] button")?.innerText.trim(),
      freqRows: new Set([...root.querySelector("[data-slot=segmented-control]").querySelectorAll("[role=radio]")].map((r) => Math.round(r.getBoundingClientRect().top))).size,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    widths[w] = `${r.day0} rows=${r.freqRows} trunc=[${r.trunc.join(",")}] over=${r.over}`;
  }
  res.widths = widths;
  await page.close();
  await ctx.close();
}

async function explainer(browser) {
  const res = (report.explainer = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.explainer);
  const t = tool(page);
  const input = t.locator("input").first();
  await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
  const state = () =>
    t.evaluate((root) => {
      const i = root.querySelector("input");
      const d = i.getAttribute("aria-describedby");
      const cs = getComputedStyle(i.closest("[data-slot=input-control]") ?? i);
      return {
        invalid: i.getAttribute("aria-invalid"),
        describedby: d,
        describedText: d ? d.split(" ").map((id) => document.getElementById(id)?.textContent ?? "(missing)").join(" | ") : null,
        border: cs.borderColor,
        status: [...root.querySelectorAll("[role=status]")].map((s) => s.textContent.trim().slice(0, 140)),
        panes: [...root.querySelectorAll("h2, figcaption")].map((h) => h.textContent),
        name: i.labels?.[0]?.textContent ?? i.getAttribute("aria-label"),
      };
    });
  res.default = await state();
  const cases = {
    noFreq: "BYDAY=MO",
    garbage: "hello world",
    badInterval: "FREQ=DAILY;INTERVAL=0",
    badDay: "FREQ=WEEKLY;BYDAY=ZZ",
    badFreq: "FREQ=HOURLY",
    lower: "freq=daily",
    prefixed: "RRULE:FREQ=DAILY;COUNT=1",
    spaces: "   ",
    empty: "",
    freqNotFirst: "INTERVAL=2;FREQ=WEEKLY",
    trailing: "FREQ=DAILY;",
    untilPast: "FREQ=DAILY;UNTIL=20200101T000000Z",
  };
  for (const [k, v] of Object.entries(cases)) {
    await input.fill(v);
    await page.waitForTimeout(150);
    res[k] = { typed: v, ...(await state()) };
    if (k === "noFreq" || k === "badInterval") res[`${k}Shot`] = await shot(page, `30-explainer-${k}--light-1440`, { el: t });
  }
  // how often does the status region change while a rule is typed out by hand?
  await input.fill("");
  await t.evaluate((root) => {
    window.__status = [];
    const el = root.querySelector("[role=status]");
    new MutationObserver(() => {
      const text = el.textContent.trim();
      if (window.__status[window.__status.length - 1] !== text) window.__status.push(text);
    }).observe(el, { subtree: true, childList: true, characterData: true });
  });
  await input.click();
  await page.keyboard.type("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE", { delay: 25 });
  await page.waitForTimeout(200);
  res.typingAnnouncements = await page.evaluate(() => window.__status);
  res.focusInvalidShot = null;
  await input.fill("FREQ=WEEKLY;BYDAY=ZZ");
  await input.focus();
  await page.waitForTimeout(150);
  res.focusInvalidShot = await shot(page, "31-explainer-invalid-focused--light-1440", { el: t.locator("section").first() });
  // JSON pane is a tab stop only when it scrolls
  await input.fill("FREQ=MONTHLY;BYDAY=-1FR");
  await page.waitForTimeout(200);
  res.pre = await t.evaluate((root) => [...root.querySelectorAll("pre")].map((p) => ({ tabindex: p.getAttribute("tabindex"), role: p.getAttribute("role"), label: p.getAttribute("aria-label"), overflow: p.scrollWidth - p.clientWidth })));
  res.copy = null;
  await t.getByRole("button", { name: /Copy parsed rule/ }).click();
  await page.waitForTimeout(150);
  res.copy = { same: (await page.evaluate(() => navigator.clipboard.readText())) === (await t.locator("pre").first().innerText()) };
  res.log = errorsOf(page);
  await page.close();

  // from the fragment, and the dark invalid state on a phone
  const p2 = await open(ctx, `${PAGES.explainer}#FREQ=WEEKLY;INTERVAL=2;BYDAY=TH`, { still: false });
  await p2.waitForTimeout(600);
  res.fromHash = { value: await tool(p2).locator("input").first().inputValue(), log: errorsOf(p2) };
  await p2.close();
  await ctx.close();
  for (const [scheme, w] of [["dark", 375], ["light", 320], ["dark", 1440]]) {
    const c = await ctxFor(browser, { scheme, w, h: 812, touch: w < 500 });
    const p = await open(c, PAGES.explainer);
    await tool(p).locator("input").first().fill("FREQ=WEEKLY;BYDAY=ZZ");
    await p.waitForTimeout(200);
    res[`invalid-${scheme}-${w}`] = { shot: await shot(p, `32-explainer-invalid--${scheme}-${w}`, { el: tool(p) }), low: await p.evaluate(contrastPass, "main [data-tool-card]"), m: await p.evaluate(measure) };
    await tool(p).locator("input").first().fill("FREQ=MONTHLY;INTERVAL=2;BYDAY=1MO,2TU,3WE,4TH,-1FR;BYMONTH=1,2,3,4,5,6,7,8,9,10,11,12;UNTIL=20301231T235959Z");
    await p.waitForTimeout(200);
    const m = await p.evaluate(measure);
    res[`long-${scheme}-${w}`] = { over: m.scrollWidth - m.vw, wide: m.wide, pre: await tool(p).evaluate((root) => [...root.querySelectorAll("pre")].map((x) => ({ tabindex: x.getAttribute("tabindex"), overflow: x.scrollWidth - x.clientWidth }))) };
    await p.close();
    await c.close();
  }
}

async function quickadd(browser) {
  const res = (report.quickadd = {});
  const lib = LIB ? await import(pathToFileURL(path.join(LIB, "quick-add.mjs")).href) : null;
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.quickadd);
  const t = tool(page);
  const input = t.locator("input").first();
  const read = () =>
    t.evaluate((root) => {
      const p = root.querySelectorAll("section")[1].querySelector("p");
      const segs = [...p.children].map((s) => {
        const sr = s.querySelector(".sr-only");
        const cs = getComputedStyle(s);
        return { text: [...s.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(""), kind: sr ? sr.textContent.trim().replace(/[()]/g, "") : null, deco: sr ? `${cs.textDecorationStyle} ${cs.textDecorationColor}` : null, struck: cs.textDecorationLine.includes("line-through") };
      });
      const legend = [...(root.querySelectorAll("section")[1].querySelector("p[aria-hidden]")?.children ?? [])].map((l) => ({ label: l.textContent.trim(), swatch: getComputedStyle(l.firstElementChild).backgroundColor }));
      const facts = Object.fromEntries([...root.querySelectorAll("dl > div")].map((d) => [d.querySelector("dt").textContent, d.querySelector("dd").textContent.trim()]));
      return { segs, legend, facts };
    });
  res.examples = await t.locator("[role=group][aria-label=Examples] button").allInnerTexts();
  res.placeholder = await input.getAttribute("placeholder");
  const phrases = [
    ...res.examples,
    res.placeholder,
    "sync tomorrow 3-4pm for 90 minutes",
    "sync tomorrow 3-4pm for 1 hour",
    "review 2pm-3:30pm for 2h friday",
    "dinner at 7",
    "lunch at 1",
    "gym 6",
    "call in 10 minutes",
    "meeting in Paris friday",
    "review in room 4 at 2pm",
    "offsite in the Blue Room next monday 9am",
    "demo in conference room B tomorrow 15:00 for 45 min",
    "coffee @ Blue Bottle saturday 10am",
    "plan Q4 with ana@x.io and bo@y.dev on 3 Nov 14:00-15:30",
    "birthday 25 dec",
    "standup every day at 9",
    "nothing to see here",
  ];
  const rows = {};
  const now = new Date(FIXED_NOW);
  for (const p of phrases) {
    await input.fill(p);
    await page.waitForTimeout(120);
    const r = await read();
    const row = { segs: r.segs.filter((s) => s.kind).map((s) => `${s.kind}${s.struck ? "(struck)" : ""}:${s.text}`), plain: r.segs.filter((s) => !s.kind).map((s) => s.text).join("").replace(/\s+/g, " ").trim(), legend: r.legend.map((l) => l.label), facts: r.facts };
    // the page against itself: every word left unhighlighted should be the title
    row.plainEqualsTitle = row.plain === (r.facts.title === "—" ? "" : r.facts.title);
    if (lib) {
      const q = lib.parseQuickAdd(p, now);
      row.lib = { title: q.title, tokens: q.tokens.map((x) => `${x.kind}:${x.text}`), ignored: (q.ignored ?? []).map((x) => `${x.kind}:${x.text}`), dur: q.durationMin, loc: q.location, conf: q.confidence, start: q.start ? q.start.toString().slice(0, 21) : null, allDay: q.allDay };
      row.ignoredShownAsPlain = (q.ignored ?? []).filter((x) => row.plain.includes(x.text.trim())).map((x) => x.text);
    }
    rows[p] = row;
  }
  res.rows = rows;
  await input.fill("sync tomorrow 3-4pm for 90 minutes");
  await page.waitForTimeout(150);
  res.ignoredShot = await shot(page, "40-quickadd-ignored-duration--light-1440", { el: t });
  await input.fill(res.examples[1]);
  await page.waitForTimeout(150);
  res.example2Shot = await shot(page, "41-quickadd-example-every-weekday--light-1440", { el: t });
  await input.fill("lunch with sam@acme.com tomorrow 1pm for 90 minutes in room 4");
  await page.waitForTimeout(150);
  res.kinds = await read();
  res.kindsShot = await shot(page, "42-quickadd-all-kinds--light-1440", { el: t });
  res.status = await t.evaluate((root) => [...root.querySelectorAll("[role=status],[aria-live]")].map((el) => el.textContent.trim()));
  res.log = errorsOf(page);
  await page.close();
  await ctx.close();

  // TOOL-38: long tokens
  for (const [scheme, w] of [["light", 375], ["dark", 320], ["light", 768]]) {
    const c = await ctxFor(browser, { scheme, w, h: 812, touch: w < 500 });
    const p = await open(c, PAGES.quickadd);
    const tt = tool(p);
    const long = {};
    for (const [k, v] of Object.entries({
      url: "read https://example.com/a/very/long/path/that/never/ends/index.html tomorrow 9am",
      email: "sync with a.very.long.address.that.keeps.going.and.going@subdomain.example.co.uk friday 2pm",
      word: `${"x".repeat(180)} tomorrow`,
      location: `party in the ${"Blue".repeat(30)} Room saturday 8pm`,
    })) {
      await tt.locator("input").first().fill(v);
      await p.waitForTimeout(150);
      const m = await p.evaluate(measure);
      long[k] = { scrollWidth: m.scrollWidth, vw: m.vw, wide: m.wide.slice(0, 2), outOfPane: m.outOfPane };
      if (k === "email") long.shot = await shot(p, `43-quickadd-long-email--${scheme}-${w}`, { el: tt });
    }
    long.examplesTruncated = await tt.evaluate((root) => [...root.querySelectorAll("[role=group] button .truncate")].filter((el) => el.scrollWidth > el.clientWidth + 0.5).map((el) => el.textContent));
    await tt.locator("input").first().fill("lunch with sam@acme.com tomorrow 1pm for 90 minutes in room 4");
    await p.waitForTimeout(150);
    long.low = await p.evaluate(contrastPass, "main [data-tool-card]");
    if (scheme === "dark") long.kindsShot = await shot(p, `42-quickadd-all-kinds--${scheme}-${w}`, { el: tt });
    res[`long-${scheme}-${w}`] = long;
    await p.close();
    await c.close();
  }
}

async function spring(browser) {
  const res = (report.spring = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.spring);
  const t = tool(page);
  const pre = () => t.locator("[data-code-pane] pre").first().innerText();
  await t.getByRole("button", { name: /Copy easing/ }).click();
  await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  const shown = await pre();
  res.copy = { same: clip === shown, head: clip.slice(0, 40), tail: clip.slice(-12), isValue: /^linear\(.*\)$/s.test(clip.trim()), acceptedByWAAPI: await page.evaluate((e) => { try { document.body.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1, easing: e }); return true; } catch { return false; } }, clip) };
  res.prose = await page.evaluate(() => {
    const text = document.querySelector("main").innerText;
    return { value: (text.match(/[^.\n]*\bvalue\b[^.\n]*/gi) ?? []).map((s) => s.trim()), declaration: /declaration|transition-timing-function/i.test(text), paneTitle: document.querySelector("main [data-code-pane] figcaption").textContent };
  });
  res.presets = await t.locator("[role=group] button").allInnerTexts();
  res.labels = await t.locator("label, [data-slot=field-label], [data-slot=label]").allInnerTexts();
  res.controls = await page.evaluate(controls, "main [data-tool-card]");
  // keyboard on the first slider
  const thumb = t.locator("input[type=range]").first();
  await thumb.focus();
  const before = await thumb.getAttribute("aria-valuenow");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("PageUp");
  await page.keyboard.press("End");
  await page.waitForTimeout(150);
  res.slider = { before, after: await thumb.getAttribute("aria-valuenow"), name: await thumb.getAttribute("aria-label") ?? (await thumb.getAttribute("aria-labelledby")), animations: await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.classList?.contains("bg-brand")).length) };
  res.log = errorsOf(page);
  await page.close();
  await ctx.close();

  const idx = await ctxFor(browser, { w: 1440 });
  const ip = await open(idx, PAGES.index);
  res.indexCard = await ip.evaluate(() => [...document.querySelectorAll("main li a")].map((a) => a.innerText.replace(/\n+/g, " | ").slice(0, 400)));
  await ip.close();
  await idx.close();

  // reduced motion: nothing auto-plays, Replay still works
  const rc = await ctxFor(browser, { w: 1440, reduced: true });
  const rp = await open(rc, PAGES.spring, { still: false });
  const anims = () => rp.evaluate(() => document.querySelector("main [data-tool-card] .bg-brand").getAnimations().length);
  res.reduced = { onLoad: await anims() };
  await tool(rp).locator("input[type=range]").first().focus();
  await rp.keyboard.press("ArrowRight");
  await rp.waitForTimeout(60);
  res.reduced.afterSlider = await anims();
  await tool(rp).getByRole("button", { name: "Replay" }).click();
  await rp.waitForTimeout(60);
  res.reduced.afterReplay = await anims();
  await rp.close();
  await rc.close();

  for (const [scheme, w] of [["light", 320], ["dark", 375]]) {
    const c = await ctxFor(browser, { scheme, w, h: 812, touch: true });
    const p = await open(c, PAGES.spring);
    // longest value: most samples
    const s = tool(p).locator("input[type=range]").nth(2);
    await s.focus();
    await p.keyboard.press("End");
    await p.waitForTimeout(200);
    const m = await p.evaluate(measure);
    res[`narrow-${scheme}-${w}`] = { over: m.scrollWidth - m.vw, wide: m.wide, clipped: m.clipped, outOfPane: m.outOfPane, small: (await p.evaluate(controls, "main [data-tool-card]")).filter((c2) => c2.hitH < 44), shot: await shot(p, `50-spring-max-samples--${scheme}-${w}`, { el: tool(p) }) };
    await p.close();
    await c.close();
  }
}

const TZ_SNAP = (root) => {
  const g = root.querySelector("[role=grid]");
  if (!g) return { pending: true };
  const rows = [...g.querySelectorAll("[role=row]")].map((r) => {
    const spans = r.querySelectorAll("[role=rowheader] > span");
    const cells = [...r.querySelectorAll("[role=gridcell]")];
    return { city: spans[0]?.textContent, offset: spans[1]?.textContent, work: cells.filter((c) => /working hours/.test(c.getAttribute("aria-label"))).length, nowLabel: cells.find((c) => c.getAttribute("aria-current"))?.getAttribute("aria-label") };
  });
  const a = document.activeElement;
  return {
    rows,
    active: g.dataset.active,
    col: g.style.getPropertyValue("--tz-col"),
    focus: a && a !== document.body ? `${a.tagName}${a.getAttribute("role") ? `[${a.getAttribute("role")}]` : ""} ${a.getAttribute("aria-label") ?? a.textContent.trim().slice(0, 20)}` : "BODY",
    heading: root.querySelectorAll("section")[1]?.querySelector("h2")?.textContent,
    overlap: root.querySelector("p[role=status]")?.textContent,
    overlapCols: [...g.lastElementChild.querySelectorAll("span.bg-brand")].length,
    readout: [...root.querySelectorAll("ul li")].map((li) => li.textContent),
    rowTimes: [...g.querySelectorAll("[role=rowheader] .sm\\:hidden")].map((s) => s.textContent),
  };
};

async function tzZones(browser) {
  const res = (report.tzZones = {});
  const zones = ["America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Kathmandu", "Atlantic/Reykjavik", "America/Sao_Paulo", "Pacific/Auckland", "UTC", "Europe/Berlin", "America/New_York", "Australia/Adelaide", "America/St_Johns", "Pacific/Chatham", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Africa/Johannesburg", "Asia/Dubai", "America/Anchorage"];
  for (const [label, when] of [["oct", "2026-10-12T12:00:00Z"], ["jan", "2027-01-15T12:00:00Z"]]) {
    for (const zone of zones) {
      // ZONES_ONLY=oct America/New_York,… re-runs single loads that timed out on the shared server
      if (process.env.ZONES_ONLY && !process.env.ZONES_ONLY.split(",").includes(`${label} ${zone}`)) continue;
      const ctx = await ctxFor(browser, { w: 1440, tz: zone, fixed: when });
      try {
        const page = await open(ctx, PAGES.tz, { still: false });
        await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
        await page.waitForTimeout(300);
        const s = await tool(page).evaluate(TZ_SNAP);
        const reported = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
        const offsets = s.rows.map((r) => r.offset);
        res[`${label} ${zone}`] = {
          reported,
          rows: s.rows.map((r) => `${r.city} ${r.offset}`),
          overlap: s.overlap,
          dupOffset: new Set(offsets).size !== offsets.length,
          homeTwice: s.rows.slice(1).some((r) => r.offset === s.rows[0].offset),
          nowLabel: s.rows[0].nowLabel,
          log: errorsOf(page),
        };
        if (label === "oct" && ["Pacific/Honolulu", "Asia/Kolkata", "Asia/Kathmandu", "Pacific/Auckland"].includes(zone)) res[`${label} ${zone}`].shot = await shot(page, `60-tz-default-${zone.split("/")[1]}--light-1440`, { el: tool(page) });
        await page.close();
      } catch (e) {
        res[`${label} ${zone}`] = { error: String(e.message).split("\n")[0] };
      }
      await ctx.close();
    }
    save();
    console.log("tzZones", label);
  }
  if (process.env.ZONES_ONLY && process.env.ZONES_ONLY !== "none") return;
  // a reader whose browser reports a legacy id: can the home zone be added a second time under its modern name?
  for (const [zone, query, modern] of [["Asia/Kolkata", "kolkata", "Kolkata"], ["Asia/Kathmandu", "kathmandu", "Kathmandu"]]) {
    const ctx = await ctxFor(browser, { w: 1440, tz: zone });
    const page = await open(ctx, PAGES.tz);
    const t = tool(page);
    await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
    const input = t.getByRole("combobox", { name: "Add a time zone" });
    await input.click();
    await input.fill(query);
    await page.waitForTimeout(500);
    const options = await page.getByRole("option").evaluateAll((els) => els.map((el) => `${el.textContent.trim()}${el.getAttribute("aria-disabled") === "true" || el.hasAttribute("data-disabled") ? " [disabled]" : ""}`));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const s = await t.evaluate(TZ_SNAP);
    res[`legacy ${zone}`] = { reported: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), options, rowsAfterEnter: s.rows.map((r) => `${r.city} ${r.offset}`), homeTwice: s.rows.slice(1).some((r) => r.offset === s.rows[0].offset && [modern, s.rows[0].city].includes(r.city)), shot: await shot(page, `61-tz-legacy-home-added-twice-${modern}--light-1440`, { el: t }) };
    await page.close();
    await ctx.close();
  }
  // the day the clocks go back: 25 hours in the reader's day, 24 columns
  for (const [zone, when, name] of [["Europe/London", "2026-10-25T10:30:00Z", "fallback"], ["Europe/London", "2027-03-28T10:30:00Z", "spring-forward"], ["America/New_York", "2026-11-01T15:30:00Z", "fallback-ny"]]) {
    const ctx = await ctxFor(browser, { w: 1440, tz: zone, fixed: when });
    const page = await open(ctx, PAGES.tz);
    const t = tool(page);
    await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
    const s0 = await t.evaluate(TZ_SNAP);
    const home = await t.evaluate((root) => [...root.querySelector("[role=row]").querySelectorAll("[role=gridcell]")].map((c) => c.getAttribute("aria-label").match(/(\d\d):\d\d/)[1]).join(" "));
    const cell = t.locator("[data-row='0'][data-col='5']");
    await cell.hover();
    await page.waitForTimeout(200);
    const s5 = await t.evaluate(TZ_SNAP);
    res[`dst ${name}`] = { localNow: await page.evaluate(() => new Date().toString().slice(0, 33)), nowCol: s0.col, nowLabel: s0.rows[0].nowLabel, homeHoursByColumn: home, hoverCol5: { heading: s5.heading, homeReadout: s5.readout[0], cellLabel: await cell.getAttribute("aria-label") }, shot: await shot(page, `62-tz-dst-${name}--light-1440`, { el: t }) };
    await page.close();
    await ctx.close();
  }
}

async function tz(browser) {
  const res = (report.tz = {});
  const ctx = await ctxFor(browser, { w: 1440 });
  const page = await open(ctx, PAGES.tz);
  const t = tool(page);
  await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
  const grid = t.getByRole("grid");
  const snap = () => t.evaluate(TZ_SNAP);
  res.default = await snap();
  res.aria = await t.evaluate((root) => {
    const g = root.querySelector("[role=grid]");
    return {
      gridLabel: g.getAttribute("aria-label"),
      children: [...g.children].map((c) => c.getAttribute("role") ?? (c.getAttribute("aria-hidden") !== null ? "hidden" : "none")),
      current: [...g.querySelectorAll("[aria-current]")].map((c) => `${c.getAttribute("aria-current")}: ${c.getAttribute("aria-label")}`),
      live: [...root.querySelectorAll("[aria-live],[role=status],[role=alert]")].map((el) => ({ role: el.getAttribute("role"), live: el.getAttribute("aria-live"), atomic: el.getAttribute("aria-atomic"), text: el.textContent.slice(0, 70) })),
      readoutHeadingLevel: root.querySelectorAll("section")[1]?.querySelector("h2")?.tagName,
      legend: root.querySelector("section p.font-mono")?.textContent,
      legendHidden: root.querySelector("section p.font-mono")?.getAttribute("aria-hidden"),
      tabStops: [...root.querySelectorAll("button, input, a[href], [tabindex]")].filter((el) => el.tabIndex >= 0 && !el.disabled).map((el) => el.getAttribute("aria-label") || el.textContent.trim().slice(0, 20) || el.tagName),
    };
  });
  res.ariaSnapshot = (await grid.ariaSnapshot().catch((e) => String(e.message))).split("\n").filter((l) => !/gridcell/.test(l) || /now|everyone/.test(l)).slice(0, 60);

  // walk it with the arrow keys, watching every live region
  await t.evaluate((root) => {
    window.__live = [];
    for (const el of root.querySelectorAll("[aria-live],[role=status]")) new MutationObserver(() => window.__live.push(el.textContent.trim().slice(0, 60))).observe(el, { subtree: true, childList: true, characterData: true });
  });
  await grid.locator("[role=gridcell][tabindex='0']").focus();
  const walk = [];
  for (const key of ["ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowUp", "Home", "End"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(70);
    walk.push(`${key} → ${await page.evaluate(() => `${document.activeElement.getAttribute("aria-label")}${document.activeElement.getAttribute("aria-current") ? " [current=time]" : ""}`)} | ${(await snap()).heading}`);
  }
  res.walk = walk;
  res.liveDuringWalk = await page.evaluate(() => window.__live);
  res.focusShot = await shot(page, "63-tz-cell-kbfocus--light-1440", { el: t });

  // remove by keyboard, all the way down
  const removal = [];
  let guard = 0;
  while ((await t.locator("[data-remove]").count()) > 0 && guard++ < 8) {
    const all = t.locator("[data-remove]");
    const n = await all.count();
    const target = guard === 1 && n > 1 ? all.nth(n - 1) : all.first(); // last one first: focus must go to the previous row
    await target.focus();
    const name = await target.getAttribute("aria-label");
    await page.keyboard.press(guard % 2 ? "Enter" : " ");
    await page.waitForTimeout(250);
    const s = await snap();
    removal.push(`${name} → focus: ${s.focus} | rows: ${s.rows.map((r) => r.city).join(",")} | visible ring: ${await page.evaluate(() => document.activeElement.matches(":focus-visible"))}`);
  }
  res.removal = removal;
  res.liveAfterRemoval = await page.evaluate(() => window.__live);
  res.single = await snap();
  res.singleShot = await shot(page, "64-tz-single-zone--light-1440", { el: t });
  // mouse removal does not steal focus
  const input = t.getByRole("combobox", { name: "Add a time zone" });

  // picker
  const pk = {};
  pk.geometry = await t.evaluate((root) => {
    const i = root.querySelector("[role=combobox]");
    const wrap = i.closest(".w-full.sm\\:w-72");
    const r = (el) => (el ? { l: Math.round(el.getBoundingClientRect().left), w: Math.round(el.getBoundingClientRect().width), t: Math.round(el.getBoundingClientRect().top) } : null);
    return { input: r(i), control: r(i.closest("[data-slot=input-control]") ?? i.parentElement), wrapper: r(wrap), legend: r(root.querySelector("section p.font-mono")), grid: r(root.querySelector("[role=grid]")), strip: r(root.querySelector("[data-strip]")) };
  });
  const opts = () => page.getByRole("option").evaluateAll((els) => els.map((el) => `${el.textContent.trim()}${el.getAttribute("aria-disabled") === "true" ? " [disabled]" : ""}`));
  await input.click();
  await page.waitForTimeout(500);
  pk.open = (await opts()).slice(0, 6);
  for (const q of ["berlin", "london", "São", "sao p", "pst", "+5:30", "ho chi", "zzzz", "kolk", "new y"]) {
    await input.fill(q);
    await page.waitForTimeout(350);
    const o = await opts();
    pk[`q:${q}`] = { n: o.length, first: o.slice(0, 3), empty: await page.locator("[data-slot=combobox-empty]").innerText().catch(() => null) };
    if (q === "london") pk.takenShot = await shot(page, "65-tz-picker-taken-zone--light-1440", { el: null });
  }
  await input.fill("tokyo");
  await page.waitForTimeout(350);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  pk.afterAdd = { rows: (await snap()).rows.map((r) => r.city), focus: (await snap()).focus, query: await input.inputValue(), overlap: (await snap()).overlap };
  pk.liveAfterAdd = await page.evaluate(() => window.__live.slice(-3));
  res.picker = pk;
  // long city names in the 176px row head
  for (const q of ["Dumont", "Port-au-Prince", "Dar es Salaam", "Ciudad Juarez", "Santo Domingo", "Yekaterinburg"]) {
    await input.fill(q);
    await page.waitForTimeout(350);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
  }
  await page.keyboard.press("Escape");
  await page.mouse.click(700, 5);
  await page.waitForTimeout(200);
  res.longNames = await t.evaluate((root) => ({
    head: [...root.querySelectorAll("[role=rowheader] > span.truncate")].map((el) => `${el.textContent}${el.scrollWidth > el.clientWidth ? ` TRUNCATED ${el.clientWidth}/${el.scrollWidth}` : ""}`),
    readout: [...root.querySelectorAll("ul li span.truncate")].filter((el) => el.scrollWidth > el.clientWidth).map((el) => `${el.textContent} ${el.clientWidth}/${el.scrollWidth}`),
  }));
  res.longNamesShot = await shot(page, "66-tz-many-long-names--light-1440", { el: t });
  res.log = errorsOf(page);
  await page.close();
  await ctx.close();

  // bands, both schemes, with a colour-vision simulation
  for (const scheme of ["light", "dark"]) {
    const c = await ctxFor(browser, { scheme, w: 1440, dpr: 2 });
    const p = await open(c, PAGES.tz);
    await p.waitForSelector("main [role=grid]", { timeout: 30_000 });
    res[`bands-${scheme}`] = await tool(p).evaluate((root) => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 1;
      const x = cv.getContext("2d", { willReadFrequently: true });
      const card = getComputedStyle(root).backgroundColor;
      const rgb = (color) => { x.globalAlpha = 1; x.fillStyle = "#fff"; x.fillRect(0, 0, 1, 1); x.fillStyle = card; x.fillRect(0, 0, 1, 1); x.fillStyle = color; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
      const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const lum = (c2) => 0.2126 * lin(c2[0]) + 0.7152 * lin(c2[1]) + 0.0722 * lin(c2[2]);
      const ratio = (a, b) => { const [p2, q] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round(((p2 + 0.05) / (q + 0.05)) * 100) / 100; };
      const enc = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
      const sim = (c2, m) => { const l = c2.map(lin); return m.map((row) => enc(Math.max(0, Math.min(1, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])))); };
      const DEUT = [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]];
      const PROT = [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]];
      const cell = (name) => [...root.querySelectorAll("[role=gridcell]")].find((el) => el.getAttribute("aria-label").includes(`, ${name}`) || el.getAttribute("aria-label").endsWith(name));
      const work = cell("working hours");
      const fringe = cell("awake");
      const night = cell("asleep");
      const c3 = { work: rgb(getComputedStyle(work).backgroundColor), fringe: rgb(getComputedStyle(fringe).backgroundColor), night: rgb(getComputedStyle(night).backgroundColor), card: rgb(card), rule: rgb(getComputedStyle(work).borderTopColor), now: rgb(getComputedStyle(root.querySelector("span.bg-brand") ?? work).backgroundColor) };
      const out = { rgb: c3, ruleWidth: getComputedStyle(work).borderTopWidth, fringeRule: getComputedStyle(fringe).borderTopWidth };
      const pairs = [["work", "fringe"], ["work", "night"], ["fringe", "night"], ["work", "card"], ["fringe", "card"], ["night", "card"], ["rule", "work"], ["rule", "fringe"], ["rule", "card"], ["now", "work"], ["now", "fringe"], ["now", "night"]];
      out.contrast = Object.fromEntries(pairs.map(([a, b]) => [`${a}/${b}`, ratio(c3[a], c3[b])]));
      out.deuteranopia = { work: sim(c3.work, DEUT), fringe: sim(c3.fringe, DEUT), "work/fringe": ratio(sim(c3.work, DEUT), sim(c3.fringe, DEUT)), "rule/fringe": ratio(sim(c3.rule, DEUT), sim(c3.fringe, DEUT)), "rule/work": ratio(sim(c3.rule, DEUT), sim(c3.work, DEUT)) };
      out.protanopia = { work: sim(c3.work, PROT), fringe: sim(c3.fringe, PROT), "work/fringe": ratio(sim(c3.work, PROT), sim(c3.fringe, PROT)), "rule/fringe": ratio(sim(c3.rule, PROT), sim(c3.fringe, PROT)), "rule/work": ratio(sim(c3.rule, PROT), sim(c3.work, PROT)) };
      const sw = [...root.querySelectorAll("section p.font-mono > span > span")].map((s) => ({ w: s.getBoundingClientRect().width, top: getComputedStyle(s).borderTopWidth }));
      out.legendSwatches = sw;
      return out;
    });
    const firstRows = tool(p).locator("[role=grid]");
    res[`bands-${scheme}`].shot = await shot(p, `67-tz-bands--${scheme}-1440`, { el: firstRows });
    await firstRows.evaluate((el) => { el.style.filter = "grayscale(1)"; });
    res[`bands-${scheme}`].grayShot = await shot(p, `68-tz-bands-grayscale--${scheme}-1440`, { el: firstRows });
    await firstRows.evaluate((el) => { el.style.filter = ""; });
    // numerals through the active column, on each band
    await tool(p).locator("[data-row='0'][data-col='3']").hover();
    await p.waitForTimeout(200);
    res[`bands-${scheme}`].lowHoverNight = await p.evaluate(contrastPass, "main [data-tool-card]");
    await tool(p).locator("[data-row='0'][data-col='19']").hover();
    await p.waitForTimeout(200);
    res[`bands-${scheme}`].lowHoverFringe = await p.evaluate(contrastPass, "main [data-tool-card]");
    res[`bands-${scheme}`].hoverShot = await shot(p, `69-tz-hover-col19--${scheme}-1440`, { el: tool(p).locator("section").first() });
    await p.close();
    await c.close();
  }
  // readout between sm and md, and the phone legend
  for (const w of [640, 660, 700, 767, 768, 800, 900, 1024]) {
    const c = await ctxFor(browser, { w });
    const p = await open(c, PAGES.tz);
    await p.waitForSelector("main [role=grid]", { timeout: 30_000 });
    res[`readout-${w}`] = await tool(p).evaluate((root) => ({
      truncated: [...root.querySelectorAll(".truncate")].filter((el) => el.scrollWidth > el.clientWidth).map((el) => `${el.textContent} ${el.clientWidth}/${el.scrollWidth}`),
      cols: getComputedStyle(root.querySelector("ul")).gridTemplateColumns.split(" ").length,
      overlapBeside: root.querySelector("p[role=status]").getBoundingClientRect().top < root.querySelector("ul").getBoundingClientRect().bottom,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    if (w === 640 || w === 768) res[`readout-${w}`].shot = await shot(p, `70-tz-readout--light-${w}`, { el: tool(p) });
    await p.close();
    await c.close();
  }
}

async function tzTouch(browser) {
  const res = (report.tzTouch = {});
  for (const [scheme, w] of [["light", 375], ["dark", 320]]) {
    const ctx = await ctxFor(browser, { scheme, w, h: 740, touch: true, dpr: 2 });
    const page = await open(ctx, PAGES.tz);
    const t = tool(page);
    await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    const snap = () => t.evaluate(TZ_SNAP);
    const k = `${scheme}-${w}`;
    await t.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 60));
    await page.waitForTimeout(200);
    const out = { coarse: await page.evaluate(() => matchMedia("(pointer: coarse)").matches), start: await snap() };
    out.geometry = await t.evaluate((root) => {
      const s = root.querySelector("[data-strip]");
      const c = s.querySelector("[role=gridcell]");
      return { stripW: Math.round(s.getBoundingClientRect().width * 10) / 10, cellW: Math.round(c.getBoundingClientRect().width * 10) / 10, cellH: c.getBoundingClientRect().height, touchAction: getComputedStyle(s).touchAction, removeHit: (() => { const b = root.querySelector("[data-remove]"); const a = getComputedStyle(b, "::after"); return `${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)} after ${a.width}x${a.height}`; })() };
    });
    out.defaultShot = await shot(page, `80-tz-phone-default--${k}`, { el: t.locator("section").first() });

    // 1. horizontal scrub across the second strip
    const strip = t.locator("[data-strip]").nth(1);
    const b = await strip.boundingBox();
    const y = b.y + b.height / 2;
    const scroll0 = await page.evaluate(() => [scrollX, scrollY]);
    await touch("touchStart", b.x + 6, y);
    const seen = [];
    for (let i = 1; i <= 12; i++) {
      await touch("touchMove", b.x + 6 + ((b.width - 12) * i) / 12, y + (i % 2));
      await page.waitForTimeout(40);
      const s = await snap();
      seen.push(`${s.col}:${s.rowTimes.join("/")}`);
    }
    out.scrubMidShot = null;
    await touch("touchMove", b.x + b.width * 0.62, y);
    await page.waitForTimeout(120);
    out.scrubMidShot = await shot(page, `81-tz-phone-scrubbing--${k}`, { el: t.locator("section").first() });
    await touch("touchEnd", 0, 0);
    await page.waitForTimeout(200);
    const after = await snap();
    out.scrub = { seen, columnsVisited: new Set(seen.map((s) => s.split(":")[0])).size, afterLift: { col: after.col, active: after.active, heading: after.heading, rowTimes: after.rowTimes, focus: after.focus }, pageMoved: (await page.evaluate(() => [scrollX, scrollY])).map((v, i) => v - scroll0[i]) };

    // 2. a vertical swipe that starts on a strip: the page must scroll
    const s1 = await page.evaluate(() => scrollY);
    const colBefore = (await snap()).col;
    const b2 = await t.locator("[data-strip]").nth(2).boundingBox();
    const sx = b2.x + b2.width * 0.2;
    await touch("touchStart", sx, b2.y + b2.height / 2);
    for (let i = 1; i <= 10; i++) {
      await touch("touchMove", sx + (i % 2), b2.y + b2.height / 2 - i * 22);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd", 0, 0);
    await page.waitForTimeout(500);
    const sAfter = await snap();
    out.verticalSwipe = { scrolledBy: (await page.evaluate(() => scrollY)) - s1, colBefore, colAfter: sAfter.col, activeAfter: sAfter.active, headingAfter: sAfter.heading, focusAfter: sAfter.focus };
    out.afterSwipeShot = await shot(page, `82-tz-phone-after-scroll-swipe--${k}`, {});

    // 3. does anything put it back to "right now"?
    await t.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 60));
    await page.waitForTimeout(150);
    const head = await t.locator("section").nth(1).locator("h2").first().boundingBox();
    await page.touchscreen.tap(head.x + 10, head.y + 5);
    await page.waitForTimeout(250);
    const s3 = await snap();
    out.tapOutside = { active: s3.active, heading: s3.heading, col: s3.col };
    // 4. a plain tap on a cell, then outside
    const b3 = await t.locator("[data-strip]").first().boundingBox();
    await page.touchscreen.tap(b3.x + b3.width * 0.8, b3.y + b3.height / 2);
    await page.waitForTimeout(250);
    const s4 = await snap();
    await page.touchscreen.tap(head.x + 10, head.y + 5);
    await page.waitForTimeout(250);
    const s5 = await snap();
    out.tapCell = { afterTap: { active: s4.active, heading: s4.heading, col: s4.col, focus: s4.focus, rowTimes: s4.rowTimes }, afterTapOutside: { active: s5.active, heading: s5.heading } };
    out.m = await page.evaluate(measure);
    out.small = (await page.evaluate(controls, "main [data-tool-card]")).filter((c) => c.hitH < 44 || c.hitW < 24);
    // many zones on a phone
    const input = t.getByRole("combobox", { name: "Add a time zone" });
    for (const q of ["tokyo", "sydney", "honolulu", "kathmandu", "Port-au-Prince"]) {
      await input.click();
      await input.fill(q);
      await page.waitForTimeout(400);
      if (q === "tokyo") {
        out.popup = await page.evaluate(() => { const p = document.querySelector("[data-slot=combobox-popup]"); if (!p) return null; const r = p.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), vw: innerWidth }; });
        out.popupShot = await shot(page, `83-tz-phone-picker--${k}`, {});
      }
      await page.keyboard.press("Enter");
      await page.waitForTimeout(250);
    }
    await page.keyboard.press("Escape");
    await page.touchscreen.tap(head.x + 10, 5);
    await page.waitForTimeout(250);
    const m2 = await page.evaluate(measure);
    out.many = { over: m2.scrollWidth - m2.vw, clipped: m2.clipped.filter((c) => !/y\+/.test(c)), rows: (await snap()).rows.map((r) => `${r.city} ${r.offset}`), overlap: (await snap()).overlap, shot: await shot(page, `84-tz-phone-many-zones--${k}`, { el: t }) };
    out.log = errorsOf(page);
    res[k] = out;
    await page.close();
    await ctx.close();
    save();
  }
}

async function site(browser) {
  const res = (report.site = {});
  for (const scheme of ["light", "dark"]) {
    for (const w of [320, 375, 768, 1024, 1440]) {
      if (scheme === "dark" && ![375, 1440].includes(w)) continue;
      const ctx = await ctxFor(browser, { scheme, w, h: 812, touch: w < 500, dpr: w < 500 ? 2 : 1 });
      for (const [id, url] of Object.entries(PAGES)) {
        const page = await open(ctx, url);
        const k = `${id}--${scheme}-${w}`;
        res[k] = await page.evaluate(() => {
          const px = (el) => (el ? Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10 : null);
          const eyebrow = document.querySelector("main section p.font-mono");
          const items = [...eyebrow.children];
          const seps = items.map((it) => it.querySelector("[aria-hidden]")).filter(Boolean);
          // a separator is stranded if it ends a line: nothing of its own item follows it on that line
          const stranded = seps.filter((s) => {
            const sr = s.getBoundingClientRect();
            const item = s.parentElement;
            const range = document.createRange();
            range.setStartAfter(s);
            range.setEndAfter(item.lastChild);
            const first = range.getClientRects()[0];
            return !first || Math.abs(first.top - sr.top) > 6;
          }).length;
          const lines = [...new Set(items.map((it) => Math.round(it.getBoundingClientRect().top)))].length;
          const lastOnLine = items.map((it) => it.textContent.trim().slice(0, 14) + "@" + Math.round(it.getBoundingClientRect().top));
          const h2s = [...document.querySelectorAll("main h2.font-heading")];
          return { h1: px(document.querySelector("main h1")), h1Class: [...document.querySelector("main h1").classList].find((c) => c.startsWith("page-title")), h2: h2s.map(px), h1BelowH2: h2s.some((h) => px(h) > px(document.querySelector("main h1"))), eyebrowLines: lines, stranded, items: lastOnLine };
        });
        if (w <= 375 && scheme === "light") res[k].eyebrowShot = await shot(page, `90-eyebrow-${id}--${scheme}-${w}`, { el: page.locator("main section p.font-mono").first() });
        if (id === "builder") {
          res[k].toggle = await tool(page).evaluate((root) => {
            const cv = document.createElement("canvas");
            cv.width = cv.height = 1;
            const x = cv.getContext("2d", { willReadFrequently: true });
            const card = getComputedStyle(root).backgroundColor;
            const rgb = (color) => { x.globalAlpha = 1; x.fillStyle = "#fff"; x.fillRect(0, 0, 1, 1); x.fillStyle = card; x.fillRect(0, 0, 1, 1); x.fillStyle = color; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
            const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
            const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
            const ratio = (a, b) => { const [p, q] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round(((p + 0.05) / (q + 0.05)) * 100) / 100; };
            const on = root.querySelector("[data-slot=toggle-group] [aria-pressed=true]");
            const off = root.querySelector("[data-slot=toggle-group] [aria-pressed=false]");
            const a = rgb(getComputedStyle(on).backgroundColor);
            const b = rgb(getComputedStyle(off).backgroundColor);
            const seg = root.querySelector("[role=radio]");
            const after = getComputedStyle(seg, "::after");
            const tg = getComputedStyle(on, "::after");
            return { pressed: a.join(","), unpressed: b.join(","), ratio: ratio(a, b), pressedText: ratio(rgb(getComputedStyle(on).color), a), coarse: matchMedia("(pointer: coarse)").matches, segH: Math.round(seg.getBoundingClientRect().height), segAfterH: after.content !== "none" ? after.height : null, toggleH: Math.round(on.getBoundingClientRect().height), toggleAfterH: tg.content !== "none" ? tg.height : null };
          });
        }
        res[k].log = errorsOf(page);
        await page.close();
      }
      await ctx.close();
      save();
      console.log("site", scheme, w);
    }
  }
}

async function hydrate(browser) {
  const res = (report.hydrate = {});
  const cls = () => {
    window.__cls = 0;
    window.__shifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__cls += e.value;
        window.__shifts.push({ v: Math.round(e.value * 10000) / 10000, src: (e.sources ?? []).map((s) => (s.node?.tagName ?? "?") + "." + String(s.node?.className ?? "").slice(0, 40)).slice(0, 2) });
      }
    }).observe({ type: "layout-shift", buffered: true });
  };
  for (const [zone, when, w] of [
    ["Pacific/Auckland", "2027-02-20T08:00:00Z", 1440],
    ["America/Los_Angeles", "2027-01-01T07:30:00Z", 1440],
    ["Asia/Kolkata", null, 375],
    ["Pacific/Honolulu", "2026-12-31T23:59:30-10:00", 1440],
    ["Pacific/Kiritimati", "2028-02-29T10:00:00Z", 768],
    ["Asia/Kathmandu", "2026-10-12T18:20:00Z", 320],
  ]) {
    const ctx = await ctxFor(browser, { w, h: 900, tz: zone, fixed: when, touch: w < 500 });
    for (const [id, url] of Object.entries(PAGES)) {
      const page = await open(ctx, url, { still: false, init: cls });
      await page.waitForTimeout(1500);
      const c = await page.evaluate(() => ({ cls: Math.round(window.__cls * 10000) / 10000, shifts: window.__shifts.slice(0, 4) }));
      res[`${id}@${zone}-${w}`] = { log: errorsOf(page), ...c };
      await page.close();
    }
    await ctx.close();
    save();
    console.log("hydrate", zone);
  }
}

async function perf(browser) {
  const res = (report.perf = {});
  const counters = () => {
    window.__t = { interval: 0, timeout: 0, raf: 0, dtf: 0, supported: 0, intervals: [] };
    const si = window.setInterval;
    window.setInterval = function (fn, ms, ...a) { window.__t.interval++; window.__t.intervals.push(ms); return si.call(this, fn, ms, ...a); };
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = function (fn) { window.__t.raf++; return raf.call(this, fn); };
    const DTF = Intl.DateTimeFormat;
    Intl.DateTimeFormat = new Proxy(DTF, { construct(target, args) { window.__t.dtf++; return new target(...args); }, apply(target, thisArg, args) { window.__t.dtf++; return target(...args); } });
    if (Intl.supportedValuesOf) { const sv = Intl.supportedValuesOf; Intl.supportedValuesOf = function (k) { window.__t.supported++; return sv.call(Intl, k); }; }
    window.__events = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__events.push({ name: e.name, d: Math.round(e.duration), p: Math.round(e.processingEnd - e.processingStart) }); }).observe({ type: "event", durationThreshold: 16, buffered: true }); } catch {}
    window.__long = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true }); } catch {}
  };
  const ctx = await ctxFor(browser, { w: 1440, fixed: null });
  for (const [id, url] of Object.entries(PAGES)) {
    const page = await open(ctx, url, { still: false, init: counters });
    await page.waitForTimeout(1500);
    const a = await page.evaluate(() => ({ ...window.__t }));
    await page.evaluate(() => { window.__long.length = 0; });
    const rafBefore = a.raf;
    await page.waitForTimeout(4000);
    const b = await page.evaluate(() => ({ ...window.__t, long: window.__long.slice() }));
    res[`idle-${id}`] = { intervalsCreated: b.interval, intervalMs: b.intervals, rafIn4sIdle: b.raf - rafBefore, dtfOnLoad: a.dtf, supportedValuesOnLoad: a.supported, longTasksIdle: b.long };
    if (id === "quickadd") {
      const input = tool(page).locator("input").first();
      await input.fill("");
      await page.evaluate(() => { window.__events.length = 0; window.__long.length = 0; window.__mut = 0; new MutationObserver((l) => { window.__mut += l.length; }).observe(document.querySelector("main [data-tool-card]"), { subtree: true, childList: true, characterData: true, attributes: true }); });
      await input.click();
      await page.keyboard.type("lunch with sam@acme.com tomorrow 1pm for 90 minutes in the Blue Room", { delay: 30 });
      await page.waitForTimeout(400);
      res.quickaddTyping = await page.evaluate(() => { const k = window.__events.filter((e) => /key|input/.test(e.name)); return { keystrokes: 68, slowEvents: k.length, maxDuration: Math.max(0, ...k.map((e) => e.d)), maxProcessing: Math.max(0, ...k.map((e) => e.p)), longTasks: window.__long.slice(), mutationRecords: window.__mut }; });
    }
    if (id === "explainer") {
      const input = tool(page).locator("input").first();
      await input.fill("");
      await page.evaluate(() => { window.__events.length = 0; window.__long.length = 0; });
      await input.click();
      await page.keyboard.type("FREQ=DAILY;INTERVAL=1;COUNT=999", { delay: 30 });
      await page.waitForTimeout(400);
      res.explainerTyping = await page.evaluate(() => { const k = window.__events.filter((e) => /key|input/.test(e.name)); return { slowEvents: k.length, maxDuration: Math.max(0, ...k.map((e) => e.d)), maxProcessing: Math.max(0, ...k.map((e) => e.p)), longTasks: window.__long.slice() }; });
    }
    if (id === "tz") {
      await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
      const t = tool(page);
      res.tzLazy = { dtfBeforeOpen: (await page.evaluate(() => window.__t.dtf)), supportedBeforeOpen: await page.evaluate(() => window.__t.supported) };
      // hover across a strip: what re-renders?
      await page.evaluate(() => {
        window.__m = { cellAttr: 0, gridAttr: 0, text: 0, child: 0, other: 0 };
        const g = document.querySelector("main [role=grid]");
        new MutationObserver((list) => {
          for (const r of list) {
            if (r.type === "attributes") { if (r.target === g) window.__m.gridAttr++; else if (r.target.getAttribute?.("role") === "gridcell") window.__m.cellAttr++; else window.__m.other++; }
            else if (r.type === "characterData") window.__m.text++;
            else window.__m.child++;
          }
        }).observe(document.querySelector("main [data-tool-card]"), { subtree: true, childList: true, characterData: true, attributes: true });
        window.__events.length = 0;
        window.__long.length = 0;
      });
      const b = await t.locator("[data-strip]").first().boundingBox();
      for (let i = 0; i <= 96; i++) await page.mouse.move(b.x + 2 + ((b.width - 4) * i) / 96, b.y + 10 + (i % 3));
      await page.waitForTimeout(300);
      res.tzHover = await page.evaluate(() => ({ moves: 97, columnsCrossed: 24, mutations: window.__m, longTasks: window.__long.slice(), slow: window.__events.filter((e) => /pointer|mouse/.test(e.name)).map((e) => e.d).slice(0, 8) }));
      await page.mouse.move(5, 5);
      const input = t.getByRole("combobox", { name: "Add a time zone" });
      await page.evaluate(() => { window.__long.length = 0; });
      const t0 = Date.now();
      await input.click();
      await page.waitForSelector("[role=option]", { timeout: 10_000 });
      res.tzLazy.openMs = Date.now() - t0;
      await page.waitForTimeout(300);
      Object.assign(res.tzLazy, await page.evaluate(() => ({ dtfAfterOpen: window.__t.dtf, supportedAfterOpen: window.__t.supported, longTasksOnOpen: window.__long.slice(), optionsRendered: document.querySelectorAll("[role=option]").length })));
      await page.evaluate(() => { window.__long.length = 0; window.__events.length = 0; });
      await page.keyboard.type("san", { delay: 40 });
      await page.waitForTimeout(400);
      Object.assign(res.tzLazy, await page.evaluate(() => ({ dtfAfterTyping: window.__t.dtf, longTasksTyping: window.__long.slice(), optionsAfterTyping: document.querySelectorAll("[role=option]").length })));
    }
    if (id === "spring") {
      const thumb = tool(page).locator("input[type=range]").first();
      await thumb.focus();
      await page.evaluate(() => { window.__long.length = 0; window.__events.length = 0; });
      for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(300);
      res.springKeys = await page.evaluate(() => ({ longTasks: window.__long.slice(), slow: window.__events.filter((e) => /key/.test(e.name)).map((e) => e.d).slice(0, 8), animations: document.querySelector("main [data-tool-card] .bg-brand").getAnimations().length }));
    }
    res[`idle-${id}`].log = errorsOf(page);
    await page.close();
  }
  await ctx.close();
}

// "Can't perform a React state update on a component that hasn't mounted yet": does it only ever follow a dev-server
// rebuild message on the HMR socket (another agent saving a file mid-load)?
async function stress(browser) {
  const res = (report.stress = { loads: 0, hits: [] });
  const ctx = await ctxFor(browser, { w: 1440 });
  const N = Number(process.env.STRESS_N ?? 30);
  for (let i = 0; i < N; i++) {
    for (const id of ["tz", "quickadd"]) {
      const page = await ctx.newPage();
      const frames = [];
      const log = [];
      page.on("websocket", (ws) => ws.on("framereceived", (f) => {
        const text = typeof f.payload === "string" ? f.payload : "";
        const m = text.match(/"(?:action|type)":"([^"]+)"/);
        frames.push(`${Date.now() % 100000}:${m ? m[1] : text.slice(0, 30)}`);
      }));
      page.on("console", (m) => { if (m.type() === "error") log.push(`${Date.now() % 100000}:${m.text().slice(0, 90)}`); });
      await page.clock.setFixedTime(new Date(FIXED_NOW));
      try {
        await page.goto(`${BASE}${PAGES[id]}`, { waitUntil: "load", timeout: 120_000 });
        await page.waitForTimeout(1500);
      } catch (e) {
        log.push(`goto: ${String(e.message).split("\n")[0]}`);
      }
      res.loads++;
      const rebuilt = frames.filter((f) => /building|built|serverComponentChanges|reloadPage|turbopack-message|sync/.test(f));
      if (log.length) res.hits.push({ id, i, log, frames: frames.slice(0, 14), rebuildFrames: rebuilt.length });
      res[`frames-${id}`] = (res[`frames-${id}`] ?? 0) + rebuilt.length;
      await page.close();
    }
    if (i % 5 === 4) save();
  }
  await ctx.close();
}

// TOOL-46 again with names and abbreviations longer than the defaults: does the readout still state city → time?
async function tzReadoutLong(browser) {
  const res = (report.tzReadoutLong = {});
  const ctx = await ctxFor(browser, { w: 1024, h: 1000 });
  const page = await open(ctx, PAGES.tz);
  const t = tool(page);
  await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
  const input = t.getByRole("combobox", { name: "Add a time zone" });
  for (const q of ["kathmandu", "Port-au-Prince", "Santo Domingo", "Ho Chi Minh", "sao paulo", "Los Angeles"]) {
    await input.click();
    await input.fill(q);
    await page.waitForTimeout(450);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
  }
  await page.keyboard.press("Escape");
  await page.mouse.click(600, 5);
  for (const w of [640, 700, 768, 820, 900, 1024, 1100, 1280, 1440]) {
    await page.setViewportSize({ width: w, height: 1000 });
    await page.waitForTimeout(200);
    res[w] = await t.evaluate((root) => ({
      cols: getComputedStyle(root.querySelector("ul")).gridTemplateColumns.split(" ").length,
      colW: Math.round(root.querySelector("ul li").getBoundingClientRect().width),
      readoutTruncated: [...root.querySelectorAll("ul li span.truncate")].filter((el) => el.scrollWidth > el.clientWidth).map((el) => `${el.textContent} ${el.clientWidth}/${el.scrollWidth}`),
      headTruncated: [...root.querySelectorAll("[role=rowheader] > span.truncate")].filter((el) => el.scrollWidth > el.clientWidth).map((el) => `${el.textContent} ${el.clientWidth}/${el.scrollWidth}`),
    }));
    if ([768, 1024, 1440].includes(w)) res[w].shot = await shot(page, `71-tz-readout-long-names--light-${w}`, { el: t });
  }
  await page.close();
  await ctx.close();
}

// the zone picker on a 4×-slower CPU (a mid-range phone): first open, first keystrokes
async function perfThrottle(browser) {
  const res = (report.perfThrottle = {});
  const ctx = await ctxFor(browser, { w: 375, h: 812, touch: true, fixed: null });
  const page = await open(ctx, PAGES.tz, {
    still: false,
    init: () => {
      window.__long = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true });
      window.__dtf = 0;
      const DTF = Intl.DateTimeFormat;
      Intl.DateTimeFormat = new Proxy(DTF, { construct(target, args) { window.__dtf++; return new target(...args); }, apply(target, thisArg, args) { window.__dtf++; return target(...args); } });
    },
  });
  await page.waitForSelector("main [role=grid]", { timeout: 30_000 });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const input = tool(page).getByRole("combobox", { name: "Add a time zone" });
  const step = async (name, fn) => {
    await page.evaluate(() => { window.__long.length = 0; window.__d0 = window.__dtf; });
    await fn();
    await page.waitForTimeout(900);
    res[name] = await page.evaluate(() => ({ longTasks: window.__long.slice(), dateTimeFormatsBuilt: window.__dtf - window.__d0 }));
  };
  await step("open", () => input.tap());
  await step("type-s", () => page.keyboard.type("s"));
  await step("type-a", () => page.keyboard.type("a"));
  await step("type-n", () => page.keyboard.type("n"));
  await step("clear-and-type-pst", async () => { await input.fill(""); await page.keyboard.type("pst", { delay: 60 }); });
  await step("second-query-ist", async () => { await input.fill(""); await page.keyboard.type("ist", { delay: 60 }); });
  await page.keyboard.press("Escape");
  const strip = await tool(page).locator("[data-strip]").first().boundingBox();
  await step("scrub", async () => {
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    await touch("touchStart", strip.x + 4, strip.y + 10);
    for (let i = 1; i <= 40; i++) await touch("touchMove", strip.x + 4 + ((strip.width - 8) * i) / 40, strip.y + 10);
    await touch("touchEnd", 0, 0);
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await page.close();
  await ctx.close();
}

// leftovers: status icons, underline colours, the quick-add field at phone width, the map under a zoomed font
async function extras(browser) {
  const res = (report.extras = {});
  const helper = () => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    const x = cv.getContext("2d", { willReadFrequently: true });
    window.__rgb = (color, under = "#fff") => { x.globalAlpha = 1; x.fillStyle = "#fff"; x.fillRect(0, 0, 1, 1); x.fillStyle = under; x.fillRect(0, 0, 1, 1); x.fillStyle = color; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    window.__ratio = (a, b) => { const [p, q] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round(((p + 0.05) / (q + 0.05)) * 100) / 100; };
  };
  for (const scheme of ["light", "dark"]) {
    const ctx = await ctxFor(browser, { scheme, w: 1440 });
    const page = await open(ctx, PAGES.explainer);
    await page.evaluate(helper);
    const icon = () => tool(page).evaluate((root) => {
      const card = getComputedStyle(root).backgroundColor;
      const svg = root.querySelector("[role=status] svg");
      const c = getComputedStyle(svg).color;
      return { cls: svg.getAttribute("class").match(/text-\S+/)?.[0], ratio: window.__ratio(window.__rgb(c, card), window.__rgb(card)) };
    });
    const out = { valid: await icon() };
    await tool(page).locator("input").first().fill("nope");
    await page.waitForTimeout(150);
    out.invalid = await icon();
    await page.close();
    const q = await open(ctx, PAGES.quickadd);
    await q.evaluate(helper);
    await tool(q).locator("input").first().fill("lunch with sam@acme.com tomorrow 1pm for 90 minutes in room 4");
    await q.waitForTimeout(150);
    out.marks = await tool(q).evaluate((root) => {
      const card = getComputedStyle(root).backgroundColor;
      return [...root.querySelectorAll("section:nth-of-type(2) p span.underline")].map((s) => {
        const cs = getComputedStyle(s);
        const bg = window.__rgb(cs.backgroundColor, card);
        return { kind: s.querySelector(".sr-only").textContent.trim(), style: cs.textDecorationStyle, underlineVsCard: window.__ratio(window.__rgb(cs.textDecorationColor, card), window.__rgb(card)), underlineVsMark: window.__ratio(window.__rgb(cs.textDecorationColor, card), bg), textVsMark: window.__ratio(window.__rgb(cs.color, card), bg) };
      });
    });
    out.legend = await tool(q).evaluate((root) => {
      const card = getComputedStyle(root).backgroundColor;
      return [...root.querySelectorAll("p[aria-hidden] > span > span")].map((s) => window.__ratio(window.__rgb(getComputedStyle(s).backgroundColor, card), window.__rgb(card)));
    });
    await q.close();
    res[scheme] = out;
    await ctx.close();
  }
  // text zoom: root font 200% at 1280 (WCAG 1.4.4) on the two densest tools
  const ctx = await ctxFor(browser, { w: 1280 });
  for (const id of ["tz", "builder"]) {
    const page = await open(ctx, PAGES[id]);
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    await page.waitForTimeout(400);
    const m = await page.evaluate(measure);
    res[`zoom200-${id}`] = { over: m.scrollWidth - m.vw, wide: m.wide.slice(0, 3), clipped: m.clipped.slice(0, 6), outOfPane: m.outOfPane.filter((o) => !/ r=0 /.test(o)), shot: await shot(page, `96-zoom-200-${id}--light-1280`, { el: tool(page) }) };
    await page.close();
  }
  await ctx.close();
}

const browser = await chromium.launch();
const table = { extras, perfThrottle, tzReadoutLong, sweep, reduced, builder, builderNarrow, explainer, quickadd, spring, tz, tzZones, tzTouch, site, hydrate, perf, stress };
report.failures = {};
for (const part of PARTS) {
  const t0 = Date.now();
  try {
    await table[part](browser);
  } catch (e) {
    report.failures[part] = String(e.stack).split("\n").slice(0, 5).join(" | ");
    console.log("FAILED", part, String(e.message).split("\n")[0]);
  }
  const disk = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, "utf8")) : {};
  report.failures = { ...(disk.failures ?? {}), ...report.failures };
  if (!(part in report.failures)) delete report.failures[part];
  save();
  console.log("part", part, Math.round((Date.now() - t0) / 1000), "s");
}
await browser.close();
