// Round-4 fixer copy of verify3-commerce.mjs: same probes, written to round-4.
//
//   PART=sweep,grids,copy,rsvp,sticky,token,redirects,table,invite,nojs node screenshots/audit/_scripts/verify3-commerce.mjs
//
// Writes verify-*.png and verify-<part>.json to screenshots/audit/round-4/commerce/.
// Never reaches Stripe, Cal.com or email: /api/waitlist, /api/checkout and every non-GET to
// /registry/* are intercepted on every context. /registry/welcome is never loaded with a session_id.

import { chromium } from "@playwright/test";
import { encryptOverrides } from "flags";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-4/commerce");
const PARTS = (process.env.PART ?? "sweep,grids,copy,rsvp,sticky,token,redirects,table,invite,nojs").split(",");
const NOW = new Date(2026, 9, 14, 15, 20, 0);
const SLUGS = ["fullcalendar", "react-big-calendar", "schedule-x"];
const NAV = 120000;

function flagsSecret() {
  const env = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8");
  const m = /^FLAGS_SECRET=(.*)$/m.exec(env);
  if (!m) throw new Error("FLAGS_SECRET missing");
  return m[1].trim().replace(/^["']|["']$/g, "");
}
const waitlistOff = await encryptOverrides({ waitlist: false }, flagsSecret());
const waitlistOn = await encryptOverrides({ waitlist: true }, flagsSecret());

const browser = await chromium.launch();
const consoleLog = [];
const blocked = [];

async function makeContext({ w = 1440, h = 900, scheme = "light", flag = "on", js = true, motion = "no-preference", touch = false, clock = NOW } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    hasTouch: touch,
    isMobile: touch,
    colorScheme: scheme,
    reducedMotion: motion,
    javaScriptEnabled: js,
  });
  await ctx.addCookies([{ name: "vercel-flag-overrides", value: flag === "off" ? waitlistOff : waitlistOn, domain: "localhost", path: "/" }]);
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
      localStorage.removeItem("kloq-theme");
      localStorage.setItem("kloq-demo-onboarded", "1");
    } catch {}
    window.__cls = 0;
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
  }, scheme);
  await ctx.route("**/api/checkout**", (r) => {
    blocked.push(`checkout ${r.request().method()} ${r.request().url()}`);
    return r.fulfill({ status: 204, body: "" });
  });
  await ctx.route("**/api/waitlist**", (r) => r.fulfill({ status: 599, contentType: "application/json", body: '{"error":"unstubbed"}' }));
  await ctx.route("**/registry/**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  if (js && clock) await ctx.clock.setFixedTime(clock);
  return ctx;
}

function watch(page, tag) {
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") consoleLog.push({ tag, url: page.url(), vw: page.viewportSize()?.width, type: m.type(), text: m.text().slice(0, 3000) });
  });
  page.on("pageerror", (e) => consoleLog.push({ tag, url: page.url(), vw: page.viewportSize()?.width, type: "pageerror", text: `${e.message}\n${e.stack ?? ""}`.slice(0, 3000) }));
}

async function go(page, url) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await page.goto(BASE + url, { waitUntil: "load", timeout: NAV });
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
      await page.evaluate(() => document.fonts.ready).catch(() => {});
      await page.waitForTimeout(450);
      return res;
    } catch (e) {
      last = e;
      await page.waitForTimeout(3000);
    }
  }
  throw last;
}

async function hydrated(page, selector) {
  await page
    .waitForFunction((s) => { const el = document.querySelector(s); return el && Object.keys(el).some((k) => k.startsWith("__reactProps") || k.startsWith("__reactFiber")); }, selector, { timeout: 60000 })
    .catch(() => consoleLog.push({ tag: "harness", url: page.url(), type: "note", text: `hydration probe timed out: ${selector}` }));
}

const shot = (name, scheme, w) => path.join(OUT, `verify-${name}--${scheme}-${w}.png`);

async function crop(page, file, selector, pad = 12) {
  const loc = typeof selector === "string" ? page.locator(selector).first() : selector;
  if (!(await loc.count())) return false;
  const box = await loc.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; });
  await page.evaluate(() => {
    window.__stuck = [...document.querySelectorAll("body *")].filter((n) => !n.closest("main") && getComputedStyle(n).position === "sticky");
    for (const n of window.__stuck) n.style.setProperty("position", "static", "important");
  });
  const dw = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth));
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  await page.screenshot({ path: file, fullPage: true, clip: { x, y, width: Math.min(dw - x, box.width + pad * 2), height: box.height + pad * 2 } });
  await page.evaluate(() => { for (const n of window.__stuck ?? []) n.style.removeProperty("position"); });
  return true;
}

const save = (name, data) => fs.writeFileSync(path.join(OUT, `verify-${name}.json`), JSON.stringify(data, null, 1));

/* ---------- in-page probes ---------- */

const pageProbe = () => {
  const de = document.documentElement;
  const main = document.querySelector("main") ?? document.body;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const inCal = (el) => Boolean(el.closest("[data-slot=invite-calendar], [data-craft]"));
  const txt = (el) => (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 70);
  const where = (el) => (el.closest("main") ? "main" : el.closest("header") ? "header" : el.closest("footer") ? "footer" : "other");

  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const paint = (layers) => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = "#fff";
    cx.fillRect(0, 0, 1, 1);
    for (const c of layers) { cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); }
    const [r, g, b] = cx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
  };
  const lum = ([r, g, b]) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgLayers = (el) => { const out = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && c !== "rgba(0, 0, 0, 0)" && c !== "transparent") out.unshift(c); } return out; };
  const seen = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const s0 = t.nodeValue.trim();
    const el = t.parentElement;
    if (!s0 || !el || !visible(el) || inCal(el) || el.closest(".sr-only") || el.closest("script,style,nextjs-portal")) continue;
    const s = getComputedStyle(el);
    if (Number(s.opacity) < 0.05) continue;
    const bg = paint(bgLayers(el));
    const fg = paint([...bgLayers(el), s.color]);
    const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const px = parseFloat(s.fontSize);
    const large = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      const key = `${fg}|${bg}|${px}`;
      if (!seen.has(key)) seen.set(key, { ratio: Math.round(ratio * 100) / 100, px, where: where(el), sample: s0.slice(0, 40), cls: String(el.className).slice(0, 70), n: 0 });
      seen.get(key).n += 1;
    }
  }

  const links = [...document.querySelectorAll("a[href], button, input:not([hidden]), textarea, summary, [tabindex='0']")]
    .filter((el) => visible(el) && !inCal(el))
    .map((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      // a ::before / ::after hit area counts
      let hw = r.width, hh = r.height;
      for (const p of ["::before", "::after"]) {
        const ps = getComputedStyle(el, p);
        if (ps.content !== "none" && ps.position === "absolute") { const pw = parseFloat(ps.width), ph = parseFloat(ps.height); if (pw > hw) hw = pw; if (ph > hh) hh = ph; }
      }
      return { where: where(el), tag: el.tagName.toLowerCase(), slot: el.getAttribute("data-slot"), text: txt(el), href: el.getAttribute("href"), w: Math.round(hw), h: Math.round(hh), bw: Math.round(r.width), bh: Math.round(r.height), font: s.fontSize, inline: s.display === "inline" };
    });

  const h1s = [...document.querySelectorAll("h1")];
  const hs = [...main.querySelectorAll("h1,h2,h3,h4,h5")].filter(visible).filter((h) => !inCal(h));
  const order = hs.map((h) => Number(h.tagName[1]));
  const skips = [];
  for (let i = 1; i < order.length; i++) if (order[i] > order[i - 1] + 1) skips.push(`${hs[i - 1].tagName}:${hs[i - 1].innerText.slice(0, 20)} -> ${hs[i].tagName}:${hs[i].innerText.slice(0, 20)}`);
  const wide = [...document.querySelectorAll("body *")].filter((el) => visible(el) && !inCal(el) && !el.closest("nextjs-portal") && el.getBoundingClientRect().right > de.clientWidth + 1).slice(0, 6).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(el.getBoundingClientRect().right)}`);
  const sizes = {};
  for (const h of hs) { const k = `${h.tagName.toLowerCase()}:${getComputedStyle(h).fontSize}/${getComputedStyle(h).fontWeight}`; sizes[k] = (sizes[k] ?? 0) + 1; }

  return {
    vw: de.clientWidth,
    overflow: de.scrollWidth > de.clientWidth + 1,
    scrollWidth: de.scrollWidth,
    wide,
    title: document.title,
    h1Count: h1s.length,
    h1: h1s[0] && { text: h1s[0].innerText.slice(0, 60), size: getComputedStyle(h1s[0]).fontSize },
    headingSkips: skips,
    headingSizes: sizes,
    mainCount: document.querySelectorAll("main").length,
    lowContrast: [...seen.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 10),
    smallTargets: links.filter((t) => !t.inline && (t.h < 24 || t.w < 24)).map((t) => `${t.where} ${t.tag} '${t.text}' ${t.w}x${t.h}`),
    inlineSmall: links.filter((t) => t.inline && t.bh < 16).map((t) => `${t.where} '${t.text}' ${t.bw}x${t.bh}`),
    ctas: links.filter((t) => /waitlist|pricing|checkout|installation/.test(t.href ?? "")).map((t) => `${t.where}: '${t.text}' -> ${t.href}`),
    cls: Number((window.__cls ?? 0).toFixed(4)),
  };
};

/** Bring every Reveal fully on screen (or, if taller than the viewport, to where its top is 60% up the viewport) and read what it rests at. */
async function revealCheck(page) {
  const n = await page.locator(".landing-reveal").count();
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = await page.evaluate(async (i) => {
      const el = document.querySelectorAll(".landing-reveal")[i];
      const vh = innerHeight;
      const rect0 = el.getBoundingClientRect();
      if (rect0.height === 0) return null;
      if (rect0.height < vh - 80) el.scrollIntoView({ block: "center" });
      else scrollTo(0, rect0.top + scrollY - vh * 0.3);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await new Promise((r) => setTimeout(r, 120));
      const s = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return { i, opacity: Number(s.opacity), translate: s.translate, h: Math.round(rect.height), top: Math.round(rect.top), vh, timeline: s.animationTimeline, text: el.innerText.replace(/\s+/g, " ").slice(0, 40) };
    }, i);
    if (r) out.push(r);
  }
  return out;
}

/* ---------- parts ---------- */

const PAGES = [
  ["waitlist", "/waitlist"],
  ["pricing", "/pricing"],
  ["compare", "/compare"],
  ...SLUGS.map((s) => [`compare-${s}`, `/compare/${s}`]),
  ["compare-unknown", "/compare/nope"],
  ["token-ask", "/registry/token"],
  ["token-sent", "/registry/token?sent=1"],
  ["token-expired", "/registry/token?expired=1"],
  ["token-badkey", "/registry/token?k=not.a-key"],
  ["welcome-nosession", "/registry/welcome"],
];

async function sweep() {
  const out = [];
  const schemes = (process.env.SCHEMES ?? "light,dark").split(",");
  const flags = (process.env.FLAGS ?? "on,off").split(",");
  const widths = (process.env.WIDTHS ?? "320,375,768,1024,1440").split(",").map(Number);
  const motions = (process.env.MOTION ?? "no-preference").split(",");
  const tag = `sweep-${schemes.join("")}-${flags.join("")}-${motions.join("")}${process.env.WIDTHS ? "-" + process.env.WIDTHS : ""}`;
  for (const motion of motions)
    for (const flag of flags)
      for (const scheme of schemes)
        for (const w of widths) {
          const ctx = await makeContext({ scheme, flag, w, h: w < 500 ? (w === 320 ? 568 : 812) : 900, touch: w < 500, motion });
          const page = await ctx.newPage();
          watch(page, `sweep ${flag} ${scheme} ${w} ${motion}`);
          for (const [name, url] of PAGES) {
            if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
            const entry = { name, url, flag, scheme, w, motion };
            const before = consoleLog.length;
            try {
              const res = await go(page, url);
              const chain = [];
              for (let r = res?.request().redirectedFrom(); r; r = r.redirectedFrom()) chain.unshift(new URL(r.url()).pathname);
              entry.status = res?.status();
              entry.chain = chain;
              entry.finalPath = new URL(page.url()).pathname + new URL(page.url()).search;
              await hydrated(page, "header a");
              // walk the page the way a reader does
              const height = await page.evaluate(() => document.documentElement.scrollHeight);
              for (let y = 0; y < height; y += 350) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(40); }
              entry.reveals = await revealCheck(page);
              entry.dim = entry.reveals.filter((r) => r.opacity < 0.995 || (r.translate !== "none" && r.translate !== "0px"));
              entry.revealCount = entry.reveals.length;
              delete entry.reveals;
              await page.evaluate(() => scrollTo(0, 0));
              await page.waitForTimeout(150);
              entry.probe = await page.evaluate(pageProbe);
              entry.console = consoleLog.slice(before).map((c) => `${c.type}: ${c.text.slice(0, 300)}`);
              const wantShot = motion === "reduce" ? w === 375 || w === 1440 : scheme === "light" ? true : w === 375 || w === 1440;
              const redirected = entry.chain.length > 0;
              if (wantShot && !redirected) await page.screenshot({ path: shot(`10-${name}-flag-${flag}${motion === "reduce" ? "-reduce" : ""}`, scheme, w), fullPage: true });
            } catch (e) {
              entry.error = String(e).slice(0, 300);
            }
            out.push(entry);
            save(tag, out);
          }
          await ctx.close();
        }
  save(tag, out);
}

/** COM-34: every cell of every hairline grid, in every way of arriving at it. */
const gridState = () =>
  [...document.querySelectorAll("main [data-slot=card].grid")].map((g, gi) => {
    const r = g.getBoundingClientRect();
    const eff = (el) => { let o = 1; const tr = []; for (let n = el; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); o *= Number(s.opacity); if (s.translate !== "none" && s.translate !== "0px") tr.push(s.translate); if (s.transform !== "none") tr.push(s.transform); } return { o: Number(o.toFixed(3)), tr }; };
    const wrap = g.closest(".landing-reveal");
    return {
      gi,
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      vh: innerHeight,
      overflow: getComputedStyle(g).overflow,
      wrapper: wrap ? { opacity: Number(getComputedStyle(wrap).opacity), translate: getComputedStyle(wrap).translate, top: Math.round(wrap.getBoundingClientRect().top), h: Math.round(wrap.getBoundingClientRect().height) } : "NO-REVEAL-WRAPPER",
      cellReveals: g.querySelectorAll(".landing-reveal").length,
      cells: [...g.children].map((c) => { const e = eff(c); return { o: e.o, tr: e.tr.join(" "), h: Math.round(c.getBoundingClientRect().height), bg: getComputedStyle(c).backgroundColor }; }),
    };
  });

async function grids() {
  const prev = process.env.GRID_COMBOS && fs.existsSync(path.join(OUT, "verify-grids.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "verify-grids.json"), "utf8")) : { out: {}, bad: [] };
  const out = prev.out;
  const bad = prev.bad;
  const all = [[1440, "light"], [1024, "light"], [768, "light"], [375, "light"], [320, "light"], [1440, "dark"], [375, "dark"], [768, "dark"], [1024, "dark"], [320, "dark"]];
  const combos = process.env.GRID_COMBOS ? all.filter(([w, s]) => process.env.GRID_COMBOS.split(",").includes(`${s}-${w}`)) : all;
  for (const [w, scheme] of combos) {
    for (const flag of w === 1440 || w === 375 ? ["on", "off"] : ["on"]) {
      const ctx = await makeContext({ flag, w, h: w < 500 ? 812 : 900, scheme, touch: w < 500 });
      const page = await ctx.newPage();
      watch(page, `grids ${scheme}-${w}-${flag}`);
      for (const url of ["/compare", ...SLUGS.map((s) => `/compare/${s}`)]) {
        const key = `${scheme}-${w}-${flag} ${url}`;
        if (out[key]?.complete) continue;
        const o = (out[key] = {});
        try {
        const note = (how, states) => {
          o[how] = states.map((g) => `g${g.gi} top=${g.top} wrap=${JSON.stringify(g.wrapper.opacity ?? g.wrapper)} cells=${g.cells.map((c) => c.o + (c.tr ? `[${c.tr}]` : "")).join("/")} cellReveals=${g.cellReveals} ov=${g.overflow}`);
          for (const g of states) {
            // only judge a grid that is fully inside the viewport, or covers it
            const inView = (g.top >= 0 && g.bottom <= g.vh) || (g.top <= 0 && g.bottom >= g.vh) || (g.top >= 0 && g.top < g.vh - 200 && g.bottom > g.vh);
            if (inView && g.cells.some((c) => c.o < 0.995 || c.tr)) bad.push(`${key} ${how} g${g.gi}: ${g.cells.map((c) => c.o + (c.tr ? `[${c.tr}]` : "")).join("/")}`);
          }
        };
        await go(page, url);
        const count = await page.locator("main [data-slot=card].grid").count();
        o.count = count;
        for (let i = 0; i < count; i++) {
          const g = page.locator("main [data-slot=card].grid").nth(i);
          // a) scrolled to at reading speed
          const top = await g.evaluate((el) => el.getBoundingClientRect().top + scrollY);
          const y0 = await page.evaluate(() => scrollY);
          const gh = await g.evaluate((el) => el.getBoundingClientRect().height);
          const vh = page.viewportSize().height;
          const target = gh < vh - 80 ? top - (vh - gh) / 2 : top - 80;
          for (let y = y0; y < target; y += 120) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(16); }
          await page.evaluate((y) => scrollTo(0, y), target);
          await page.waitForTimeout(300);
          note(`a-read g${i}`, (await page.evaluate(gridState)).filter((s) => s.gi === i));
          if ((w === 1440 || w === 375) && flag === "on" && (url === "/compare/fullcalendar" || (scheme === "light" && w === 1440))) {
            await page.screenshot({ path: shot(`20-grid${url.replace(/\//g, "-")}-g${i}-in-view`, scheme, w) });
          }
          // b) fast: top of page, then straight there in one jump, read on the next frame
          await page.evaluate(() => scrollTo(0, 0));
          await page.waitForTimeout(80);
          await page.evaluate((y) => scrollTo(0, y), target);
          const fast = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
          void fast;
          note(`b-jump g${i}`, (await page.evaluate(gridState)).filter((s) => s.gi === i));
          // c) from below: End, then back up
          await page.keyboard.press("End");
          await page.waitForTimeout(120);
          await page.evaluate((y) => scrollTo(0, y), target);
          await page.waitForTimeout(120);
          note(`c-from-below g${i}`, (await page.evaluate(gridState)).filter((s) => s.gi === i));
          // d) wheel flick past it and back
          await page.mouse.move(200, 300);
          await page.mouse.wheel(0, 2400);
          await page.mouse.wheel(0, -2400);
          await page.waitForTimeout(350);
          await page.evaluate((y) => scrollTo(0, y), target);
          await page.waitForTimeout(100);
          note(`d-wheel g${i}`, (await page.evaluate(gridState)).filter((s) => s.gi === i));
        }
        if (count && url !== "/compare") {
          // e) reload with the scroll position restored
          const g = page.locator("main [data-slot=card].grid").first();
          await g.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await page.waitForTimeout(200);
          await page.reload({ waitUntil: "load", timeout: NAV });
          await page.waitForTimeout(900);
          o.reloadScrollY = await page.evaluate(() => Math.round(scrollY));
          note("e-reload-restored", await page.evaluate(gridState));
          // f) leave by a link, come back with history
          await page.locator("main a[href='/compare']").last().click();
          await page.waitForURL(/\/compare$/, { timeout: NAV }).catch(() => {});
          await page.waitForTimeout(600);
          await page.goBack({ waitUntil: "load", timeout: NAV }).catch(() => {});
          await page.waitForTimeout(900);
          o.backScrollY = await page.evaluate(() => Math.round(scrollY));
          note("f-history-back", await page.evaluate(gridState));
          await page.goForward({ waitUntil: "load", timeout: NAV }).catch(() => {});
          await page.waitForTimeout(700);
          note("g-history-forward(/compare)", await page.evaluate(gridState));
          // h) keyboard: tab through the page until focus is inside the section after the grid
          await page.goBack({ waitUntil: "load", timeout: NAV }).catch(() => {});
          await page.waitForTimeout(500);
          await page.evaluate(() => { location.hash = "#nowhere"; });
          await page.waitForTimeout(200);
          note("h-hash", await page.evaluate(gridState));
        }
        o.complete = true;
        } catch (e) {
          o.error = String(e).slice(0, 200);
        }
        save("grids", { bad, out });
      }
      await ctx.close();
    }
  }
  save("grids", { bad, out });
  console.log(`grids: ${bad.length} dim/shifted readings`);
}

/** COM-37: every word, both flags. */
async function copy() {
  const out = {};
  const OFFER = /(\$\s?\d+|€\s?\d+|\bfree\b|\bpaid\b|\bpay\b|\bprice[sd]?\b|\bpricing\b|\btiers?\b|\bpurchase[sd]?\b|\bbuy\b|\bbought\b|\bcost[s]?\b|\bcharge[sd]?\b|\bpremium\b|\binvoice\b|\bbudget\b|\bpaywall\b|\blicen[cs]e[sd]?\b|\bsubscription\b|\bcheckout\b|\bcommercial(ly)?\b)/i;
  for (const flag of ["on", "off"]) {
    const ctx = await makeContext({ flag, w: 1440 });
    const page = await ctx.newPage();
    watch(page, `copy ${flag}`);
    for (const url of ["/compare", ...SLUGS.map((s) => `/compare/${s}`), flag === "on" ? "/waitlist" : "/pricing", "/registry/token"]) {
      await go(page, url);
      const data = await page.evaluate(() => {
        const main = document.querySelector("main");
        const meta = (sel) => document.querySelector(sel)?.getAttribute("content") ?? null;
        const rows = [...main.querySelectorAll("table tbody tr")].map((tr) => {
          const cells = [...tr.children].map((c) => c.innerText.replace(/\s+/g, " ").trim());
          return cells;
        });
        const stats = Object.fromEntries([...main.querySelectorAll("section dl > div")].map((d) => [d.querySelector("dt")?.innerText.trim(), d.querySelector("dd")?.innerText.trim()]));
        const grids = [...main.querySelectorAll("[data-slot=card].grid")].map((g) => [...g.children].map((c) => c.innerText.replace(/\s+/g, " ").trim()));
        return {
          title: document.title,
          description: meta("meta[name=description]"),
          ogTitle: meta("meta[property='og:title']"),
          ogDescription: meta("meta[property='og:description']"),
          ogImage: meta("meta[property='og:image']"),
          ogImageAlt: meta("meta[property='og:image:alt']"),
          twDescription: meta("meta[name='twitter:description']"),
          jsonld: [...document.querySelectorAll("script[type='application/ld+json']")].map((s) => s.textContent),
          h1: main.querySelector("h1")?.innerText,
          text: main.innerText,
          header: document.querySelector("header")?.innerText.replace(/\s+/g, " "),
          footer: document.querySelector("footer")?.innerText.replace(/\s+/g, " "),
          rows,
          stats,
          grids,
          caption: main.querySelector("table caption")?.innerText ?? null,
          sectionLedes: [...main.querySelectorAll("section h2")].map((h) => `${h.innerText} :: ${(h.parentElement?.parentElement?.querySelector("p:not(.font-mono)")?.innerText ?? "").slice(0, 160)}`),
        };
      });
      const sentences = data.text.split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
      const hits = sentences.filter((s) => OFFER.test(s));
      const metaHits = [data.title, data.description, data.ogTitle, data.ogDescription, data.twDescription, ...data.jsonld].filter((s) => s && OFFER.test(s));
      const verdicts = data.rows.map((r) => r[r.length - 1]);
      out[`${flag} ${url}`] = {
        finalPath: new URL(page.url()).pathname,
        title: data.title,
        description: data.description,
        ogTitle: data.ogTitle,
        ogDescription: data.ogDescription,
        ogImage: data.ogImage,
        ogImageAlt: data.ogImageAlt,
        h1: data.h1,
        caption: data.caption,
        offerSentences: hits,
        metaOfferHits: metaHits.map((s) => s.slice(0, 300)),
        headerText: data.header,
        footerOffer: (data.footer ?? "").split(/(?<=[.!?])\s+|\s{2,}/).filter((s) => OFFER.test(s)).map((s) => s.slice(0, 160)),
        stats: data.stats,
        rowCount: data.rows.length,
        tableWins: verdicts.filter((v) => /kloq$/.test(v)).length,
        tableLosses: verdicts.filter((v) => /them$/.test(v)).length,
        tableEven: verdicts.filter((v) => /even$/.test(v)).length,
        rows: data.rows.map((r) => r.join(" | ").slice(0, 260)),
        gridSizes: data.grids.map((g) => g.length),
        indexCards: url === "/compare" ? data.grids[0] : undefined,
        sectionLedes: data.sectionLedes,
        text: data.text,
      };
      save("copy", out);
    }
    // the cards people see when a compare link is pasted somewhere
    for (const p of ["/compare/opengraph-image", ...SLUGS.map((s) => `/compare/${s}/opengraph-image`), "/waitlist/opengraph-image", "/pricing/opengraph-image"]) {
      const res = await ctx.request.get(BASE + p, { timeout: NAV }).catch((e) => ({ status: () => String(e).slice(0, 80), body: async () => null, headers: () => ({}) }));
      const body = typeof res.status() === "number" && res.status() === 200 ? await res.body() : null;
      out[`${flag} og ${p}`] = { status: res.status(), type: res.headers()["content-type"], bytes: body?.length };
      if (body) fs.writeFileSync(path.join(OUT, `verify-80-og${p.replace(/\//g, "-").replace("-opengraph-image", "")}-flag-${flag}--light-1200.png`), body);
    }
    await ctx.close();
  }
  save("copy", out);
}

/** COM-04: the RSVP row at the narrow end. */
async function rsvp() {
  const out = {};
  for (const scheme of ["light", "dark"]) {
    const ctx = await makeContext({ flag: "off", w: 430, h: 812, scheme, touch: true });
    const page = await ctx.newPage();
    watch(page, `rsvp ${scheme}`);
    await go(page, "/pricing");
    if (new URL(page.url()).pathname !== "/pricing") throw new Error("flag override failed");
    await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
    for (const w of [430, 390, 375, 360, 320]) {
      await page.setViewportSize({ width: w, height: w === 320 ? 568 : 812 });
      await page.waitForTimeout(400);
      out[`${scheme}-${w}`] = await page.evaluate(() => {
        const de = document.documentElement;
        const g = document.querySelector("[role=group][aria-labelledby=invite-rsvp]");
        const card = g.closest("[data-slot=invite] > div");
        const cs = getComputedStyle(card);
        const contentRight = card.getBoundingClientRect().right - parseFloat(cs.paddingRight);
        const contentLeft = card.getBoundingClientRect().left + parseFloat(cs.paddingLeft);
        return {
          vw: de.clientWidth,
          docScrollWidth: de.scrollWidth,
          gridCols: getComputedStyle(g).gridTemplateColumns,
          contentLeft: Math.round(contentLeft),
          contentRight: Math.round(contentRight),
          buttons: [...g.querySelectorAll("button")].map((b) => {
            const r = b.getBoundingClientRect();
            const [label, meta] = b.querySelectorAll("span");
            const mr = meta.getBoundingClientRect();
            const lr = label.getBoundingClientRect();
            const bs = getComputedStyle(b);
            return { text: b.innerText.replace(/\s+/g, " "), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), overhang: Math.round(r.right - contentRight), labelCut: label.scrollWidth > label.clientWidth, labelW: `${label.clientWidth}/${label.scrollWidth}`, metaCut: mr.right > r.right - parseFloat(bs.paddingRight) + 1 || meta.scrollWidth > meta.clientWidth + 1, gap: Math.round(mr.left - lr.right), font: bs.fontSize, metaFont: getComputedStyle(meta).fontSize };
          }),
          hint: (() => { const m = g.nextElementSibling; return m && { text: m.innerText, lines: Math.round(m.getBoundingClientRect().height / parseFloat(getComputedStyle(m).lineHeight)) }; })(),
        };
      });
      if ([320, 360, 375].includes(w)) await crop(page, shot("30-rsvp-pending", scheme, w), "[data-slot=invite] > div:last-child", 0);
    }
    // the outcome at 320
    await page.locator("[role=group][aria-labelledby=invite-rsvp] button").first().tap();
    await page.waitForTimeout(500);
    for (const w of [320, 375]) {
      await page.setViewportSize({ width: w, height: w === 320 ? 568 : 812 });
      await page.waitForTimeout(350);
      out[`${scheme}-${w}-accepted`] = await page.evaluate(() => {
        const de = document.documentElement;
        const o = document.querySelector("[data-slot=invite] > div:last-child [role=status]");
        const change = [...o.querySelectorAll("button")].find((b) => /change answer/.test(b.innerText));
        const cr = change.getBoundingClientRect();
        const hit = ["::before", "::after"].map((p) => { const s = getComputedStyle(change, p); return `${p} ${s.content} ${s.position} ${s.width}x${s.height}`; });
        const cta = o.querySelector("a[data-slot=button]");
        return { docScrollWidth: de.scrollWidth, vw: de.clientWidth, text: o.innerText.replace(/\s+/g, " ").slice(0, 200), cta: cta && { text: cta.innerText, href: cta.getAttribute("href"), tag: cta.tagName, h: Math.round(cta.getBoundingClientRect().height) }, change: { w: Math.round(cr.width), h: Math.round(cr.height), hit }, active: document.activeElement?.getAttribute("role") };
      });
      await crop(page, shot("31-rsvp-accepted", scheme, w), "[data-slot=invite] > div:last-child", 0);
    }
    await ctx.close();
    save("rsvp", out);
  }
}

/** COM-38: where each focused result lands relative to the sticky header. */
async function sticky() {
  const out = {};
  const measure = (page, sel) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const hd = document.querySelector("header").getBoundingClientRect();
      if (!el) return { missing: sel };
      const a = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        scrollY: Math.round(scrollY),
        vh: innerHeight,
        headerBottom: Math.round(hd.bottom),
        headerPosition: getComputedStyle(document.querySelector("header")).position,
        top: Math.round(a.top),
        bottom: Math.round(a.bottom),
        h: Math.round(a.height),
        underHeader: Math.max(0, Math.round(hd.bottom - a.top)),
        belowFold: Math.max(0, Math.round(a.bottom - innerHeight)),
        focused: document.activeElement === el,
        activeDesc: `${document.activeElement?.tagName}.${document.activeElement?.getAttribute("role") ?? ""}`,
        focusVisible: el.matches(":focus-visible"),
        outline: `${s.outlineStyle} ${s.outlineWidth}`,
        scrollMarginTop: s.scrollMarginTop,
        text: el.innerText.replace(/\s+/g, " ").slice(0, 60),
      };
    }, sel);

  for (const [w, h] of [[375, 667], [320, 568], [375, 812], [1440, 900]]) {
    const key = `${w}x${h}`;
    const o = (out[key] = {});
    // waitlist: success from the bottom of the form, and a failure
    for (const [label, reply] of [["waitlist-success", { status: 202, body: { ok: true } }], ["waitlist-fail-429", { status: 429, body: { error: "Too many requests — try again in a few minutes." } }], ["waitlist-success-redirect", { status: 202, body: { ok: true, message: "Thanks — pick a time and we'll walk you through the registry.", redirectUrl: "https://example.invalid/next" } }]]) {
      const ctx = await makeContext({ flag: "on", w, h, touch: w < 500 });
      const page = await ctx.newPage();
      watch(page, `sticky ${key} ${label}`);
      await go(page, "/waitlist");
      await hydrated(page, "main form");
      await page.route("**/api/waitlist", (r) => r.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) }));
      await page.locator("main form [name=name]").fill("Ada");
      await page.locator("main form [name=email]").fill("ada@example.invalid");
      await page.locator("main form button[type=submit]").scrollIntoViewIfNeeded();
      await page.locator("main form button[type=submit]").click();
      await page.locator("main [data-slot=alert]").first().waitFor({ timeout: 8000 });
      await page.waitForTimeout(600);
      o[label] = await measure(page, "main [data-slot=alert]");
      if (w < 500) await page.screenshot({ path: shot(`40-sticky-${label}-${h}`, "light", w) });
      // same thing, submitted with Enter from the email field with the page scrolled so the field is at the very top
      if (label === "waitlist-success") {
        await page.reload({ waitUntil: "load", timeout: NAV });
        await hydrated(page, "main form");
        await page.locator("main form [name=name]").fill("Ada");
        await page.locator("main form [name=email]").fill("ada@example.invalid");
        await page.evaluate(() => { const el = document.querySelector("main form [name=notes]"); scrollTo(0, el.getBoundingClientRect().top + scrollY - 70); });
        await page.locator("main form [name=email]").press("Enter").catch(() => {});
        await page.locator("main [data-slot=alert]").first().waitFor({ timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(600);
        o["waitlist-success-scrolled-deep"] = await measure(page, "main [data-slot=alert]");
        if (w < 500) await page.screenshot({ path: shot(`40-sticky-waitlist-success-deep-${h}`, "light", w) });
      }
      await ctx.close();
    }
    // RSVP: outcome and the way back
    {
      const ctx = await makeContext({ flag: "off", w, h, touch: w < 500 });
      const page = await ctx.newPage();
      watch(page, `sticky ${key} rsvp`);
      await go(page, "/pricing");
      await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
      const group = "[role=group][aria-labelledby=invite-rsvp]";
      const status = "[data-slot=invite] > div:last-child [role=status]";
      for (const [label, align] of [["btn-at-bottom", "end"], ["btn-under-header", "start"]]) {
        // put the third button where a thumb would have it
        await page.evaluate(({ group, align }) => {
          const b = document.querySelectorAll(`${group} button`)[2];
          const r = b.getBoundingClientRect();
          scrollTo(0, align === "end" ? r.bottom + scrollY - innerHeight + 8 : r.top + scrollY - 64);
        }, { group, align });
        await page.waitForTimeout(250);
        await page.locator(`${group} button`).nth(2).click();
        await page.waitForTimeout(500);
        o[`rsvp-declined ${label}`] = await measure(page, status);
        if (w < 500) await page.screenshot({ path: shot(`41-sticky-rsvp-declined-${label}-${h}`, "light", w) });
        await page.locator(`${status} button`, { hasText: "change answer" }).click();
        await page.waitForTimeout(500);
        o[`rsvp-change ${label}`] = await measure(page, group);
        if (w < 500) await page.screenshot({ path: shot(`41-sticky-rsvp-change-${label}-${h}`, "light", w) });
      }
      // first button, page scrolled so that the button is the first thing under the header
      await page.evaluate((group) => { const b = document.querySelector(`${group} button`); scrollTo(0, b.getBoundingClientRect().top + scrollY - 60); }, group);
      await page.waitForTimeout(250);
      await page.locator(`${group} button`).first().click();
      await page.waitForTimeout(500);
      o["rsvp-accepted btn-under-header"] = await measure(page, status);
      if (w < 500) await page.screenshot({ path: shot(`41-sticky-rsvp-accepted-${h}`, "light", w) });
      await ctx.close();
    }
    // token form: the action's redirect, stubbed
    {
      const ctx = await makeContext({ flag: "on", w, h, touch: w < 500 });
      const page = await ctx.newPage();
      watch(page, `sticky ${key} token`);
      await go(page, "/registry/token");
      await hydrated(page, "main form");
      await page.route("**/registry/**", async (r) => {
        if (r.request().method() === "GET") return r.continue();
        return r.fulfill({ status: 303, headers: { "x-action-redirect": "/registry/token?sent=1;push", "content-type": "text/plain" }, body: "" });
      });
      await page.locator("main form [name=email]").fill("ada@example.invalid");
      await page.locator("main form button[type=submit]").scrollIntoViewIfNeeded();
      await page.evaluate(() => { const b = document.querySelector("main form button[type=submit]"); scrollTo(0, b.getBoundingClientRect().top + scrollY - 64); });
      await page.waitForTimeout(200);
      await page.locator("main form button[type=submit]").click();
      await page.waitForURL(/sent=1/, { timeout: 60000 }).catch(() => (o.tokenRedirectFailed = true));
      await page.locator("main [data-slot=alert]").first().waitFor({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(900);
      o["token-sent"] = await measure(page, "main [data-slot=alert]");
      if (w < 500) await page.screenshot({ path: shot(`42-sticky-token-sent-${h}`, "light", w) });
      await ctx.close();
    }
    save("sticky", out);
  }
}

/** COM-39 / COM-21: the registry form's pending state, double submit, focus on the result. */
async function token() {
  const out = {};
  const formState = () => {
    const form = document.querySelector("main form");
    const el = document.activeElement;
    const describe = (n) => n && { tag: n.tagName, name: n.getAttribute("name"), slot: n.getAttribute("data-slot"), role: n.getAttribute("role"), text: n.tagName === "BODY" ? "" : n.innerText?.slice(0, 50) };
    const alerts = [...document.querySelectorAll("main [data-slot=alert]")].map((a) => ({ role: a.getAttribute("role"), text: a.innerText.replace(/\s+/g, " "), tabindex: a.getAttribute("tabindex"), variant: a.getAttribute("data-variant") }));
    if (!form) return { form: false, active: describe(el), alerts };
    const submit = form.querySelector("button[type=submit]");
    const input = form.querySelector("input");
    const sr = submit.getBoundingClientRect();
    const ir = (input.closest("[data-slot=input-control]") ?? input).getBoundingClientRect();
    const spinner = submit.querySelector("[data-slot=spinner], svg.animate-spin, [class*=animate-spin]");
    return {
      form: true,
      busy: form.getAttribute("aria-busy"),
      active: describe(el),
      alerts,
      input: { invalid: input.getAttribute("aria-invalid"), label: input.labels?.[0]?.innerText ?? (input.getAttribute("aria-labelledby") && document.getElementById(input.getAttribute("aria-labelledby"))?.innerText), disabled: input.disabled, w: Math.round(ir.width), h: Math.round(ir.height) },
      errors: [...form.querySelectorAll("[data-slot=field-error]")].map((e) => e.innerText),
      submit: { text: submit.innerText, disabled: submit.disabled, ariaDisabled: submit.getAttribute("aria-disabled"), loading: submit.getAttribute("data-loading"), spinner: Boolean(spinner), w: Math.round(sr.width), h: Math.round(sr.height), opacity: getComputedStyle(submit).opacity },
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  };
  for (const [w, scheme] of [[1440, "light"], [375, "dark"], [320, "light"]]) {
    const key = `${scheme}-${w}`;
    const o = (out[key] = {});
    const ctx = await makeContext({ flag: "on", w, h: w === 320 ? 568 : 812, scheme, touch: w < 500 });
    const page = await ctx.newPage();
    watch(page, `token ${key}`);
    await go(page, "/registry/token");
    await hydrated(page, "main form");
    const form = page.locator("main form");
    const email = form.locator("[name=email]");
    const submit = form.locator("button[type=submit]");
    o.empty = await page.evaluate(formState);
    await submit.click();
    await page.waitForTimeout(400);
    o.submitEmpty = await page.evaluate(formState);
    await email.fill("nope");
    await submit.click();
    await page.waitForTimeout(400);
    o.invalid = await page.evaluate(formState);
    await crop(page, shot("50-token-invalid", scheme, w), "main section", 0);

    let posts = 0;
    let release;
    const held = new Promise((r) => (release = r));
    await page.route("**/registry/**", async (r) => {
      if (r.request().method() === "GET") return r.continue();
      posts++;
      await held;
      return r.fulfill({ status: 303, headers: { "x-action-redirect": "/registry/token?sent=1;push", "content-type": "text/plain" }, body: "" });
    });
    await email.fill("ada@example.invalid");
    await submit.click();
    await page.waitForTimeout(900);
    o.pending = await page.evaluate(formState);
    await crop(page, shot("50-token-pending", scheme, w), "main section", 0);
    await submit.click({ force: true, timeout: 1500 }).catch(() => {});
    await email.press("Enter").catch(() => {});
    await page.waitForTimeout(500);
    o.postsWhilePending = posts;
    release();
    await page.waitForURL(/sent=1/, { timeout: 60000 }).catch(() => (o.redirectFailed = true));
    await page.waitForTimeout(1200);
    o.sent = { url: page.url().replace(BASE, ""), state: await page.evaluate(formState), ring: await page.evaluate(() => { const a = document.querySelector("main [data-slot=alert]"); if (!a) return null; const s = getComputedStyle(a); return { isActive: document.activeElement === a, focusVisible: a.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` }; }) };
    await crop(page, shot("50-token-sent", scheme, w), "main section", 0);

    for (const [label, url] of [["expired", "/registry/token?expired=1"], ["badkey", "/registry/token?k=not.a-key"], ["sent-direct", "/registry/token?sent=1"]]) {
      await go(page, url);
      await page.waitForTimeout(500);
      o[label] = await page.evaluate(formState);
    }

    // does a client component on this page keep its state when only the query string changes?
    // (it decides whether the Rotate confirm dialog is still open after the action's redirect to ?rotated=1)
    if (w === 1440) {
      await go(page, "/registry/token?expired=1");
      await hydrated(page, "main form");
      await page.locator("main form [name=email]").fill("typed-before-navigation@example.invalid");
      await page.evaluate(() => { document.querySelector("main form").dataset.probe = "same-dom-node"; });
      await page.evaluate(() => window.next.router.push("/registry/token?expired=1&rotated=1"));
      await page.waitForURL(/rotated=1/, { timeout: 60000 }).catch(() => (o.routerPushFailed = true));
      await page.waitForTimeout(1500);
      o.searchParamNavigationKeepsState = await page.evaluate(() => ({ url: location.pathname + location.search, inputValue: document.querySelector("main form [name=email]")?.value, sameFormNode: document.querySelector("main form")?.dataset.probe ?? null }));
    }
    await ctx.close();
    save("token", out);
  }
}

/** COM-41: who redirects where, and where every in-site link to either page ends up. */
async function redirects() {
  const out = {};
  for (const flag of ["on", "off"]) {
    const ctx = await makeContext({ flag, w: 1440 });
    const page = await ctx.newPage();
    watch(page, `redirects ${flag}`);
    const hops = [];
    page.on("response", (r) => { if (r.request().isNavigationRequest() && r.request().frame() === page.mainFrame()) hops.push(`${r.status()} ${new URL(r.url()).pathname}${new URL(r.url()).search}`); });
    for (const url of ["/waitlist", "/pricing", "/registry/welcome", "/registry/welcome?foo=1", "/waitlist?ref=x", "/pricing?ref=x#faq"]) {
      hops.length = 0;
      let err = null;
      await page.goto(BASE + url, { waitUntil: "load", timeout: NAV }).catch((e) => (err = String(e).slice(0, 160)));
      await page.waitForTimeout(600);
      out[`${flag} ${url}`] = { hops: hops.slice(), final: page.url().replace(BASE, ""), h1: await page.evaluate(() => document.querySelector("h1")?.innerText).catch(() => null), error: err };
    }
    // client-side: click a Link to the page that redirects
    const linkPages = ["/", "/compare", "/compare/fullcalendar", "/docs", "/docs/installation", "/tools", "/demo", "/source-license", flag === "on" ? "/waitlist" : "/pricing", "/registry/token"];
    const links = {};
    for (const p of linkPages) {
      try {
        await go(page, p);
        links[p] = await page.evaluate(() => {
          const where = (el) => (el.closest("main") ? "main" : el.closest("header") ? "header" : el.closest("footer") ? "footer" : "other");
          return [...document.querySelectorAll("a[href]")].filter((a) => /^\/(pricing|waitlist|api\/checkout|registry)/.test(a.getAttribute("href"))).map((a) => `${where(a)}: '${(a.innerText || a.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40)}' -> ${a.getAttribute("href")}${a.offsetParent === null ? " (hidden)" : ""}`);
        });
      } catch (e) {
        links[p] = [`ERROR ${String(e).slice(0, 120)}`];
      }
    }
    out[`${flag} links`] = links;
    // soft navigation into the redirecting page
    await go(page, "/compare");
    hops.length = 0;
    const target = flag === "on" ? "/pricing" : "/waitlist";
    await page.evaluate((t) => window.next.router.push(t), target);
    await page.waitForTimeout(4000);
    out[`${flag} soft ${target}`] = { final: page.url().replace(BASE, ""), h1: await page.evaluate(() => document.querySelector("h1")?.innerText) };
    await ctx.close();
    save("redirects", out);
  }
}

const tableProbe = () => {
  const de = document.documentElement;
  const t = document.querySelector("main table");
  if (!t) return null;
  const card = t.closest("[data-slot=card]");
  const cont = t.closest("[data-slot=table-container]");
  const cardR = card.getBoundingClientRect();
  const rect = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const thead = t.querySelector("thead");
  const ths = [...t.querySelectorAll("thead th")];
  const rows = [...t.querySelectorAll("tbody tr")];
  const clipped = [];
  const outside = [];
  const overlaps = [];
  for (const [i, tr] of rows.entries()) {
    const cells = [...tr.children];
    for (const c of cells) {
      if (c.scrollWidth > c.clientWidth + 1) clipped.push(`row ${i}: ${c.innerText.slice(0, 30)} (${c.scrollWidth}>${c.clientWidth})`);
      const r = c.getBoundingClientRect();
      if (r.width && (r.right > cardR.right + 1 || r.left < cardR.left - 1)) outside.push(`row ${i}: ${c.innerText.slice(0, 30)}`);
    }
    const label = cells[0].querySelector("span") ?? cells[0];
    const range = document.createRange();
    range.selectNodeContents(label);
    const verdict = cells[cells.length - 1].querySelector("span");
    if (verdict && cells.length === 4) {
      const v = verdict.getBoundingClientRect();
      for (const lr of range.getClientRects()) {
        if (lr.right > v.left - 4 && lr.left < v.right && lr.bottom > v.top && lr.top < v.bottom) { overlaps.push(`row ${i} '${label.innerText.slice(0, 30)}' label right ${Math.round(lr.right)} vs verdict left ${Math.round(v.left)}`); break; }
      }
    }
  }
  const first = rows[0];
  const classOf = (el) => el && String(el.className);
  return {
    vw: de.clientWidth,
    docOverflow: de.scrollWidth > de.clientWidth + 1,
    variant: cont?.getAttribute("data-variant"),
    containerScrolls: cont ? cont.scrollWidth > cont.clientWidth + 1 : null,
    containerTabindex: cont?.getAttribute("tabindex") ?? null,
    containerOverflowX: cont && getComputedStyle(cont).overflowX,
    tableLayout: getComputedStyle(t).tableLayout,
    tableRole: t.getAttribute("role"),
    theadPosition: thead && getComputedStyle(thead).position,
    theadClip: thead && getComputedStyle(thead).clip,
    colWidths: ths.map((th) => Math.round(th.getBoundingClientRect().width)),
    headPad: ths[0] && getComputedStyle(ths[0]).padding,
    headFont: ths[1] && `${getComputedStyle(ths[1]).fontSize}/${getComputedStyle(ths[1]).fontWeight} ${getComputedStyle(ths[1]).color}`,
    rowDisplay: first && getComputedStyle(first).display,
    rowHoverClass: first && /hover:bg/.test(classOf(first)),
    firstRow: first && [...first.children].map((c) => ({ tag: c.tagName.toLowerCase(), role: c.getAttribute("role"), display: getComputedStyle(c).display, position: getComputedStyle(c).position, pad: getComputedStyle(c).padding, lh: getComputedStyle(c).lineHeight, va: getComputedStyle(c).verticalAlign, ws: getComputedStyle(c).whiteSpace, ...rect(c) })),
    rowHeights: rows.map((r) => Math.round(r.getBoundingClientRect().height)),
    lastRowBorder: rows.length && getComputedStyle(rows[rows.length - 1]).borderBottomWidth,
    caption: t.querySelector("caption")?.innerText,
    captionCls: classOf(t.querySelector("caption")),
    cardPadding: getComputedStyle(card).padding,
    cardTextLeftInset: first && Math.round(first.children[0].getBoundingClientRect().left + parseFloat(getComputedStyle(first.children[0]).paddingLeft) - cardR.left),
    clipped,
    outside,
    overlaps,
  };
};

async function table() {
  const out = {};
  const ctx = await makeContext({ flag: "on" });
  const page = await ctx.newPage();
  watch(page, "table");
  for (const slug of SLUGS) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await go(page, `/compare/${slug}`);
    out[slug] = { widths: {} };
    for (const w of [1440, 1024, 768, 767, 430, 375, 360, 320]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(350);
      out[slug].widths[w] = await page.evaluate(tableProbe);
      if ([320, 375, 767, 768, 1440].includes(w)) await crop(page, shot(`60-table-${slug}`, "light", w), "main table");
      if (w === 1440 || w === 375) out[slug][`aria${w}`] = (await page.locator("main table").ariaSnapshot()).split("\n").slice(0, 22);
    }
    if (slug === "fullcalendar") {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Accessibility.enable");
      const { nodes } = await cdp.send("Accessibility.getFullAXTree");
      const roles = {};
      for (const n of nodes) { const r = n.role?.value; if (["table", "grid", "row", "cell", "gridcell", "columnheader", "rowheader", "rowgroup", "caption", "LayoutTable", "LayoutTableRow", "LayoutTableCell"].includes(r)) roles[r] = (roles[r] ?? 0) + 1; }
      out[slug].axRoles320 = roles;
      out[slug].axTable320 = nodes.filter((n) => n.role?.value === "table").map((n) => n.name?.value);
    }
    save("table", out);
  }
  await ctx.close();
  // the pricing table, selling mode
  const off = await makeContext({ flag: "off" });
  const pp = await off.newPage();
  watch(pp, "table pricing");
  await go(pp, "/pricing");
  out.pricing = { widths: {} };
  for (const w of [1440, 768, 639, 375, 320]) {
    await pp.setViewportSize({ width: w, height: 900 });
    await pp.waitForTimeout(350);
    out.pricing.widths[w] = await pp.evaluate(tableProbe);
    if ([320, 375, 1440].includes(w)) await crop(pp, shot("61-table-pricing", "light", w), "main table");
    if (w === 1440 || w === 375) out.pricing[`aria${w}`] = (await pp.locator("main table").ariaSnapshot()).split("\n").slice(0, 14);
  }
  await off.close();
  // dark, phone
  for (const [slug, w] of [["react-big-calendar", 320], ["schedule-x", 375]]) {
    const d = await makeContext({ flag: "on", scheme: "dark", w, h: 812, touch: true });
    const dp = await d.newPage();
    watch(dp, "table dark");
    await go(dp, `/compare/${slug}`);
    await crop(dp, shot(`60-table-${slug}`, "dark", w), "main table");
    out[`dark ${slug} ${w}`] = await dp.evaluate(tableProbe);
    await d.close();
  }
  save("table", out);
}

/* ---------- COM-36: every way to change the invite ---------- */

const inviteState = () => {
  const box = document.querySelector("[data-slot=invite-calendar]");
  const evs = [...box.querySelectorAll("[data-cal-event]")];
  const b = box.getBoundingClientRect();
  const live = [...document.querySelectorAll("[aria-live], [role=status], [role=alert]")].filter((n) => !n.closest("[data-slot=invite] > div:last-child")).map((n) => n.textContent.trim()).filter(Boolean);
  const toasts = [...document.querySelectorAll("[data-slot*=toast], [data-sonner-toast], [role=alertdialog], [data-craft=undo], [data-slot=undo]")].map((n) => n.innerText.replace(/\s+/g, " ").slice(0, 120));
  const card = document.querySelector("[data-slot=invite] > div:last-child");
  return {
    events: evs.map((e) => { const r = e.getBoundingClientRect(); return { id: e.getAttribute("data-cal-event"), l: Math.round(r.left - b.left), t: Math.round(r.top - b.top), w: Math.round(r.width), h: Math.round(r.height), text: e.innerText.replace(/\s+/g, " ").slice(0, 90), selected: e.getAttribute("aria-selected") ?? e.getAttribute("data-selected"), label: e.getAttribute("aria-label")?.slice(0, 90) }; }),
    live,
    toasts,
    guests: card.querySelector("dl")?.innerText.replace(/\s+/g, " ").match(/You · \w+/)?.[0],
    cardState: card.querySelector("[role=status]") ? `outcome: ${card.querySelector("[role=status] p").innerText}` : "pending",
    dialog: (() => { const d = document.querySelector("[role=dialog]"); return d ? d.innerText.replace(/\s+/g, " ").slice(0, 200) : null; })(),
    menu: (() => { const m = document.querySelector("[role=menu]"); return m ? [...m.querySelectorAll("[role^=menuitem]")].map((i) => `${i.innerText.replace(/\s+/g, " ").trim()}${i.getAttribute("aria-disabled") === "true" || i.hasAttribute("data-disabled") ? " (disabled)" : ""}`) : null; })(),
    active: `${document.activeElement?.tagName}${document.activeElement?.getAttribute("data-cal-event") ? `[event ${document.activeElement.getAttribute("data-cal-event")}]` : ""} ${(document.activeElement?.getAttribute("aria-label") ?? "").slice(0, 50)}`,
  };
};

async function invite() {
  const out = process.env.INVITE && fs.existsSync(path.join(OUT, "verify-invite.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "verify-invite.json"), "utf8")) : {};
  const MOD = process.platform === "darwin" ? "Meta" : "Control";
  const IMOTION = process.env.IMOTION ?? "reduce";
  const sfx = IMOTION === "reduce" ? "" : "-motion";
  const fresh = async (w = 1440, scheme = "light", touch = false) => {
    const ctx = await makeContext({ flag: "off", w, h: w < 500 ? 812 : 900, scheme, touch, motion: IMOTION });
    const page = await ctx.newPage();
    watch(page, `invite ${w}`);
    await go(page, "/pricing");
    if (new URL(page.url()).pathname !== "/pricing") throw new Error("flag override failed");
    await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
    await page.evaluate(() => document.querySelector("[data-slot=invite]").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(700);
    // record everything the live regions ever say
    await page.evaluate(() => {
      window.__said = [];
      const seen = new WeakMap();
      const scan = () => { for (const n of document.querySelectorAll("[aria-live], [role=status], [role=alert]")) { if (n.closest("[data-slot=invite] > div:last-child")) continue; const t = n.textContent.trim(); if (t && seen.get(n) !== t) { seen.set(n, t); window.__said.push(t.slice(0, 140)); } else if (!t) seen.delete(n); } };
      new MutationObserver(scan).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    return { ctx, page };
  };
  const ev = (page) => page.locator("[data-slot=invite-calendar] [data-cal-event='kloq-source'], [data-slot=invite-calendar] [data-cal-event]").first();
  const snap = async (page, label, o) => { o[label] = await page.evaluate(inviteState); o[label].said = await page.evaluate(() => window.__said.splice(0)); };

  // 1. the panel
  if (!process.env.INVITE || process.env.INVITE.includes("panel")) {
    const { ctx, page } = await fresh();
    const o = (out.panel = {});
    await snap(page, "0-initial", o);
    await ev(page).click();
    await page.waitForTimeout(900);
    o.panelControls = await page.evaluate(() => { const d = document.querySelector("[role=dialog]"); return d ? [...d.querySelectorAll("button, a[href], input, textarea, [role=combobox], [role=switch], [role=radio], [role=checkbox]")].map((b) => `${b.tagName.toLowerCase()}:${(b.getAttribute("aria-label") || b.innerText || b.getAttribute("placeholder") || b.getAttribute("name") || "").trim().replace(/\s+/g, " ").slice(0, 50)}${b.disabled ? " (disabled)" : ""}${b.readOnly ? " (readonly)" : ""}${b.getAttribute("href") ? ` -> ${b.getAttribute("href")}` : ""}`) : null; });
    await page.screenshot({ path: shot("70-invite-panel-open", "light", 1440) });
    // edit the title in the panel
    const title = page.locator("[role=dialog] input, [role=dialog] textarea, [role=dialog] [contenteditable=true]").first();
    if (await title.count()) {
      const before = await title.inputValue().catch(() => title.innerText());
      await title.click();
      await page.keyboard.press(`${MOD}+a`);
      await page.keyboard.type("Renamed by a visitor");
      await page.keyboard.press("Tab");
      await page.waitForTimeout(600);
      o.titleEdit = { before, fieldAfter: await title.inputValue().catch(() => title.innerText().catch(() => null)), eventText: await ev(page).innerText().catch(() => null), cardTitle: await page.locator("[data-slot=invite] h2").innerText() };
      await snap(page, "1-after-title-edit", o);
      await page.screenshot({ path: shot("70-invite-panel-title-edited", "light", 1440) });
    } else o.titleEdit = "no editable title field";
    // remove "You"
    const removeYou = page.locator("[role=dialog] button[aria-label*='Remove You' i]").first();
    if (await removeYou.count()) {
      await removeYou.click();
      await page.waitForTimeout(600);
      await snap(page, "2-after-remove-you", o);
      o["2-after-remove-you"].panelGuests = await page.evaluate(() => document.querySelector("[role=dialog]")?.innerText.replace(/\s+/g, " ").match(/(Guests?|Attendees?)[^]*?(?=Delete|$)/i)?.[0].slice(0, 160) ?? null);
    } else o.removeYou = "no Remove You control";
    // delete
    const del = page.locator("[role=dialog] button[aria-label*='elete' i], [role=dialog] button:has-text('Delete')").first();
    o.deleteButton = (await del.count()) ? await del.evaluate((b) => ({ label: b.getAttribute("aria-label") || b.innerText, disabled: b.disabled })) : null;
    if (await del.count()) {
      await del.click();
      await page.waitForTimeout(900);
      await snap(page, "3-after-panel-delete", o);
      await page.screenshot({ path: shot("70-invite-after-panel-delete", "light", 1440) });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await snap(page, "4-after-escape", o);
      // undo: what does it think it is undoing?
      await page.locator("[data-slot=invite-calendar]").click({ position: { x: 30, y: 200 } }).catch(() => {});
      await page.keyboard.press("Escape");
      await page.keyboard.press(`${MOD}+z`);
      await page.waitForTimeout(600);
      await snap(page, "5-after-undo", o);
      await page.keyboard.press(`${MOD}+Shift+z`);
      await page.waitForTimeout(600);
      await snap(page, "6-after-redo", o);
    }
    // the card still answers
    await page.locator("[role=group][aria-labelledby=invite-rsvp] button").first().click({ timeout: 5000 }).catch((e) => (o.yesClickError = String(e).slice(0, 160)));
    await page.waitForTimeout(600);
    await snap(page, "7-yes-after-all-that", o);
    await ctx.close();
    save("invite", out);
  }

  // 2. the panel's RSVP control and the join link
  if (!process.env.INVITE || process.env.INVITE.includes("panel")) {
    const { ctx, page } = await fresh();
    const o = (out.panelRsvp = {});
    await ev(page).click();
    await page.waitForTimeout(900);
    const dlg = page.locator("[role=dialog]").first();
    o.rsvpControls = await dlg.locator("button, [role=radio]").evaluateAll((bs) => bs.map((b) => `${b.getAttribute("role") ?? "button"}:${(b.getAttribute("aria-label") || b.innerText).trim().replace(/\s+/g, " ").slice(0, 40)}:${b.getAttribute("aria-pressed") ?? b.getAttribute("aria-checked") ?? ""}`));
    for (const name of ["Yes", "Maybe", "No"]) {
      const b = dlg.locator(`button:text-is("${name}"), [role=radio]:text-is("${name}")`).first();
      if (!(await b.count())) { o[`rsvp-${name}`] = "no control"; continue; }
      await b.click();
      await page.waitForTimeout(600);
      await snap(page, `rsvp-${name}`, o);
    }
    await page.screenshot({ path: shot("71-invite-panel-rsvp-no", "light", 1440) });
    o.joinLinks = await dlg.locator("a[href]").evaluateAll((as) => as.map((a) => `${a.innerText.trim()} -> ${a.getAttribute("href")} target=${a.getAttribute("target")}`));
    await ctx.close();
    save("invite", out);
  }

  // 3. keyboard on the selected event
  if (!process.env.INVITE || process.env.INVITE.includes("keyboard")) {
    const { ctx, page } = await fresh();
    const o = (out.keyboard = {});
    const select = async () => { await page.keyboard.press("Escape"); await ev(page).focus(); await page.waitForTimeout(150); };
    await select();
    await snap(page, "0-focused", o);
    for (const [label, keys] of [["Delete", ["Delete"]], ["Backspace", ["Backspace"]], ["Alt+ArrowDown", ["Alt+ArrowDown"]], ["Alt+ArrowRight", ["Alt+ArrowRight"]], ["Alt+Shift+ArrowDown", ["Alt+Shift+ArrowDown"]], [`${MOD}+x`, [`${MOD}+x`]], [`${MOD}+d`, [`${MOD}+d`]], [`${MOD}+c ${MOD}+v`, [`${MOD}+c`, `${MOD}+v`]], [`${MOD}+z`, [`${MOD}+z`]], [`${MOD}+Shift+z`, [`${MOD}+Shift+z`]]]) {
      await select();
      // the event may have focus but not selection: Space/Enter-free selection via click on the block edge
      await ev(page).click({ position: { x: 6, y: 4 } }).catch(() => {});
      await page.waitForTimeout(500);
      // a click opens the panel; close it but keep the selection if the calendar keeps one
      if (await page.locator("[role=dialog]").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
      await ev(page).focus().catch(() => {});
      for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(250); }
      await page.waitForTimeout(700);
      await snap(page, label, o);
      if (["Delete", "Alt+ArrowDown", `${MOD}+d`, `${MOD}+x`].includes(label)) await crop(page, shot(`72-invite-kbd-${label.replace(/[^a-z]/gi, "")}`, "light", 1440), "[data-slot=invite]", 0);
    }
    await ctx.close();
    save("invite", out);
  }

  // 4. pointer: drag, resize, context menu
  if (!process.env.INVITE || process.env.INVITE.includes("pointer")) {
    const { ctx, page } = await fresh();
    const o = (out[`pointer${sfx}`] = {});
    const closePanel = async () => { if (await page.locator("[role=dialog]").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(400); } };
    const blockText = () => page.evaluate(() => [...document.querySelectorAll("[data-slot=invite-calendar] [data-cal-event]")].map((e) => ({ id: e.getAttribute("data-cal-event").slice(0, 12), text: e.innerText.replace(/\s+/g, " "), label: e.getAttribute("aria-label"), top: Math.round(e.getBoundingClientRect().top), h: Math.round(e.getBoundingClientRect().height), style: e.getAttribute("style")?.slice(0, 160) })));
    await snap(page, "0-initial", o);
    o.blockInitial = await blockText();
    const box = await ev(page).boundingBox();
    // drag down a little over an hour
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + i * 8); await page.waitForTimeout(16); }
    await page.waitForTimeout(150);
    o.midDrag = await blockText();
    await page.screenshot({ path: shot(`73-invite-mid-drag${sfx}`, "light", 1440) });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await snap(page, "1-after-drag", o);
    o.blockAfterDrag = await blockText();
    await crop(page, shot(`73-invite-after-drag${sfx}`, "light", 1440), "[data-slot=invite]", 0);
    await page.waitForTimeout(3000);
    o.blockAfterDrag3s = await blockText();
    await closePanel();
    save("invite", out);
    // resize from the bottom edge
    const b2 = await ev(page).boundingBox();
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height - 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) { await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height - 2 + i * 8); await page.waitForTimeout(16); }
    await page.waitForTimeout(150);
    o.midResize = await blockText();
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await snap(page, "2-after-resize", o);
    o.blockAfterResize = await blockText();
    await crop(page, shot(`73-invite-after-resize${sfx}`, "light", 1440), "[data-slot=invite]", 0);
    await closePanel();
    save("invite", out);
    // drag to another day
    const b3 = await ev(page).boundingBox();
    await page.mouse.move(b3.x + b3.width / 2, b3.y + b3.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(b3.x + b3.width / 2 + i * 25, b3.y + b3.height / 2); await page.waitForTimeout(16); }
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await snap(page, "3-after-drag-to-next-day", o);
    o.blockAfterDayDrag = await blockText();
    await closePanel();
    save("invite", out);
    // does opening the panel now show the truth?
    await ev(page).click({ timeout: 5000, force: true }).catch((e) => (o.clickAfterDragError = String(e).slice(0, 200)));
    await page.waitForTimeout(900);
    o.panelAfterDrags = await page.evaluate(() => document.querySelector("[role=dialog]")?.innerText.replace(/\s+/g, " ").slice(0, 120) ?? null);
    await closePanel();
    o.blockAfterPanel = await blockText();
    // context menu
    await ev(page).click({ button: "right", timeout: 5000, force: true }).catch((e) => (o.rightClickError = String(e).slice(0, 200)));
    await page.waitForTimeout(600);
    await snap(page, "4-context-menu", o);
    await page.screenshot({ path: shot(`74-invite-context-menu${sfx}`, "light", 1440) });
    save("invite", out);
    o.contextResults = {};
    for (const name of ["Delete", "Duplicate", "Cut"]) {
      if (!(await page.locator("[role=menu]").count())) { await ev(page).click({ button: "right", timeout: 5000, force: true }).catch(() => {}); await page.waitForTimeout(500); }
      const item = page.locator("[role=menu] [role^=menuitem]", { hasText: new RegExp(`^\\s*${name}`) }).first();
      if (!(await item.count())) { o.contextResults[name] = "no such item"; await page.keyboard.press("Escape"); continue; }
      await item.click({ timeout: 5000 }).catch((e) => (o[`ctx-${name}-error`] = String(e).slice(0, 160)));
      await page.waitForTimeout(900);
      o.contextResults[name] = await page.evaluate(inviteState);
      o.contextResults[name].said = await page.evaluate(() => window.__said.splice(0));
      await closePanel();
      save("invite", out);
    }
    await page.keyboard.press("Escape");
    await crop(page, shot(`74-invite-after-context-actions${sfx}`, "light", 1440), "[data-slot=invite]", 0);
    await ctx.close();
    save("invite", out);
  }

  // 5. the command palette
  if (!process.env.INVITE || process.env.INVITE.includes("palette")) {
    const { ctx, page } = await fresh();
    const o = (out[`palette${sfx}`] = {});
    await ev(page).focus();
    await ev(page).click({ position: { x: 6, y: 4 } });
    await page.waitForTimeout(500);
    if (await page.locator("[role=dialog]").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
    await ev(page).focus();
    await page.keyboard.press(`${MOD}+k`);
    await page.waitForTimeout(800);
    o.open = await page.evaluate(() => { const d = document.querySelector("[role=dialog], [cmdk-root], [data-slot=command]"); return d ? { text: d.innerText.replace(/\s+/g, " ").slice(0, 500), options: [...document.querySelectorAll("[role=option]")].map((x) => x.innerText.replace(/\s+/g, " ").trim().slice(0, 50)) } : null; });
    await page.screenshot({ path: shot(`75-invite-palette${sfx}`, "light", 1440) });
    for (const q of ["delete", "duplicate", "move"]) {
      if (!(await ev(page).count())) { o[`before ${q}`] = "invite not on screen"; await page.locator("[data-slot=invite-calendar] button", { hasText: "Today" }).click().catch(() => {}); await page.waitForTimeout(700); }
      if (!(await page.locator("[role=option], [role=combobox], input[cmdk-input]").count())) { await ev(page).focus({ timeout: 5000 }).catch(() => {}); await page.keyboard.press(`${MOD}+k`); await page.waitForTimeout(600); }
      await page.keyboard.press(`${MOD}+a`);
      await page.keyboard.type(q);
      await page.waitForTimeout(500);
      const opts = await page.locator("[role=option]").evaluateAll((os) => os.map((x) => x.innerText.replace(/\s+/g, " ").trim().slice(0, 60)));
      o[`query ${q}`] = { options: opts };
      if (opts.length && new RegExp(q, "i").test(opts[0])) {
        await page.keyboard.press("Enter");
        await page.waitForTimeout(900);
        if (q === "move") { await page.keyboard.type("tomorrow 9am"); await page.waitForTimeout(400); await page.keyboard.press("Enter"); await page.waitForTimeout(900); }
        o[`query ${q}`].after = await page.evaluate(inviteState);
        o[`query ${q}`].range = await page.evaluate(() => [...document.querySelectorAll("[data-slot=invite-calendar] [role=columnheader], [data-slot=invite-calendar] [data-day-header]")].map((h) => h.innerText.replace(/\s+/g, " ")).slice(0, 4));
        o[`query ${q}`].after.said = await page.evaluate(() => window.__said.splice(0));
        await page.screenshot({ path: shot(`75-invite-palette-${q}-after${sfx}`, "light", 1440) });
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await page.keyboard.press("Escape");
    }
    await page.locator("[role=group][aria-labelledby=invite-rsvp] button").first().click({ timeout: 5000 }).catch((e) => (o.yesClickError = String(e).slice(0, 160)));
    await page.waitForTimeout(500);
    await snap(page, "yes-after", o);
    await ctx.close();
    save("invite", out);
  }

  // 6. phone, touch: the panel as a sheet
  if (!process.env.INVITE || process.env.INVITE.includes("phone")) {
    const { ctx, page } = await fresh(375, "dark", true);
    const o = (out[`phone${sfx}`] = {});
    await ev(page).tap();
    await page.waitForTimeout(1000);
    await snap(page, "0-panel", o);
    await page.screenshot({ path: shot(`76-invite-panel${sfx}`, "dark", 375) });
    const del = page.locator("[role=dialog] button[aria-label*='elete' i], [role=dialog] button:has-text('Delete')").first();
    if (await del.count()) { await del.tap(); await page.waitForTimeout(900); await snap(page, "1-after-delete", o); await page.screenshot({ path: shot(`76-invite-after-delete${sfx}`, "dark", 375) }); }
    await page.keyboard.press("Escape");
    await ctx.close();
    save("invite", out);
  }
  out.blocked = blocked.slice();
  save("invite", out);
}

/** Without JavaScript: nothing a Reveal wraps may be hidden. */
async function nojs() {
  const out = {};
  for (const [url, flag] of [["/compare/fullcalendar", "on"], ["/compare", "on"], ["/waitlist", "on"], ["/pricing", "off"]]) {
    const ctx = await makeContext({ flag, w: 1440, js: false });
    const page = await ctx.newPage();
    await page.goto(BASE + url, { waitUntil: "load", timeout: NAV });
    await page.waitForTimeout(500);
    out[url] = await page.evaluate(() => ({ reveals: document.querySelectorAll(".landing-reveal").length, h1: document.querySelector("h1")?.innerText, path: location.pathname, formControls: document.querySelectorAll("main form input, main form textarea, main form button").length }));
    await ctx.close();
  }
  save("nojs", out);
}

/** Follow-ups: soft navigation into each redirect, what survives a server action's redirect, the frame against the live calendar. */
async function extra() {
  const out = process.env.EXTRA && fs.existsSync(path.join(OUT, "verify-extra.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "verify-extra.json"), "utf8")) : {};
  const want = (k) => !process.env.EXTRA || process.env.EXTRA.includes(k);
  // a) selling: a docs link still says /waitlist; follow it the way a reader does
  if (want("a")) {
    const ctx = await makeContext({ flag: "off", w: 1440 });
    const page = await ctx.newPage();
    watch(page, "extra soft off");
    await go(page, "/docs/installation");
    await hydrated(page, "main a[href='/waitlist']");
    await page.waitForTimeout(1500);
    const link = page.locator("main a[href='/waitlist']").first();
    out.softOff = { linkText: await link.innerText().catch(() => null), sentence: await link.evaluate((a) => a.closest("p")?.innerText.slice(0, 200)).catch(() => null) };
    await link.click({ timeout: 10000 }).catch((e) => (out.softOff.clickError = String(e).slice(0, 160)));
    await page.waitForURL(/\/pricing$/, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    out.softOff.final = page.url().replace(BASE, "");
    out.softOff.h1 = await page.evaluate(() => document.querySelector("h1")?.innerText);
    await page.goBack({ waitUntil: "load", timeout: NAV }).catch(() => {});
    await page.waitForTimeout(1500);
    out.softOff.afterBack = page.url().replace(BASE, "");
    await ctx.close();
  }
  // b) waitlist open: a soft navigation to /pricing
  if (want("b")) {
    const ctx = await makeContext({ flag: "on", w: 1440 });
    const page = await ctx.newPage();
    watch(page, "extra soft on");
    await go(page, "/compare");
    await hydrated(page, "header a");
    await page.waitForTimeout(2500);
    // a real <a> the router owns: rewrite the footer's waitlist link and click it
    await page.evaluate(() => { const a = [...document.querySelectorAll("footer a")].find((x) => x.getAttribute("href") === "/waitlist"); a.setAttribute("href", "/pricing"); a.id = "probe-link"; });
    await page.locator("#probe-link").click({ timeout: 10000 }).catch((e) => (out.softOnClickError = String(e).slice(0, 160)));
    await page.waitForURL(/\/waitlist$/, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    out.softOn = { final: page.url().replace(BASE, ""), h1: await page.evaluate(() => document.querySelector("h1")?.innerText) };
    await page.goBack({ waitUntil: "load", timeout: NAV }).catch(() => {});
    await page.waitForTimeout(1500);
    out.softOn.afterBack = page.url().replace(BASE, "");
    await ctx.close();
  }
  save("extra", out);
  // c) what a server action's redirect to the same route with a new query string keeps mounted.
  // NB: a stubbed redirect carries no Flight data, so the router falls back to a hard navigation here
  // (server-action-reducer.js: "The server redirected, but did not send any Flight data"); the real action does not.
  if (want("c")) {
    const ctx = await makeContext({ flag: "on", w: 1440 });
    const page = await ctx.newPage();
    watch(page, "extra action-redirect");
    await go(page, "/registry/token?expired=1");
    await hydrated(page, "main form");
    await page.route("**/registry/**", async (r) => {
      if (r.request().method() === "GET") return r.continue();
      return r.fulfill({ status: 303, headers: { "x-action-redirect": "/registry/token?expired=1&rotated=1;push", "content-type": "text/plain" }, body: "" });
    });
    await page.evaluate(() => {
      document.querySelector("main form").dataset.probe = "form-node";
      document.querySelector("main form input[name=email]").dataset.probe = "input-node";
      document.querySelector("main section").dataset.probe = "section-node";
      window.__reactStateProbe = document.querySelector("main form input[name=email]");
    });
    await page.locator("main form [name=email]").fill("ada@example.invalid");
    await page.locator("main form button[type=submit]").click();
    await page.waitForURL(/rotated=1/, { timeout: 60000 }).catch(() => (out.actionRedirectFailed = true));
    await page.waitForTimeout(1500);
    out.actionRedirectKeepsClientState = await page.evaluate(() => ({
      url: location.pathname + location.search,
      formNode: document.querySelector("main form")?.dataset.probe ?? null,
      inputNode: document.querySelector("main form input[name=email]")?.dataset.probe ?? null,
      sameInputElement: window.__reactStateProbe === document.querySelector("main form input[name=email]"),
      inputValue: document.querySelector("main form input[name=email]")?.value,
      sectionNode: document.querySelector("main section")?.dataset.probe ?? null,
      pending: document.querySelector("main form")?.getAttribute("aria-busy"),
    }));
    await ctx.close();
  }
  save("extra", out);
  // d) the frame the server paints against the calendar that replaces it
  for (const w of want("d") ? [375, 1440] : []) {
    const nojs = await makeContext({ flag: "off", w, h: 900, js: false });
    const np = await nojs.newPage();
    await np.goto(BASE + "/pricing", { waitUntil: "load", timeout: NAV });
    await np.waitForTimeout(500);
    const frame = await np.evaluate(() => { const b = document.querySelector("[data-slot=invite-calendar]"); return { text: b.innerText.replace(/\s+/g, " ").slice(0, 200), h: Math.round(b.getBoundingClientRect().height) }; });
    await crop(np, shot("90-invite-frame-nojs", "light", w), "[data-slot=invite-calendar]", 0).catch((e) => (out[`frame-shot-error ${w}`] = String(e).slice(0, 200)));
    out[`nojs-dom ${w}`] = await np.evaluate(() => ({ boxes: document.querySelectorAll("[data-slot=invite-calendar]").length, hiddenDivs: document.querySelectorAll("div[hidden]").length, templates: document.querySelectorAll("template").length, mainVisible: (() => { const m = document.querySelector("main"); return m ? Math.round(m.getBoundingClientRect().height) : null; })() }));
    await nojs.close();
    const live = await makeContext({ flag: "off", w, h: 900 });
    const lp = await live.newPage();
    watch(lp, `extra live ${w}`);
    await go(lp, "/pricing");
    await lp.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
    await lp.waitForTimeout(1200);
    const cal = await lp.evaluate(() => { const b = document.querySelector("[data-slot=invite-calendar]"); const now = b.querySelector("[aria-label^='Current time'], [data-now-line], [data-craft=now-line]"); return { text: b.innerText.replace(/\s+/g, " ").slice(0, 200), h: Math.round(b.getBoundingClientRect().height), cls: Number((window.__cls ?? 0).toFixed(4)) }; });
    await lp.waitForTimeout(1500);
    await crop(lp, shot("90-invite-live", "light", w), "[data-slot=invite-calendar]", 0);
    out[`frame-vs-live ${w}`] = { frame, cal };
    await live.close();
  }
  save("extra", out);
  // e) keyboard on /compare: the three cards and the hero's breadcrumb link
  if (want("e")) {
    const ctx = await makeContext({ flag: "on", w: 1440 });
    const page = await ctx.newPage();
    watch(page, "extra kbd");
    await go(page, "/compare");
    await hydrated(page, "header a");
    const card = page.locator("main [data-slot=card].grid a").first();
    await card.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    out.cardFocus = await card.evaluate((el) => { const s = getComputedStyle(el); return { focusVisible: el.matches(":focus-visible"), boxShadow: s.boxShadow.slice(0, 120), outline: `${s.outlineStyle} ${s.outlineWidth}`, name: el.innerText.replace(/\s+/g, " ").slice(0, 80) }; });
    await page.locator("main [data-slot=card].grid").screenshot({ path: shot("91-compare-card-focus", "light", 1440) });
    await go(page, "/compare/fullcalendar");
    const crumb = page.locator("main section a[href='/compare']").first();
    await crumb.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    out.crumb = await crumb.evaluate((el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return { w: Math.round(r.width), h: Math.round(r.height), display: s.display, outline: `${s.outlineStyle} ${s.outlineWidth}`, focusVisible: el.matches(":focus-visible") }; });
    out.sourceLinks = await page.locator("main ul a[rel~=nofollow]").evaluateAll((as) => as.map((a) => { const r = a.getBoundingClientRect(); return { text: a.innerText, h: Math.round(r.height), target: a.getAttribute("target"), rel: a.getAttribute("rel"), gapBelow: null }; }));
    await ctx.close();
  }
  save("extra", out);
}

const parts = { sweep, grids, copy, rsvp, sticky, token, redirects, table, invite, nojs, extra };
for (const p of PARTS) {
  const t0 = Date.now();
  try {
    await parts[p]();
    console.log(`${p}: done in ${Math.round((Date.now() - t0) / 1000)}s`);
  } catch (e) {
    console.log(`${p}: FAILED ${String(e.stack ?? e).slice(0, 600)}`);
  }
}
const tag = PARTS.join("-") + (process.env.SCHEMES ? `-${process.env.SCHEMES}` : "") + (process.env.FLAGS ? `-${process.env.FLAGS}` : "") + (process.env.MOTION ? `-${process.env.MOTION}` : "") + (process.env.WIDTHS ? `-${process.env.WIDTHS}` : "");
fs.writeFileSync(path.join(OUT, `verify-console-${tag}.json`), JSON.stringify(consoleLog, null, 1));
console.log(`console messages: ${consoleLog.length}; blocked: ${blocked.length}`);
await browser.close();
