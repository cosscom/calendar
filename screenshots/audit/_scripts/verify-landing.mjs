// Golden audit — independent round-2 re-audit probe for area `landing`.
//
//   ONLY=frames,reveal node screenshots/audit/_scripts/verify-landing.mjs
//
// Read-only for source. Writes verify-*.png and verify-metrics.json to
// screenshots/audit/round-2/landing/. Needs the dev server on :3217.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-2/landing");
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean);
const on = (phase) => ONLY.length === 0 || ONLY.includes(phase);
const MARK = path.join(OUT, "verify-edit-marker");

const VP = {
  320: { h: 640, dpr: 2, mobile: true },
  375: { h: 812, dpr: 2, mobile: true },
  767: { h: 1024, dpr: 1 },
  768: { h: 1024, dpr: 1 },
  1024: { h: 768, dpr: 1 },
  1279: { h: 800, dpr: 1 },
  1440: { h: 900, dpr: 1 },
};

try {
  process.loadEnvFile(path.join(ROOT, ".env.local"));
} catch {}
const { encryptOverrides } = await import("flags");
const flagCookie = {
  on: await encryptOverrides({ waitlist: true }),
  off: await encryptOverrides({ waitlist: false }),
};

const metricsPath = path.join(OUT, "verify-metrics.json");
const metrics = fs.existsSync(metricsPath) ? JSON.parse(fs.readFileSync(metricsPath, "utf8")) : {};
const save = () => fs.writeFileSync(metricsPath, JSON.stringify(metrics, null, 1));
const allErrors = [];

const browser = await chromium.launch();

/** source files edited since the marker was last touched: a console error from such a load is not scoreable */
const touchMark = () => fs.writeFileSync(MARK, String(Date.now()));
const editedSinceMark = () => {
  try {
    return execSync(`find src packages/kloq/src content -type f -newer "${MARK}" 2>/dev/null | head -5`, { cwd: ROOT, encoding: "utf8" }).trim().split("\n").filter(Boolean);
  } catch {
    return [];
  }
};

async function open({ scheme = "light", width = 1440, flag = "on", motion = false, js = true, touch } = {}) {
  const vp = VP[width];
  const ctx = await browser.newContext({
    viewport: { width, height: vp.h },
    deviceScaleFactor: vp.dpr,
    isMobile: Boolean(vp.mobile),
    hasTouch: touch ?? Boolean(vp.mobile),
    colorScheme: scheme,
    reducedMotion: motion ? "no-preference" : "reduce",
    javaScriptEnabled: js,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addCookies([{ name: "vercel-flag-overrides", value: flagCookie[flag], url: BASE }]);
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
      localStorage.removeItem("kloq-theme");
    } catch {}
  }, scheme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [];
  const tag = `${scheme}-${width}`;
  page.on("console", (m) => {
    if (m.type() === "error") {
      const e = { tag, flag, url: page.url(), text: m.text().slice(0, 3000), edited: editedSinceMark() };
      errors.push(e);
      allErrors.push(e);
    }
  });
  page.on("pageerror", (e) => {
    const x = { tag, flag, url: page.url(), text: `pageerror: ${e.message.slice(0, 3000)}`, edited: editedSinceMark() };
    errors.push(x);
    allErrors.push(x);
  });
  const shot = (name) => path.join(OUT, `verify-${name}--${tag}.png`);
  return { ctx, page, errors, tag, shot, width, scheme, vp };
}

async function go(page, url, opts = {}) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      touchMark();
      const res = await page.goto(url.startsWith("http") ? url : `${BASE}${url}`, { waitUntil: "load", timeout: 90_000, ...opts });
      return res;
    } catch (e) {
      last = e;
      await page.waitForTimeout(1500);
    }
  }
  throw last;
}

const settle = async (page, ms = 400) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
};

/* in-page helpers, injected as a string */
const HELPERS = `
window.__v = {
  r(el) { const b = el.getBoundingClientRect(); return { x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 }; },
  rel(el, box) { const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(); return { x: Math.round((a.x - b.x) * 10) / 10, y: Math.round((a.y - b.y) * 10) / 10, w: Math.round(a.width * 10) / 10, h: Math.round(a.height * 10) / 10 }; },
  visible(el) { const s = getComputedStyle(el); if (s.display === "none" || s.visibility === "hidden") return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; },
  /* geometry of a calendar box: works for the static frame and the live <Kloq> */
  cal(box) {
    const live = box.querySelector("[data-kloq-root]:has(> [data-kloq-live])");
    const out = { live: Boolean(live), box: this.r(box) };
    if (live) {
      const header = live.querySelector(":scope > header");
      const region = live.querySelector(":scope > [role=region]");
      out.view = region?.getAttribute("aria-label")?.slice(0, 60);
      out.toolbar = header ? this.rel(header, box) : null;
      out.rows = region ? [...region.children].slice(0, 3).map((c) => this.rel(c, box)) : [];
      out.dayHeaders = [...live.querySelectorAll("[data-cal-day-header]")].map((d) => ({ t: d.textContent.trim().slice(0, 12), ...this.rel(d, box) }));
      out.events = [...live.querySelectorAll("[data-cal-event]")].filter((e) => this.visible(e)).map((e) => ({ t: e.textContent.trim().slice(0, 28), ...this.rel(e, box) }));
      out.toolbarText = header?.innerText.replace(/\\s+/g, " ").slice(0, 120);
      out.toolbarButtons = header ? [...header.querySelectorAll("button")].map((b) => ({ t: (b.getAttribute("aria-label") || b.textContent).trim().slice(0, 24), ...this.rel(b, box) })) : [];
    } else {
      const grid = [...(box.querySelector("[aria-hidden].\\\\@container")?.children ?? [])].find((g) => getComputedStyle(g).display !== "none");
      if (!grid) return { ...out, none: true };
      const kids = [...grid.children];
      out.toolbar = this.rel(kids[0], box);
      out.rows = kids.slice(1, 4).map((c) => this.rel(c, box));
      out.dayHeaders = [...kids[1].children].map((d) => ({ t: d.textContent.trim(), ...this.rel(d, box) }));
      out.events = [...grid.querySelectorAll(".rounded-md")].filter((e) => /bg-(blue|violet|amber|emerald)/.test(e.className)).map((e) => ({ t: e.textContent.trim().slice(0, 28), ...this.rel(e, box) }));
      out.toolbarText = kids[0].innerText.replace(/\\s+/g, " ").slice(0, 120);
      out.toolbarButtons = [...kids[0].querySelectorAll("span, svg")].filter((s) => /border|size-|px-2/.test(String(s.className?.baseVal ?? s.className))).map((b) => ({ t: (b.textContent || b.tagName).trim().slice(0, 24), ...this.rel(b, box) }));
    }
    return out;
  },
  kloqRoots() { return document.querySelectorAll("[data-kloq-root]:has(> [data-kloq-live])").length; },
};
`;

/* ───────────────────────── html: what the server sends ───────────────────────── */

if (on("html")) {
  for (const flag of ["on", "off"]) {
    const res = await fetch(`${BASE}/`, { headers: { cookie: `vercel-flag-overrides=${flagCookie[flag]}` } });
    const html = await res.text();
    const srcs = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => decodeURIComponent(m[1].split("/").pop().split("?")[0]));
    const strip = html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ");
    const hits = (re) => [...strip.matchAll(re)].map((m) => strip.slice(Math.max(0, m.index - 50), m.index + 60).trim());
    metrics[`html flag-${flag}`] = {
      status: res.status,
      bytes: html.length,
      scriptTags: srcs.length,
      kloqOrCalendarScriptTags: srcs.filter((s) => /packages_kloq|hero-calendar|specimen-calendar|sample-calendar-live/.test(s)),
      mentionsKloqChunkAnywhere: (html.match(/packages_kloq[^"'\\ ]{0,80}/g) ?? []).slice(0, 6),
      preloads: [...html.matchAll(/<link[^>]*rel="preload"[^>]*>/g)].map((m) => m[0].replace(/href="[^"]*\/([^"/]+)"/, 'href=".../$1"').slice(0, 160)),
      inlineOpacity0: (html.match(/opacity:\s*0[;"]/g) ?? []).length,
      words: {
        free: hits(/\bfree\b/gi),
        paid: hits(/\bpaid\b/gi),
        price: hits(/\$\s?\d+|\bpric(e|ing)\b/gi),
        npmInstall: hits(/npm install|npx shadcn/gi),
        licence: hits(/\blicen[sc]e[ds]?\b/gi),
        comingSoon: hits(/coming soon/gi).length,
        waitlist: hits(/waitlist/gi).length,
      },
      metaDescription: html.match(/<meta name="description" content="([^"]*)"/)?.[1],
      jsonLd: [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1].slice(0, 1200)),
    };
  }
  save();
  console.log("html done");
}

/* ───────────────────────── frames: each static frame against the calendar that replaces it ───────────────────────── */

if (on("frames")) {
  const widths = (process.env.WIDTHS ?? "375,768,1024,1440").split(",").map(Number);
  const schemes = (process.env.SCHEMES ?? "light,dark").split(",");
  for (const width of widths) {
    for (const scheme of schemes) {
      const o = await open({ scheme, width, motion: true });
      const { page } = o;
      await page.addInitScript(HELPERS);
      await page.addInitScript(() => {
        window.__cls = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (e.hadRecentInput) continue;
            window.__cls.push({
              value: Math.round(e.value * 10000) / 10000,
              t: Math.round(e.startTime),
              sources: (e.sources ?? []).slice(0, 3).map((s) => {
                const n = s.node;
                return n && n.nodeType === 1 ? `${n.tagName.toLowerCase()}.${String(n.className?.baseVal ?? n.className).slice(0, 50)}` : String(n?.nodeName);
              }),
            });
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      // hold every script the document itself did not ask for: the dynamic() chunks
      const html = await (await fetch(`${BASE}/`, { headers: { cookie: `vercel-flag-overrides=${flagCookie.on}` } })).text();
      const initial = new Set([...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1].split("?")[0]));
      let hold = true;
      const waiting = [];
      const lateScripts = [];
      await page.route("**/*.js*", async (route) => {
        const u = new URL(route.request().url());
        if (initial.has(u.pathname) || !hold) return route.continue();
        lateScripts.push(decodeURIComponent(u.pathname.split("/").pop()).slice(0, 90));
        await new Promise((r) => waiting.push(r));
        route.continue();
      });
      const release = () => {
        hold = false;
        waiting.splice(0).forEach((r) => r());
      };
      const rec = { };
      await go(page, "/", { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(3500);
      const HERO = "main > section:first-of-type .bg-card";
      rec.kloqRootsWhileHeld = await page.evaluate(() => window.__v.kloqRoots());
      rec.heroFrame = await page.evaluate((s) => window.__v.cal(document.querySelector(s)), HERO);
      await page.locator(HERO).screenshot({ path: o.shot("10-hero-frame"), animations: "disabled" });
      await page.screenshot({ path: o.shot("11-hero-frame-viewport"), animations: "disabled" });
      rec.heldScripts = [...new Set(lateScripts)];
      release();
      await page.waitForSelector(`${HERO} [data-cal-event]`, { timeout: 60_000 }).catch(() => (rec.heroLiveTimeout = true));
      // sample the swap: any frame where the box is empty or a different height
      await page.waitForTimeout(1500);
      rec.heroLive = await page.evaluate((s) => window.__v.cal(document.querySelector(s)), HERO);
      await page.locator(HERO).screenshot({ path: o.shot("12-hero-live"), animations: "disabled" });
      rec.kloqRootsAtLoad = await page.evaluate(() => window.__v.kloqRoots());
      rec.clsAfterHero = await page.evaluate(() => window.__cls);

      // the two lazy calendars
      for (const [key, sel] of [["specimen", "main [data-slot=frame]:has(.\\@container), main [data-slot=frame]"], ["sample", "#channels [data-slot=frame]"]]) {
        const box = key === "specimen" ? page.locator("main > section").nth(5).locator("[data-slot=frame]").first() : page.locator("#channels [data-slot=frame]").first();
        hold = true;
        const before = await page.evaluate(() => window.__v.kloqRoots());
        await box.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForTimeout(900);
        rec[`${key}Frame`] = await box.evaluate((el) => window.__v.cal(el));
        await box.screenshot({ path: o.shot(`13-${key}-frame`), animations: "disabled" });
        release();
        await box.locator("[data-cal-event]").first().waitFor({ timeout: 60_000 }).catch(() => (rec[`${key}LiveTimeout`] = true));
        await page.waitForTimeout(1500);
        rec[`${key}Live`] = await box.evaluate((el) => window.__v.cal(el));
        await box.screenshot({ path: o.shot(`14-${key}-live`), animations: "disabled" });
        rec[`${key}RootsBefore`] = before;
      }
      rec.kloqRootsAfterScroll = await page.evaluate(() => window.__v.kloqRoots());
      rec.cls = await page.evaluate(() => window.__cls);
      rec.clsTotal = Math.round(rec.cls.reduce((s, e) => s + e.value, 0) * 10000) / 10000;
      rec.consoleErrors = o.errors;
      metrics[`frames ${o.tag}`] = rec;
      save();
      const d = (a, b) => (a && b ? `${a.toolbar?.h}→${b.toolbar?.h} rows ${a.rows?.map((r) => r.h).join("/")}→${b.rows?.map((r) => r.h).join("/")}` : "n/a");
      console.log(`frames ${o.tag}: roots held=${rec.kloqRootsWhileHeld} load=${rec.kloqRootsAtLoad} end=${rec.kloqRootsAfterScroll} cls=${rec.clsTotal} hero ${d(rec.heroFrame, rec.heroLive)} | spec ${d(rec.specimenFrame, rec.specimenLive)} | sample ${d(rec.sampleFrame, rec.sampleLive)} errs=${o.errors.length}`);
      await o.ctx.close();
    }
  }
}

/* ───────────────────────── reveal: motion allowed, nothing at rest may be dimmed ───────────────────────── */

const REVEAL_CHECK = `(() => {
  const vh = innerHeight;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const out = { inView: 0, bad: [], entering: 0 };
  document.querySelectorAll(".landing-reveal").forEach((el, i) => {
    const b = el.getBoundingClientRect();
    if (b.bottom <= 0 || b.top >= vh || b.height === 0) return;
    const cs = getComputedStyle(el);
    const off = parseFloat(cs.getPropertyValue("--reveal-offset")) || 0;
    const full = b.top >= 0 && b.bottom <= vh;
    const past = vh - b.top >= 7 * rem + off + 2;
    const op = Number(cs.opacity);
    const tr = cs.translate;
    const moved = tr !== "none" && !/^0px( 0px)?$/.test(tr);
    if (full || past) {
      out.inView += 1;
      if (op < 0.999 || moved) out.bad.push({ i, y: Math.round(scrollY), top: Math.round(b.top), h: Math.round(b.height), op: Math.round(op * 1000) / 1000, tr, full, text: el.innerText.trim().slice(0, 40) });
    } else if (op < 0.999) out.entering += 1;
  });
  return out;
})()`;

if (on("reveal")) {
  const pages = ["/", "/waitlist", "/tools", "/compare"];
  const summary = { checked: 0, violations: [], perPage: {} };
  for (const width of [320, 375, 768, 1440]) {
    const o = await open({ scheme: "light", width, motion: true });
    const { page } = o;
    for (const url of pages) {
      await go(page, url);
      await settle(page, 1200);
      const key = `${url} ${width}`;
      const rec = { reveals: await page.locator(".landing-reveal").count(), steps: 0, checked: 0, bad: [], maxEntering: 0 };
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 160) {
        await page.evaluate((yy) => window.scrollTo({ top: yy, behavior: "instant" }), y);
        await page.waitForTimeout(70);
        const r = await page.evaluate(REVEAL_CHECK);
        rec.steps += 1;
        rec.checked += r.inView;
        rec.maxEntering = Math.max(rec.maxEntering, r.entering);
        rec.bad.push(...r.bad);
      }
      // fast scroll to the end and back
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      const fast = await page.evaluate(`new Promise((res) => { const s = []; let n = 0; const f = () => { s.push(${REVEAL_CHECK}.bad); if (++n < 12) requestAnimationFrame(f); else res(s); }; requestAnimationFrame(f); })`);
      rec.fastScrollBadPerFrame = fast.map((b) => b.length);
      rec.fastScrollBad = fast.flat().slice(0, 4);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      summary.checked += rec.checked;
      summary.violations.push(...rec.bad.map((b) => ({ url, width, ...b })));
      summary.perPage[key] = { reveals: rec.reveals, checked: rec.checked, bad: rec.bad.length, maxEntering: rec.maxEntering, fast: rec.fastScrollBadPerFrame.join("") };
      if (rec.bad.length) await page.screenshot({ path: o.shot(`30-reveal-bad-${url.replace(/\W+/g, "_") || "home"}`) });
    }
    // anchor jump on / : sample the frames right after the jump
    await go(page, "/");
    await settle(page, 1200);
    const jump = await page.evaluate(`new Promise((res) => {
      location.hash = "#install";
      const s = []; let n = 0;
      const f = () => { const r = ${REVEAL_CHECK}; s.push({ y: Math.round(scrollY), bad: r.bad.map((b) => b.op), entering: r.entering }); if (++n < 20) requestAnimationFrame(f); else res(s); };
      f();
    })`);
    await page.screenshot({ path: o.shot("31-reveal-anchor-jump") });
    // back / forward restore
    await page.evaluate(() => window.scrollTo({ top: 3000, behavior: "instant" }));
    await page.waitForTimeout(300);
    const yBefore = await page.evaluate(() => Math.round(scrollY));
    await go(page, "/waitlist");
    await page.waitForTimeout(600);
    touchMark();
    await page.goBack({ waitUntil: "load" });
    const restore = [];
    for (const wait of [0, 50, 150, 400, 1200]) {
      await page.waitForTimeout(wait);
      const r = await page.evaluate(REVEAL_CHECK);
      restore.push({ wait, y: await page.evaluate(() => Math.round(scrollY)), bad: r.bad.map((b) => `${b.i}:${b.op}`), entering: r.entering });
    }
    await page.screenshot({ path: o.shot("32-reveal-back-restore") });
    summary[`anchor ${width}`] = jump;
    summary[`back ${width}`] = { yBefore, restore };
    summary[`errors ${width}`] = o.errors;
    await o.ctx.close();
    console.log(`reveal ${width}: ${JSON.stringify(Object.fromEntries(Object.entries(summary.perPage).filter(([k]) => k.endsWith(` ${width}`))))}`);
  }
  // no JS (motion allowed) and reduced motion: nothing hidden
  for (const [label, opts] of [["nojs-motion", { js: false, motion: true }], ["reduced", { motion: false }]]) {
    for (const width of [375, 1440]) {
      const o = await open({ scheme: "light", width, ...opts });
      await go(o.page, "/");
      await o.page.waitForTimeout(1500);
      const r = await o.page.evaluate(() => ({
        reveals: document.querySelectorAll(".landing-reveal").length,
        dimmed: [...document.querySelectorAll(".landing-reveal")].filter((el) => Number(getComputedStyle(el).opacity) < 1).length,
        anim: [...document.querySelectorAll(".landing-reveal")].filter((el) => getComputedStyle(el).animationName !== "none").length,
        riseAnim: [...document.querySelectorAll(".landing-rise")].filter((el) => getComputedStyle(el).animationName !== "none").length,
        emptyBoxes: [...document.querySelectorAll("main [class*='min-h-']")].filter((el) => !el.innerText.trim() && !el.children.length).map((el) => el.className.slice(0, 40)),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      summary[`${label} ${width}`] = r;
      await o.page.screenshot({ path: o.shot(`33-${label}-full`), fullPage: true });
      await o.ctx.close();
    }
  }
  summary.violations = summary.violations.slice(0, 40);
  metrics.reveal = summary;
  save();
  console.log(`reveal: checked ${summary.checked}, violations ${summary.violations.length}`);
}

/* ───────────────────────── paint: LCP against FCP with motion allowed ───────────────────────── */

if (on("paint")) {
  const rec = {};
  for (const width of [375, 1440]) {
    for (const url of ["/", "/waitlist", "/tools", "/compare"]) {
      const runs = [];
      for (let i = 0; i < 3; i++) {
        const o = await open({ scheme: "light", width, motion: true });
        await o.page.addInitScript(() => {
          window.__lcp = [];
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) window.__lcp.push({ t: Math.round(e.startTime), size: e.size, el: e.element ? `${e.element.tagName.toLowerCase()}.${String(e.element.className).slice(0, 30)}` : null });
          }).observe({ type: "largest-contentful-paint", buffered: true });
        });
        await go(o.page, url);
        await o.page.waitForTimeout(2500);
        runs.push(await o.page.evaluate(() => ({ fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1), lcp: window.__lcp.at(-1)?.t ?? null, el: window.__lcp.at(-1)?.el ?? null, entries: window.__lcp.length })));
        await o.ctx.close();
      }
      rec[`${url} ${width}`] = runs;
    }
  }
  metrics.paint = rec;
  save();
  console.log("paint", JSON.stringify(rec));
}

/* ───────────────────────── type: h1 against h2 at every width ───────────────────────── */

if (on("type")) {
  const rec = {};
  for (const width of [320, 375, 768, 1024, 1440]) {
    const o = await open({ scheme: "light", width });
    for (const url of ["/", "/tools/quick-add", "/compare", "/waitlist", "/tools"]) {
      await go(o.page, url);
      await settle(o.page, 300);
      rec[`${url} ${width}`] = await o.page.evaluate(() => {
        const px = (el) => parseFloat(getComputedStyle(el).fontSize);
        const heads = (sel) => [...document.querySelectorAll(sel)].filter((h) => !h.closest("[data-kloq-root]:has(> [data-kloq-live])") && h.getBoundingClientRect().height > 0);
        const h1 = heads("main h1, h1");
        const h2 = heads("main h2");
        const h3 = heads("main h3");
        return {
          h1: [...new Set(h1.map(px))], h1n: h1.length,
          h2: [...new Set(h2.map(px))], h2n: h2.length, h2max: Math.max(0, ...h2.map(px)),
          h3: [...new Set(h3.map(px))],
          h1lines: h1[0] ? Math.round(h1[0].getBoundingClientRect().height / parseFloat(getComputedStyle(h1[0]).lineHeight)) : 0,
          ok: h1.length === 1 && Math.min(...h1.map(px)) >= Math.max(0, ...h2.map(px)),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          order: [...document.querySelectorAll("main h1, main h2, main h3, main h4")].filter((h) => !h.closest("[data-kloq-root]:has(> [data-kloq-live])")).map((h) => h.tagName[1]).join(""),
        };
      });
    }
    await o.ctx.close();
  }
  metrics.type = rec;
  save();
  for (const [k, v] of Object.entries(rec)) console.log(`type ${k}: h1 ${v.h1} (${v.h1lines} lines) h2 ${v.h2} h3 ${v.h3} ok=${v.ok} overflow=${v.overflow} order=${v.order}`);
}

/* ───────────────────────── chrome: container, nav, menu, skip link, 404, footer ───────────────────────── */

if (on("chrome")) {
  const rec = {};
  const PAGES = [["/", "on"], ["/", "off"], ["/waitlist", "on"], ["/tools", "on"], ["/tools/quick-add", "on"], ["/compare", "on"], ["/pricing", "off"], ["/zzz-nope", "on"], ["/compare/zzz", "on"], ["/source-license", "on"]];
  for (const width of [1440, 1279, 1024, 768, 767, 375, 320]) {
    for (const flag of ["on", "off"]) {
      const o = await open({ scheme: "light", width, flag });
      for (const [url] of PAGES.filter(([, f]) => f === flag)) {
        const res = await go(o.page, url);
        await settle(o.page, 400);
        const before = o.errors.length;
        const r = await o.page.evaluate(() => {
          const edge = (el) => {
            if (!el) return null;
            const b = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return [Math.round(b.left + parseFloat(cs.paddingLeft)), Math.round(b.right - parseFloat(cs.paddingRight))];
          };
          const vis = (el) => { const cs = getComputedStyle(el); const b = el.getBoundingClientRect(); return cs.display !== "none" && cs.visibility !== "hidden" && b.width > 0 && b.height > 0; };
          const header = document.querySelector("header");
          const footer = document.querySelector("footer");
          const main = document.querySelector("main");
          const cols = main ? [...main.querySelectorAll("[class*='max-w-7xl'], [class*='max-w-6xl'], [class*='max-w-5xl'], [class*='max-w-4xl'], [class*='max-w-screen']")].filter((el) => vis(el) && getComputedStyle(el).marginLeft !== "0px" || el.className.includes("mx-auto")).filter(vis).filter((el) => !/absolute/.test(el.className)) : [];
          const colEdges = [...new Set(cols.map((el) => JSON.stringify(edge(el))))].slice(0, 6);
          const navLinks = header ? [...header.querySelectorAll("nav a, nav button")].filter(vis).map((a) => ({ t: (a.getAttribute("aria-label") || a.textContent).trim(), href: a.getAttribute("href"), cur: a.getAttribute("aria-current"), pressed: a.hasAttribute("data-pressed"), h: Math.round(a.getBoundingClientRect().height), w: Math.round(a.getBoundingClientRect().width) })) : [];
          return {
            title: document.title,
            header: header ? edge(header.firstElementChild) : null,
            wordmarkX: header ? Math.round(header.querySelector("a[href='/']")?.getBoundingClientRect().left ?? -1) : null,
            footer: footer ? edge(footer.firstElementChild) : null,
            mainCols: colEdges,
            nav: navLinks,
            footerNav: footer ? [...footer.querySelectorAll("a")].map((a) => ({ t: a.textContent.trim(), href: a.getAttribute("href"), cur: a.getAttribute("aria-current"), h: Math.round(a.getBoundingClientRect().height) })) : [],
            hasHeader: Boolean(header), hasFooter: Boolean(footer), mainCount: document.querySelectorAll("main").length,
            h1: document.querySelector("h1")?.innerText.slice(0, 60),
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            headerOverflow: header ? header.scrollWidth - header.clientWidth : 0,
            headerH: header ? Math.round(header.getBoundingClientRect().height) : 0,
            navRight: header ? Math.round(Math.max(...[...header.querySelectorAll("nav > *")].filter(vis).map((e) => e.getBoundingClientRect().right))) : 0,
            wordmarkRight: header ? Math.round(header.querySelector("a[href='/']")?.getBoundingClientRect().right ?? 0) : 0,
            navLeft: header ? Math.round(Math.min(...[...header.querySelectorAll("nav > *")].filter(vis).map((e) => e.getBoundingClientRect().left))) : 0,
          };
        });
        r.status = res?.status();
        r.errors = o.errors.slice(before).map((e) => ({ text: e.text.slice(0, 300), edited: e.edited }));
        rec[`${url} flag-${flag} ${width}`] = r;
        if (/zzz/.test(url) && [1440, 375].includes(width)) await o.page.screenshot({ path: o.shot(`40-404${url.replace(/\W+/g, "_")}`), fullPage: true });
        if (url === "/" && [320, 375, 767, 768, 1024].includes(width)) await o.page.screenshot({ path: path.join(OUT, `verify-41-header-flag${flag}--light-${width}.png`), clip: { x: 0, y: 0, width, height: 120 } });
      }
      await o.ctx.close();
    }
  }
  // menu below md
  for (const [width, scheme] of [[375, "light"], [375, "dark"], [767, "light"], [320, "light"]]) {
    const o = await open({ scheme, width });
    await go(o.page, "/tools");
    await settle(o.page, 500);
    const trigger = o.page.getByRole("button", { name: "Menu" });
    const m = { triggerVisible: await trigger.isVisible() };
    if (m.triggerVisible) {
      m.triggerBox = await trigger.boundingBox();
      await trigger.click();
      await o.page.waitForTimeout(350);
      m.items = await o.page.locator("[role=menu] [role=menuitem]").evaluateAll((els) => els.map((a) => ({ t: a.textContent.trim(), href: a.getAttribute("href"), cur: a.getAttribute("aria-current"), tag: a.tagName, h: Math.round(a.getBoundingClientRect().height), bg: getComputedStyle(a).backgroundColor })));
      m.popupBox = await o.page.locator("[role=menu]").boundingBox();
      await o.page.screenshot({ path: o.shot("42-menu-open") });
      await o.page.keyboard.press("Escape");
      await o.page.waitForTimeout(250);
      m.focusAfterEscape = await o.page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
      // keyboard open
      await trigger.focus();
      await o.page.keyboard.press("Enter");
      await o.page.waitForTimeout(300);
      await o.page.keyboard.press("ArrowDown");
      m.kbdFocused = await o.page.evaluate(() => document.activeElement?.textContent?.trim());
      await o.page.keyboard.press("End");
      m.kbdEnd = await o.page.evaluate(() => document.activeElement?.textContent?.trim());
      await o.page.keyboard.press("Enter");
      await o.page.waitForTimeout(1500);
      m.urlAfterEnter = o.page.url().replace(BASE, "");
    }
    rec[`menu ${scheme}-${width}`] = m;
    await o.ctx.close();
  }
  // skip link
  for (const [width, url] of [[1440, "/"], [375, "/"], [1440, "/compare"], [1440, "/zzz-nope"]]) {
    const o = await open({ scheme: "light", width, touch: false });
    await go(o.page, url);
    await settle(o.page, 500);
    await o.page.keyboard.press("Tab");
    await o.page.waitForTimeout(300);
    const s = await o.page.evaluate(() => {
      const a = document.activeElement;
      const b = a.getBoundingClientRect();
      const cs = getComputedStyle(a);
      return { text: a.textContent.trim(), href: a.getAttribute("href"), box: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, shadow: cs.boxShadow.slice(0, 80), onScreen: b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight, target: Boolean(document.querySelector(a.getAttribute("href") || "#none")) };
    });
    await o.page.screenshot({ path: o.shot(`43-skip-link${url.replace(/\W+/g, "_")}`), clip: { x: 0, y: 0, width, height: 120 } });
    await o.page.keyboard.press("Enter");
    await o.page.waitForTimeout(300);
    s.afterEnter = await o.page.evaluate(() => ({ id: document.activeElement?.id, tag: document.activeElement?.tagName, hash: location.hash, y: Math.round(scrollY) }));
    await o.page.keyboard.press("Tab");
    s.nextStop = await o.page.evaluate(() => ({ t: (document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || "").trim().slice(0, 40), inMain: Boolean(document.activeElement?.closest("main")) }));
    rec[`skip ${url} ${width}`] = s;
    await o.ctx.close();
  }
  // footer and header link targets
  for (const flag of ["on", "off"]) {
    const hrefs = new Set();
    for (const k of Object.keys(rec)) if (k.includes(`flag-${flag} 1440`)) for (const a of [...(rec[k].footerNav ?? []), ...(rec[k].nav ?? [])]) if (a.href?.startsWith("/")) hrefs.add(a.href);
    const out = {};
    for (const h of hrefs) {
      const res = await fetch(`${BASE}${h}`, { redirect: "manual", headers: { cookie: `vercel-flag-overrides=${flagCookie[flag]}` } });
      out[h] = res.status + (res.headers.get("location") ? ` → ${res.headers.get("location")}` : "");
    }
    rec[`link targets flag-${flag}`] = out;
  }
  metrics.chrome = rec;
  save();
  for (const [k, v] of Object.entries(rec)) {
    if (v.header !== undefined) console.log(`chrome ${k}: status ${v.status} header ${v.header} footer ${v.footer} main ${v.mainCols} overflow ${v.overflow} nav [${v.nav.map((n) => n.t + (n.cur ? "*" : "")).join(", ")}] gap ${v.navLeft - v.wordmarkRight} errors ${v.errors.length} title "${v.title.slice(0, 40)}"`);
    else console.log(`chrome ${k}: ${JSON.stringify(v).slice(0, 600)}`);
  }
}

/* ───────────────────────── controls: tabs, segmented controls, tab walk ───────────────────────── */

const describeFocus = `(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return { none: true };
  const b = a.getBoundingClientRect();
  const cs = getComputedStyle(a);
  const lib = Boolean(a.closest("[data-kloq-root]:has(> [data-kloq-live])"));
  const name = (a.getAttribute("aria-label") || a.getAttribute("aria-labelledby") && document.getElementById(a.getAttribute("aria-labelledby"))?.textContent || a.textContent || a.getAttribute("placeholder") || "").trim().replace(/\\s+/g, " ").slice(0, 50);
  const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
  const ring = cs.boxShadow !== "none" && cs.boxShadow.split(/,(?![^(]*\\))/).some((sh) => { const m = sh.match(/(-?[\\d.]+)px (-?[\\d.]+)px (-?[\\d.]+)px (-?[\\d.]+)px/); return m && Number(m[4]) >= 1 && !/rgba\\(0, 0, 0, 0\\)|\\/ 0\\)/.test(sh); });
  return { tag: a.tagName.toLowerCase(), role: a.getAttribute("role"), name, lib, region: a.closest("header") ? "header" : a.closest("footer") ? "footer" : a.closest("section")?.id || [...document.querySelectorAll("main > section")].indexOf(a.closest("main > section")),
    box: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], onScreen: b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth,
    indicator: outline && !/\\/ 0\\)|rgba\\(0, 0, 0, 0\\)/.test(cs.outlineColor) ? "outline " + cs.outlineWidth + " " + cs.outlineColor + " off " + cs.outlineOffset : ring ? "ring " + cs.boxShadow.slice(-60) : "NONE", };
})()`;

if (on("controls")) {
  const rec = {};
  for (const flag of ["off", "on"]) {
    const o = await open({ scheme: "light", width: 1440, flag });
    const { page } = o;
    await go(page, "/");
    await settle(page, 800);
    // mount the lazy calendars
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(1500);
    const family = await page.evaluate(() => {
      const d = (el) => { if (!el) return null; const cs = getComputedStyle(el); const b = el.getBoundingClientRect(); return { slot: el.getAttribute("data-slot"), role: el.getAttribute("role"), h: Math.round(b.height * 10) / 10, w: Math.round(b.width), font: cs.fontSize + "/" + cs.fontWeight + " " + cs.fontFamily.split(",")[0], radius: cs.borderRadius, bg: cs.backgroundColor, color: cs.color, pad: cs.padding, border: cs.borderWidth + " " + cs.borderColor, shadow: cs.boxShadow.slice(0, 60) }; };
      const install = document.querySelector("#channels [role=tablist]");
      const view = document.querySelector("[aria-label='View']");
      const layer = document.querySelector("[aria-labelledby='keyboard-layer']");
      const item = (root, sel) => root?.querySelector(sel);
      return {
        install: { list: d(install), selected: d(item(install, "[role=tab][aria-selected=true]")), other: d(item(install, "[role=tab][aria-selected=false]")), indicator: d(install?.querySelector("[data-slot=tab-indicator]")) },
        view: { list: d(view), selected: d(item(view, "[aria-checked=true], [data-checked], [aria-pressed=true]")), other: d(item(view, "[aria-checked=false], [data-unchecked]")), kids: view ? [...view.children].map((c) => c.getAttribute("role") + ":" + c.getAttribute("data-slot")).slice(0, 4) : null },
        layer: { list: d(layer), selected: d(item(layer, "[aria-checked=true], [data-checked], [aria-pressed=true]")), other: d(item(layer, "[aria-checked=false], [data-unchecked]")) },
        themeChip: { pressed: d(document.querySelector("[aria-label='Theme'] [aria-pressed=true]")), other: d(document.querySelector("[aria-label='Theme'] [aria-pressed=false]")) },
        moveChip: { pressed: d(document.querySelector("[aria-label='Example moves'] [aria-pressed=true]")), other: d(document.querySelector("[aria-label='Example moves'] [aria-pressed=false]")) },
        tabs: install ? [...install.querySelectorAll("[role=tab]")].map((t) => ({ t: t.textContent.trim(), tabindex: t.getAttribute("tabindex"), sel: t.getAttribute("aria-selected"), controls: t.getAttribute("aria-controls"), panel: document.getElementById(t.getAttribute("aria-controls") ?? "")?.getAttribute("role") ?? null })) : null,
        tabpanels: document.querySelectorAll("#channels [role=tabpanel]").length,
        copyButtons: document.querySelectorAll("#channels [data-code-pane] button").length,
        raw: [...document.querySelectorAll("main button:not([data-slot]), main input:not([data-slot]), main select, main [role=tab]:not([data-slot])")].filter((el) => !el.closest("[data-kloq-root]:has(> [data-kloq-live])")).map((el) => el.tagName + ":" + (el.getAttribute("aria-label") || el.textContent.trim()).slice(0, 20)),
      };
    });
    rec[`family flag-${flag}`] = family;
    // install tabs keyboard
    const tablist = page.locator("#channels [role=tablist]");
    await tablist.scrollIntoViewIfNeeded();
    const kb = {};
    await tablist.locator("[role=tab]").first().focus();
    await page.keyboard.press("ArrowRight");
    kb.afterRight = await page.evaluate(() => ({ focused: document.activeElement?.textContent?.trim(), selected: document.querySelector("#channels [role=tab][aria-selected=true]")?.textContent?.trim(), panelText: document.querySelector("#channels [role=tabpanel]:not([hidden])")?.innerText.slice(0, 60) }));
    await page.waitForTimeout(250);
    await page.locator("#channels").screenshot({ path: path.join(OUT, `verify-20-install-tab-source-focus-flag${flag}--light-1440.png`) });
    await page.keyboard.press("Home");
    kb.afterHome = await page.evaluate(() => document.activeElement?.textContent?.trim());
    await page.keyboard.press("Tab");
    kb.tabFromTablist = await page.evaluate(describeFocus);
    rec[`install keyboard flag-${flag}`] = kb;
    if (flag === "off") {
      // segmented controls
      for (const [key, sel] of [["view", "[aria-label='View']"], ["layer", "[aria-labelledby='keyboard-layer']"]]) {
        const root = page.locator(sel);
        await root.scrollIntoViewIfNeeded();
        const first = root.locator("[role=radio], button").first();
        const s = { role: await root.getAttribute("role"), itemRoles: await root.locator("> *").evaluateAll((els) => els.map((e) => e.getAttribute("role"))) };
        await root.locator("[aria-checked=true], [data-checked]").first().focus().catch(() => first.focus());
        s.start = await page.evaluate(describeFocus);
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(350);
        s.afterRight = await page.evaluate(() => ({ focused: document.activeElement?.textContent?.trim(), checked: document.activeElement?.getAttribute("aria-checked"), tabindexes: [...document.activeElement.parentElement.children].map((c) => c.getAttribute("tabindex")).join(",") }));
        s.focusIndicator = (await page.evaluate(describeFocus)).indicator;
        await page.waitForTimeout(600);
        const sect = page.locator("main > section").nth(key === "view" ? 5 : 3);
        await sect.screenshot({ path: path.join(OUT, `verify-21-${key}-control-arrow-focus--light-1440.png`) });
        rec[`segmented ${key}`] = s;
      }
      if (await page.locator("[aria-label='View']").count()) rec.calendarViewAfterArrow = await page.evaluate(() => document.querySelector("main > section:nth-of-type(6) [role=region]")?.getAttribute("aria-label"));
    }
    // tab walk
    await go(page, "/");
    await settle(page, 1200);
    const stops = [];
    for (let i = 0; i < 260; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(230);
      const f = await page.evaluate(describeFocus);
      if (f.none) break;
      stops.push(f);
      if (f.region === "footer" && /Source license/.test(f.name)) break;
    }
    rec[`tabwalk flag-${flag}`] = {
      total: stops.length,
      site: stops.filter((s) => !s.lib).length,
      lib: stops.filter((s) => s.lib).length,
      noIndicator: stops.filter((s) => s.indicator === "NONE").map((s) => `${s.lib ? "LIB " : ""}${s.tag}[${s.role ?? ""}] "${s.name}" @${s.region}`),
      offScreen: stops.filter((s) => !s.onScreen).map((s) => `${s.tag} "${s.name}" @${s.region}`),
      unnamed: stops.filter((s) => !s.name).map((s) => `${s.lib ? "LIB " : ""}${s.tag}[${s.role ?? ""}] @${s.region} ${s.box}`),
      siteStops: stops.filter((s) => !s.lib).map((s) => `${s.region}: ${s.tag}${s.role ? `[${s.role}]` : ""} "${s.name}" ${s.box[2]}x${s.box[3]} ${s.indicator.slice(0, 44)}`),
    };
    await o.ctx.close();
    console.log(`controls flag-${flag}: stops ${stops.length}, noIndicator ${rec[`tabwalk flag-${flag}`].noIndicator.length}, unnamed ${rec[`tabwalk flag-${flag}`].unnamed.length}`);
  }
  metrics.controls = rec;
  save();
}

/* ───────────────────────── a11y: contrast, targets, typewriter, live regions ───────────────────────── */

const CONTRAST = `(() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (f, b) => { const a = f[3]; return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const bgOf = (el) => {
    const layers = []; let unknown = false;
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.backgroundImage !== "none") unknown = true;
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 0.999) break;
    }
    let bg = [255, 255, 255, 1];
    for (const l of layers.reverse()) bg = over(l, bg);
    return { bg, unknown };
  };
  const out = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!el || el.closest("script, style, noscript, [aria-hidden=true] svg, nextjs-portal")) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.visibility === "hidden" || cs.display === "none" || r.width < 2 || r.height < 2) continue;
    if (cs.clip === "rect(0px, 0px, 0px, 0px)" || cs.clipPath === "inset(50%)" || (r.width <= 1 && r.height <= 1)) continue;
    let op = 1; for (let a = el; a; a = a.parentElement) op *= Number(getComputedStyle(a).opacity);
    if (op < 0.05) continue;
    const { bg, unknown } = bgOf(el);
    let fg = rgba(cs.color); fg = [fg[0], fg[1], fg[2], fg[3] * op];
    const cr = ratio(over(fg, bg), bg);
    const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    if (cr < need) {
      const lib = Boolean(el.closest("[data-kloq-root]:has(> [data-kloq-live])"));
      const key = [n.nodeValue.trim().slice(0, 24), Math.round(cr * 100), size].join("|");
      if (seen.has(key)) continue; seen.add(key);
      out.push({ text: n.nodeValue.trim().slice(0, 36), ratio: Math.round(cr * 100) / 100, size, weight: cs.fontWeight, fg: cs.color, bg: bg.map(Math.round).slice(0, 3).join(","), unknown, lib, disabled: Boolean(el.closest("[disabled], [aria-disabled=true], [data-disabled]")), hidden: Boolean(el.closest("[aria-hidden=true]")), cls: String(el.className).slice(0, 60), sect: [...document.querySelectorAll("main > section")].indexOf(el.closest("main > section")) });
    }
  }
  return out;
})()`;

const TARGETS = `(() => {
  const out = [];
  for (const el of document.querySelectorAll("a[href], button, [role=tab], [role=radio], [role=menuitem], input:not([type=hidden]), select, textarea, [tabindex='0']")) {
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (cs.display === "none" || cs.visibility === "hidden" || r.width === 0 || r.height === 0) continue;
    if (r.width <= 1 && r.height <= 1) continue;
    if (r.width >= 24 && r.height >= 24) continue;
    const after = getComputedStyle(el, "::after");
    const aw = parseFloat(after.width) || 0, ah = parseFloat(after.height) || 0;
    const padded = after.content !== "none" && after.position === "absolute" && aw >= 24 && ah >= 24;
    const inline = cs.display.startsWith("inline") && el.tagName === "A" && [...el.parentElement.childNodes].some((n) => n !== el && n.textContent.trim().length > 0);
    out.push({ t: (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30), tag: el.tagName.toLowerCase(), w: Math.round(r.width), h: Math.round(r.height), after: padded ? Math.round(aw) + "x" + Math.round(ah) : null, inline, lib: Boolean(el.closest("[data-kloq-root]:has(> [data-kloq-live])")), sect: el.closest("header") ? "header" : el.closest("footer") ? "footer" : [...document.querySelectorAll("main > section")].indexOf(el.closest("main > section")) });
  }
  return out;
})()`;

const scrollAll = async (page) => {
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); });
  await page.waitForTimeout(1500);
};

if (on("a11y")) {
  const rec = {};
  for (const flag of ["on", "off"]) {
    for (const scheme of ["light", "dark"]) {
      for (const width of [375, 1440]) {
        const o = await open({ scheme, width, flag });
        await go(o.page, "/");
        await settle(o.page, 800);
        await scrollAll(o.page);
        const low = await o.page.evaluate(CONTRAST);
        const r = { lowSite: low.filter((l) => !l.lib), lowLib: low.filter((l) => l.lib).slice(0, 12) };
        if (width === 375) { const t = await o.page.evaluate(TARGETS); r.smallSite = t.filter((x) => !x.lib && !x.inline && !x.after); r.smallInline = t.filter((x) => x.inline).length; r.smallPadded = t.filter((x) => x.after && !x.lib).length; r.smallLib = t.filter((x) => x.lib && !x.after).slice(0, 12); }
        r.headingsInButtons = await o.page.evaluate(() => document.querySelectorAll("button h1, button h2, button h3, button h4, [role=button] h3").length);
        r.overflow = await o.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        r.errors = o.errors.map((e) => ({ t: e.text.slice(0, 600), edited: e.edited }));
        rec[`flag-${flag} ${o.tag}`] = r;
        console.log(`a11y flag-${flag} ${o.tag}: lowSite ${r.lowSite.length} lowLib ${r.lowLib.length} small ${r.smallSite?.length ?? "-"} errors ${r.errors.length}`);
        await o.ctx.close();
      }
    }
  }
  // 404 and menu contrast
  for (const scheme of ["light", "dark"]) {
    const o = await open({ scheme, width: 375 });
    await go(o.page, "/zzz-nope");
    await settle(o.page, 500);
    rec[`404 ${o.tag}`] = { low: await o.page.evaluate(CONTRAST), small: (await o.page.evaluate(TARGETS)).filter((x) => !x.inline && !x.after) };
    await o.ctx.close();
  }
  // typewriter + live region
  for (const motion of [false, true]) {
    const o = await open({ scheme: "light", width: 1440, motion });
    const { page } = o;
    await go(page, "/");
    await settle(page, 800);
    const input = page.locator("input[aria-label='Quick add an event']");
    await input.scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      window.__live = [];
      const surface = document.querySelector("input[aria-label='Quick add an event']").closest(".rounded-2xl");
      const regions = [...surface.parentElement.querySelectorAll("[aria-live], [role=status], [role=alert]")];
      window.__liveRegions = regions.map((r) => ({ live: r.getAttribute("aria-live"), role: r.getAttribute("role"), inSurface: surface.contains(r), text: r.textContent.slice(0, 40) }));
      for (const r of regions) new MutationObserver(() => window.__live.push({ live: r.getAttribute("aria-live") ?? r.getAttribute("role"), text: r.textContent.slice(0, 50), t: Math.round(performance.now()) })).observe(r, { childList: true, subtree: true, characterData: true });
    });
    const values = [];
    const t0 = Date.now();
    let stableSince = Date.now(), last = null, doneAt = null;
    while (Date.now() - t0 < (motion ? 70_000 : 6_000)) {
      const v = await input.inputValue();
      if (v !== last) { last = v; stableSince = Date.now(); }
      if (values.length < 14) values.push(v);
      if (motion && Date.now() - stableSince > 6_000) { doneAt = Math.round((stableSince - t0) / 1000); break; }
      await page.waitForTimeout(450);
    }
    const r = { reducedMotion: !motion, firstValues: values, finalValue: last, restedAfterSec: doneAt, changing: new Set(values).size > 1, regions: await page.evaluate(() => window.__liveRegions), liveMutationsWhileDemo: await page.evaluate(() => window.__live.length), liveSamples: await page.evaluate(() => window.__live.slice(0, 4)) };
    // the visitor takes over
    await input.click();
    await input.fill("coffee friday 3pm");
    await page.waitForTimeout(600);
    r.afterTyping = { regions: await page.evaluate(() => { const surface = document.querySelector("input[aria-label='Quick add an event']").closest(".rounded-2xl"); return [...surface.querySelectorAll("[aria-live], [role=status]")].map((x) => ({ live: x.getAttribute("aria-live"), role: x.getAttribute("role"), text: x.textContent.slice(0, 60) })); }), focus: await page.evaluate(describeFocus) };
    await page.locator("main > section").nth(2).screenshot({ path: path.join(OUT, `verify-60-quickadd-typed-${motion ? "motion" : "reduced"}--light-1440.png`) });
    rec[`typewriter ${motion ? "motion" : "reduced"}`] = r;
    console.log(`typewriter ${motion ? "motion" : "reduced"}: changing=${r.changing} rested=${r.restedAfterSec}s final="${r.finalValue}" liveMutations=${r.liveMutationsWhileDemo}`);
    await o.ctx.close();
  }
  metrics.a11y = rec;
  save();
}

/* ───────────────────────── copy: every link and label per flag state ───────────────────────── */

if (on("copy")) {
  const rec = {};
  for (const flag of ["on", "off"]) {
    const o = await open({ scheme: "light", width: 1440, flag });
    await go(o.page, "/");
    await settle(o.page, 800);
    await scrollAll(o.page);
    rec[`flag-${flag}`] = await o.page.evaluate(() => {
      const notLib = (el) => !el.closest("[data-kloq-root]:has(> [data-kloq-live])");
      const where = (el) => el.closest("header") ? "header" : el.closest("footer") ? "footer" : "s" + [...document.querySelectorAll("main > section")].indexOf(el.closest("main > section"));
      return {
        links: [...document.querySelectorAll("a[href]")].filter(notLib).map((a) => `${where(a)} | ${(a.getAttribute("aria-label") || a.textContent).trim().slice(0, 40)} → ${a.getAttribute("href")} | ${a.getAttribute("data-slot") === "button" ? "button" : "link"}`),
        text: [...document.querySelectorAll("main > section")].map((s, i) => { const c = s.cloneNode(true); c.querySelectorAll("[data-kloq-root]").forEach((k) => { if (k.querySelector(":scope > [data-kloq-live]")) k.remove(); }); return `s${i}: ` + c.innerText.replace(/\s+/g, " ").slice(0, 1500); }),
      };
    });
    const hrefs = [...new Set(rec[`flag-${flag}`].links.map((l) => l.split(" → ")[1].split(" | ")[0]))].filter((h) => h.startsWith("/"));
    const st = {};
    for (const h of hrefs) { const res = await fetch(`${BASE}${h}`, { redirect: "manual", headers: { cookie: `vercel-flag-overrides=${flagCookie[flag]}` } }); st[h] = res.status + (res.headers.get("location") ? ` → ${res.headers.get("location")}` : ""); }
    rec[`flag-${flag}`].status = st;
    for (const [n, i] of [["hero", 0], ["install", 6], ["outro", 7]]) await o.page.locator("main > section").nth(i).screenshot({ path: path.join(OUT, `verify-70-${n}-flag${flag}--light-1440.png`) });
    await o.ctx.close();
  }
  for (const [scheme, width] of [["dark", 1440], ["dark", 375], ["light", 375], ["light", 768]]) {
    for (const flag of ["on", "off"]) {
      const o = await open({ scheme, width, flag });
      await go(o.page, "/");
      await settle(o.page, 800);
      await scrollAll(o.page);
      await o.page.locator("main > section").nth(6).screenshot({ path: path.join(OUT, `verify-70-install-flag${flag}--${scheme}-${width}.png`) });
      if (flag === "on") {
        await o.page.locator("main > section").nth(0).screenshot({ path: path.join(OUT, `verify-71-hero--${scheme}-${width}.png`) });
        for (const [n, i] of [["physics", 1], ["quickadd", 2], ["keyboard", 3], ["scale", 4], ["themes", 5], ["outro", 7]]) await o.page.locator("main > section").nth(i).screenshot({ path: path.join(OUT, `verify-72-${n}--${scheme}-${width}.png`) });
        await o.page.locator("footer").screenshot({ path: path.join(OUT, `verify-73-footer--${scheme}-${width}.png`) });
      }
      await o.ctx.close();
    }
  }
  metrics.copy = rec;
  save();
  console.log("copy done");
}

/* ───────────────────────── scrollers and springs at phone width ───────────────────────── */

if (on("phone")) {
  const rec = {};
  for (const width of [375, 320]) {
    const o = await open({ scheme: "light", width, motion: true });
    const { page } = o;
    await go(page, "/");
    await settle(page, 800);
    await scrollAll(page);
    rec[`scrollers ${width}`] = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll("main *")) {
        if (el.closest("[data-kloq-root]:has(> [data-kloq-live])")) continue;
        const cs = getComputedStyle(el);
        if (!/(auto|scroll)/.test(cs.overflowX) || el.scrollWidth <= el.clientWidth + 1) continue;
        const b = el.getBoundingClientRect();
        out.push({ label: el.getAttribute("aria-label") || el.firstElementChild?.getAttribute("aria-label") || el.className.slice(0, 40), tag: el.tagName, scrollW: el.scrollWidth, clientW: el.clientWidth, over: el.scrollWidth - el.clientWidth, tabindex: el.getAttribute("tabindex"), role: el.getAttribute("role"), scrollbarW: cs.scrollbarWidth, barH: el.offsetHeight - el.clientHeight, x: [Math.round(b.left), Math.round(b.right)], mask: cs.maskImage !== "none", snap: cs.scrollSnapType });
      }
      return out;
    });
    const sect = page.locator("main > section").nth(5);
    await sect.scrollIntoViewIfNeeded();
    await page.locator("[aria-label='View']").scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -120));
    await page.waitForTimeout(400);
    await page.screenshot({ path: o.shot("80-themes-scrollers") });
    // keyboard reach: the last view and the last chip
    await page.locator("[aria-label='View'] [role=radio]").first().focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(500);
    rec[`view kbd ${width}`] = await page.evaluate(() => { const a = document.activeElement; const b = a.getBoundingClientRect(); const sc = a.closest(".overflow-x-auto").getBoundingClientRect(); return { focused: a.textContent.trim(), visible: b.left >= sc.left - 1 && b.right <= sc.right + 1, box: [Math.round(b.left), Math.round(b.right)], scroller: [Math.round(sc.left), Math.round(sc.right)] }; });
    await page.screenshot({ path: o.shot("81-view-control-year-focused") });
    const chips = page.locator("[aria-label='Theme'] button");
    await chips.last().focus();
    await page.waitForTimeout(400);
    rec[`chip kbd ${width}`] = await page.evaluate(() => { const a = document.activeElement; const b = a.getBoundingClientRect(); return { focused: a.textContent.trim(), visible: b.left >= 0 && b.right <= innerWidth, box: [Math.round(b.left), Math.round(b.right)] }; });
    await page.screenshot({ path: o.shot("82-chips-last-focused") });
    rec[`view vs calendar ${width}`] = await page.evaluate(() => ({ control: document.querySelector("[aria-label='View'] [aria-checked=true]")?.textContent.trim(), calendar: document.querySelector("main > section:nth-of-type(6) [role=region]")?.getAttribute("aria-label")?.slice(0, 40), calendarMenu: document.querySelector("main > section:nth-of-type(6) [data-slot=menu-trigger]")?.textContent.trim() }));
    // keyboard drawing
    const kb = page.locator("[aria-label^='A keyboard showing']");
    await kb.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -100));
    await page.waitForTimeout(300);
    await page.screenshot({ path: o.shot("83-keyboard-scroller") });
    // springs: tap a card (touch), then the Play button by keyboard
    const card = page.locator("[data-spring-card]").first();
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    const anims = () => page.evaluate(() => document.querySelector("[data-spring-card]").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
    const s = { idle: await anims() };
    await card.locator("h3").tap();
    await page.waitForTimeout(60);
    s.afterTapCard = await anims();
    await page.waitForTimeout(900);
    await card.getByRole("button").focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(60);
    s.afterEnterOnPlay = await anims();
    s.playButton = await card.getByRole("button").evaluate((b) => { const r = b.getBoundingClientRect(); const a = getComputedStyle(b, "::after"); return { w: Math.round(r.width), h: Math.round(r.height), after: a.content !== "none" ? `${a.width} x ${a.height}` : null, name: b.getAttribute("aria-label") }; });
    await page.waitForTimeout(250);
    await card.screenshot({ path: o.shot("84-spring-card-play-focus") });
    rec[`spring ${width}`] = s;
    rec[`overflow ${width}`] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: o.shot("85-full"), fullPage: true });
    await o.ctx.close();
  }
  metrics.phone = rec;
  save();
  console.log(JSON.stringify(rec, null, 1));
}

/* ───────────────────────── misc: design mode, fonts, 320 overflow evidence, tier island ───────────────────────── */

if (on("misc")) {
  const rec = {};
  for (const width of [1440, 768]) {
    const o = await open({ scheme: "light", width });
    const { page } = o;
    const fonts = [];
    page.on("requestfinished", (r) => { if (r.resourceType() === "font") fonts.push(decodeURIComponent(r.url().split("/").pop()).slice(0, 50)); });
    await go(page, "/");
    await page.waitForSelector("main > section:first-of-type [data-cal-event]", { timeout: 60_000 }).catch(() => {});
    await settle(page, 1200);
    rec[`fonts ${width}`] = { preloads: await page.evaluate(() => [...document.querySelectorAll("link[rel=preload][as=font]")].map((l) => l.href.split("/").pop().slice(0, 40))), requested: fonts, families: await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family + " " + f.weight).filter((v, i, a) => a.indexOf(v) === i)) };
    const btn = page.getByRole("button", { name: /design mode|⌥\s*D/ }).first();
    await btn.click();
    await page.waitForTimeout(900);
    rec[`design-mode ${width}`] = await page.evaluate(() => {
      const panel = document.querySelector("[data-design-panel], [data-kloq-design-panel], [aria-label*='esign mode']:not(button)");
      const header = document.querySelector("header").getBoundingClientRect();
      const toggle = [...document.querySelectorAll("button[aria-pressed]")].find((b) => /design mode|⌥/.test(b.textContent));
      const t = toggle?.getBoundingClientRect();
      const top = t ? document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2) : null;
      const navBtn = document.querySelector("header nav a");
      const nb = navBtn.getBoundingClientRect();
      const navTop = document.elementFromPoint(nb.left + nb.width / 2, nb.top + nb.height / 2);
      return { pressed: toggle?.getAttribute("aria-pressed"), toggleCovered: toggle ? !toggle.contains(top) : null, navCovered: !navBtn.contains(navTop), panelFound: Boolean(panel), headerBottom: Math.round(header.bottom) };
    });
    await page.screenshot({ path: o.shot("90-hero-design-mode-on") });
    await o.ctx.close();
  }
  {
    const o = await open({ scheme: "light", width: 320 });
    await go(o.page, "/");
    await settle(o.page, 800);
    const layer = o.page.locator("[aria-labelledby='keyboard-layer']");
    await layer.scrollIntoViewIfNeeded();
    await o.page.evaluate(() => window.scrollBy(0, -200));
    await o.page.waitForTimeout(300);
    rec["layer control 320"] = await layer.evaluate((el) => { const b = el.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width), viewport: innerWidth, docScrollWidth: document.documentElement.scrollWidth, parentOverflowX: getComputedStyle(el.parentElement).overflowX }; });
    await o.page.screenshot({ path: o.shot("51-layer-control-overflow") });
    await o.page.evaluate(() => window.scrollTo(document.documentElement.scrollWidth, scrollY));
    await o.page.waitForTimeout(200);
    rec["layer control 320"].scrollXReached = await o.page.evaluate(() => Math.round(scrollX));
    await o.page.screenshot({ path: o.shot("52-page-scrolled-sideways") });
    await o.ctx.close();
  }
  for (const scheme of ["light", "dark"]) {
    for (const flag of ["on", "off"]) {
      const o = await open({ scheme, width: 1440, flag });
      await go(o.page, "/");
      await settle(o.page, 600);
      const card = o.page.locator("#install [data-slot=card]").first();
      await card.scrollIntoViewIfNeeded();
      await o.page.evaluate(() => window.scrollBy(0, -150));
      await o.page.waitForTimeout(500);
      rec[`tier island ${scheme} flag-${flag}`] = await card.evaluate((el) => { const halves = [el.children[0], el.children[1].firstElementChild]; return halves.map((h) => ({ bg: getComputedStyle(h).backgroundColor, color: getComputedStyle(h).color, btn: h.querySelector("[data-slot=button]") ? getComputedStyle(h.querySelector("[data-slot=button]")).backgroundColor : null })).concat([{ cardBg: getComputedStyle(el).backgroundColor, pageBg: getComputedStyle(el.closest("section")).backgroundColor }]); });
      await card.screenshot({ path: path.join(OUT, `verify-91-tier-cards-flag${flag}--${scheme}-1440.png`) });
      await o.ctx.close();
    }
  }
  metrics.misc = rec;
  save();
  console.log(JSON.stringify(rec, null, 1));
}

/* ───────────────────────── graph: which kloq modules the document's own scripts carry (dev) ───────────────────────── */

if (on("graph")) {
  const html = await (await fetch(`${BASE}/`, { headers: { cookie: `vercel-flag-overrides=${flagCookie.on}` } })).text();
  const srcs = [...new Set([...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]))];
  let total = 0;
  const mods = new Set();
  for (const src of srcs) {
    const js = await (await fetch(BASE + src)).text();
    total += js.length;
    for (const m of js.matchAll(/"\[project\]\/(packages\/kloq\/src\/[^"\s]+?)\s*\[app-client\]/g)) mods.add(m[1]);
  }
  const list = [...mods].sort();
  const byDir = {};
  for (const m of list) byDir[m.split("/")[3]] = (byDir[m.split("/")[3]] ?? 0) + 1;
  metrics.graph = { note: "dev server, unminified", scripts: srcs.length, totalKB: Math.round(total / 1024), kloqModules: list.length, byDir, engine: list.filter((m) => /calendar-app|week-view|month-view|timeline\/|design-mode\/|event-block|agenda-view/.test(m)), calendarFiles: list.filter((m) => m.includes("/calendar/")) };
  save();
  console.log("graph", JSON.stringify(metrics.graph));
}

/* ───────────────────────── surfaces: recipes, loops under reduced motion, type scale ───────────────────────── */

if (on("surfaces")) {
  const rec = {};
  for (const [width, motion] of [[1440, false], [768, true]]) {
    const o = await open({ scheme: "light", width, motion });
    await go(o.page, "/");
    await settle(o.page, 1500);
    await scrollAll(o.page);
    rec[`${width} ${motion ? "motion" : "reduced"}`] = await o.page.evaluate(() => {
      const notLib = (el) => !el.closest("[data-kloq-root]:has(> [data-kloq-live])");
      const d = (sel, label) => [...document.querySelectorAll(sel)].slice(0, 2).map((el) => { const cs = getComputedStyle(el); return `${label}: radius ${cs.borderRadius} shadow ${cs.boxShadow.replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px,?\s*/g, "").slice(0, 90)} border ${cs.borderTopWidth}`; });
      return {
        surfaces: [...d("[data-spring-card]", "spring card"), ...d("#install [data-slot=card]", "tier card"), ...d("main [data-slot=frame]", "frame"), ...d("[data-slot=code-panes]", "code panes"), ...d("main .rounded-2xl.bg-popover", "cmdk surface")],
        loops: [...document.querySelectorAll(".landing-sweep, .landing-tick, [class*='animate-pulse']")].map((el) => `${String(el.className.baseVal ?? el.className).slice(0, 40)} → ${getComputedStyle(el).animationName}`),
        springCols: getComputedStyle(document.querySelector("[data-spring-card]").parentElement).gridTemplateColumns,
        fontSizes: [...new Set([...document.querySelectorAll("main *, header *, footer *")].filter((el) => notLib(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())).map((el) => getComputedStyle(el).fontSize))].sort((a, b) => parseFloat(a) - parseFloat(b)),
      };
    });
    if (width === 768) await o.page.locator("main > section").nth(1).screenshot({ path: o.shot("92-physics") });
    await o.ctx.close();
  }
  metrics.surfaces = rec;
  save();
  console.log("surfaces", JSON.stringify(rec));
}

await browser.close();
metrics.consoleErrors = [...(metrics.consoleErrors ?? []), ...allErrors];
save();
if (allErrors.length) console.log(`console errors this run: ${allErrors.length}`);
