// Round-3 independent re-audit probe for docs-examples.
//
//   MODE=sweep|gallery|interact|keys|tabs node screenshots/audit/_scripts/verify3-docs-examples.mjs
//   optional: ONLY=slug,slug  WIDTHS=320,375  SCHEMES=light,dark  REDUCED=1  SCEN=name,name (interact)
//   Motion is ALLOWED unless REDUCED=1. Each mode merges into verify-metrics-<mode>.json.
//
// Writes verify-* files only, under screenshots/audit/round-3/docs-examples/.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-3/docs-examples");
const MODE = process.env.MODE ?? "sweep";
const ONLY = process.env.ONLY?.split(",");
const WIDTHS = (process.env.WIDTHS ?? "320,360,375,768,1024,1440").split(",").map(Number);
const SCHEMES = (process.env.SCHEMES ?? "light,dark").split(",");
const REDUCED = !!process.env.REDUCED;
const HEIGHTS = { 320: 720, 360: 780, 375: 812, 768: 1024, 1024: 800, 1440: 900 };

export const EXAMPLES = [
  "booking-page",
  "team-schedule",
  "room-booking",
  "shift-roster",
  "conference-agenda",
  "app-shell",
  "server-sync",
  "range-fetching",
  "url-state",
  "custom-persistence",
  "ics-import-export",
  "custom-event-block",
  "multi-timezone",
  "linked-calendars",
  "recurring-events",
  "commands-and-keys",
  "quick-add-planner",
];
const num = (slug) => String(EXAMPLES.indexOf(slug) + 2).padStart(2, "0");
const wants = (s) => !ONLY || ONLY.includes(s);

const results = {};
const record = (key, value) => {
  results[key] = value;
};
const flush = () => {
  const file = path.join(OUT, `verify-metrics-${MODE}${process.env.PART ? `-${process.env.PART}` : ""}.json`);
  let prev = {};
  if (fs.existsSync(file)) prev = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...prev, ...results }, null, 1));
};

async function context(browser, scheme, w, extra = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: HEIGHTS[w] ?? 900 },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    permissions: ["clipboard-read", "clipboard-write"],
    ...(REDUCED ? { reducedMotion: "reduce" } : {}),
    ...extra,
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
    } catch {}
    window.__cls = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (!e.hadRecentInput)
            window.__cls.push({
              v: e.value,
              t: Math.round(e.startTime),
              src: (e.sources ?? []).slice(0, 2).map((x) => `${x.node?.nodeName?.toLowerCase() ?? "?"}.${String(x.node?.className ?? "").slice(0, 40)} h${Math.round(x.previousRect.height)}→${Math.round(x.currentRect.height)} y${Math.round(x.previousRect.y)}→${Math.round(x.currentRect.y)}`),
            });
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
  }, scheme);
  return ctx;
}

async function open(page, url, scheme) {
  await page
    .goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 90_000 })
    .catch(() => page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 120_000 }));
  await page.waitForLoadState("networkidle", { timeout: 45_000 }).catch(() => {});
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
  await Promise.race([page.evaluate(() => document.fonts.ready), page.waitForTimeout(8000)]).catch(() => {});
  if (scheme) {
    const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    if (dark !== (scheme === "dark")) await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), scheme === "dark");
  }
  await page.waitForTimeout(700);
}

async function waitMounted(page, slug) {
  const sel = `[data-example="${slug}"]`;
  await page.locator(sel).waitFor({ timeout: 30_000 }).catch(() => {});
  const attached = await page
    .locator(`${sel} [data-kloq-root]`)
    .first()
    .waitFor({ state: "attached", timeout: 45_000 })
    .then(() => true)
    .catch(() => false);
  const hydrated = await page
    .waitForFunction((s) => { const el = document.querySelector(`${s} [data-kloq-root]`); return !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber") || k.startsWith("__reactProps")); }, sel, { timeout: 45_000 })
    .then(() => true)
    .catch(() => false);
  return attached && hydrated;
}

async function shoot(page, target, name, w) {
  const file = path.join(OUT, `${name}.png`);
  const box = await target.boundingBox();
  if (!box) return;
  const vh = HEIGHTS[w] ?? 900;
  const tall = box.height > vh - 220;
  if (tall) {
    await page.setViewportSize({ width: w, height: Math.ceil(box.height) + 320 });
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(350);
  } else {
    await target.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
  }
  await target.screenshot({ path: file });
  if (tall) await page.setViewportSize({ width: w, height: vh });
}

const center = async (frame) => {
  await frame.evaluate((el) => el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight - 140 ? "start" : "center" }));
  await frame.evaluate((el) => {
    if (el.getBoundingClientRect().top < 80) scrollBy(0, el.getBoundingClientRect().top - 80);
  });
  await frame.page().waitForTimeout(150);
};

/** Geometry + contrast census of one frame, run in the page. */
const census = (sel) => {
  const frame = document.querySelector(sel);
  if (!frame) return null;
  const fr = frame.getBoundingClientRect();
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    // sr-only text and Base UI's hidden native inputs are not drawn
    if (r.width <= 1.5 || r.height <= 1.5) return false;
    if (el.tagName === "INPUT" && (el.getAttribute("aria-hidden") === "true" || el.tabIndex === -1) && s.position === "absolute") return false;
    return s.visibility !== "hidden" && s.display !== "none";
  };
  const name = (el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 48);
  const tagOf = (el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-slot") ? `[${el.getAttribute("data-slot")}]` : ""}`;
  const clipRect = (el) => {
    let l = -1e9, t = -1e9, r = 1e9, b = 1e9;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      const cx = s.overflowX !== "visible";
      const cy = s.overflowY !== "visible";
      if (cx || cy) {
        const pr = p.getBoundingClientRect();
        if (cx) { l = Math.max(l, pr.left); r = Math.min(r, pr.right); }
        if (cy) { t = Math.max(t, pr.top); b = Math.min(b, pr.bottom); }
      }
      if (p === frame) break;
    }
    return { l, t, r, b };
  };
  const scrollable = (el) => {
    for (let p = el.parentElement; p && p !== frame; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
      if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return true;
    }
    return false;
  };
  const controlSel = "button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=switch],[role=checkbox],[role=slider],[role=combobox],[role=tab],[role=radio]";
  const controls = [...frame.querySelectorAll(controlSel)].filter(vis);
  const inCal = (el) => !!el.closest("[data-cal-scroll],[data-cal-canvas],[data-slot=timeline],[data-kloq-timeline]");
  const clippedControls = [];
  const small = [];
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    const c = clipRect(el);
    const cutX = Math.max(c.l - r.left, r.right - c.r, 0);
    const cutY = Math.max(c.t - r.top, r.bottom - c.b, 0);
    const pastFrame = Math.max(fr.left - r.left, r.right - fr.right, 0);
    if (((cutX > 1 || cutY > 1) && !scrollable(el)) || pastFrame > 1)
      clippedControls.push({ el: tagOf(el), name: name(el), cutX: Math.round(cutX), cutY: Math.round(cutY), pastFrame: Math.round(pastFrame), inCal: inCal(el) });
    // hit area: the box plus an ::after that extends it
    const after = getComputedStyle(el, "::after");
    const grows = after.content !== "none" && after.position === "absolute";
    const lab = el.closest("label")?.getBoundingClientRect();
    if (!inCal(el) && (r.width < 24 || r.height < 24) && el.tagName !== "INPUT" && !grows && !(lab && lab.width >= 24 && lab.height >= 24))
      small.push({ el: tagOf(el), name: name(el), w: Math.round(r.width), h: Math.round(r.height), inKloq: !!el.closest(`${sel} [data-kloq-root]`) });
  }
  const pastEdge = [...frame.querySelectorAll("*")]
    .filter((el) => vis(el) && !scrollable(el))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.right > fr.right + 1 || r.left < fr.left - 1;
    })
    .slice(0, 10)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { el: tagOf(el), text: name(el), by: Math.round(Math.max(r.right - fr.right, fr.left - r.left)), cls: String(el.className?.baseVal ?? el.className).slice(0, 60) };
    });
  const truncated = [...frame.querySelectorAll("*")]
    .filter((el) => vis(el) && el.childElementCount === 0 && (el.textContent ?? "").trim().length > 0)
    .filter((el) => {
      const s = getComputedStyle(el);
      return el.scrollWidth > el.clientWidth + 1 && (s.overflowX !== "visible" || s.textOverflow === "ellipsis");
    })
    .map((el) => ({ text: name(el), shown: el.clientWidth, needs: el.scrollWidth, inEvent: !!el.closest("[data-cal-event]"), inCal: inCal(el), inKloq: !!el.closest(`${sel} [data-kloq-root]`), inTab: !!el.closest("[role=tablist]") }));
  // zero-width text: a truncate span squeezed to nothing never trips the test above
  const vanished = [...frame.querySelectorAll("span,p,button,label")]
    .filter((el) => el.childElementCount === 0 && (el.textContent ?? "").trim().length > 1)
    .filter((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && !el.closest("[aria-hidden=true],[hidden],[data-cal-event]") && r.height > 0 && r.width < 4 && !el.closest(".sr-only") && s.position !== "absolute";
    })
    .slice(0, 6)
    .map((el) => name(el));

  // contrast
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx2 = cv.getContext("2d", { willReadFrequently: true });
  const memo = new Map();
  const rgba = (c) => {
    if (memo.has(c)) return memo.get(c);
    cx2.clearRect(0, 0, 1, 1);
    cx2.fillStyle = "rgba(0,0,0,0)";
    cx2.fillStyle = c;
    cx2.fillRect(0, 0, 1, 1);
    const d = cx2.getImageData(0, 0, 1, 1).data;
    const v = [d[0], d[1], d[2], d[3] / 255];
    memo.set(c, v);
    return v;
  };
  const over = (top, bot) => {
    const a = top[3] + bot[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + bot[i] * bot[3] * (1 - top[3])) / a).concat(a);
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const bgOf = (el) => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 0.999) break;
    }
    let acc = rgba(getComputedStyle(document.documentElement).backgroundColor);
    if (acc[3] < 0.999) acc = document.documentElement.classList.contains("dark") ? [10, 10, 10, 1] : [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) acc = over(layers[i], acc);
    return acc;
  };
  const lowContrast = [];
  for (const el of frame.querySelectorAll("*")) {
    if (!vis(el)) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
    if (!own) continue;
    if (el.closest("[data-cal-event],[aria-hidden=true],:disabled,[aria-disabled=true],[data-disabled],pre,code")) continue;
    const s = getComputedStyle(el);
    let fg = rgba(s.color);
    if (fg[3] === 0) continue;
    let op = 1;
    for (let p = el; p && p !== frame.parentElement; p = p.parentElement) op *= parseFloat(getComputedStyle(p).opacity);
    const bg = bgOf(el);
    fg = over([fg[0], fg[1], fg[2], fg[3] * op], bg);
    const l1 = lum(fg), l2 = lum(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const size = parseFloat(s.fontSize);
    const big = size >= 24 || (size >= 18.66 && parseInt(s.fontWeight) >= 700);
    if (ratio < (big ? 3 : 4.5)) lowContrast.push({ text: name(el).slice(0, 30), ratio: Math.round(ratio * 100) / 100, size, op: Math.round(op * 100) / 100, inCal: inCal(el), inKloq: !!el.closest(`${sel} [data-kloq-root]`), el: tagOf(el) });
  }

  // toolbars (EX-39): every Kloq header and every Bar row — cut text, text under a control, control over control
  const rows = [...frame.querySelectorAll("[data-kloq-root] header, div.font-mono.flex-wrap.shrink-0")].filter(vis).map((h) => {
    const hr = h.getBoundingClientRect();
    const leaves = [...h.querySelectorAll("*")].filter((el) => el.childElementCount === 0 && (el.textContent ?? "").trim() && vis(el) && !el.closest("[aria-hidden=true]"));
    const cut = leaves.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible").map((el) => `${el.textContent.trim().slice(0, 24)} ${el.clientWidth}/${el.scrollWidth}`);
    const ctrls = [...h.querySelectorAll("button,[role=combobox],[role=radiogroup],[role=switch],[role=checkbox],input")].filter(vis);
    const crects = ctrls.map((c) => c.getBoundingClientRect());
    const hit = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const under = leaves
      .filter((el) => !el.closest("button,[role=combobox],[role=radiogroup]"))
      .map((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const t = r.getBoundingClientRect();
        const i = crects.findIndex((c) => hit(t, c));
        return i >= 0 ? `"${el.textContent.trim().slice(0, 28)}" overlaps ${name(ctrls[i]).slice(0, 20)} by ${Math.round(Math.min(t.right, crects[i].right) - Math.max(t.left, crects[i].left))}px` : null;
      })
      .filter(Boolean);
    const collide = [];
    for (let i = 0; i < ctrls.length; i++)
      for (let j = i + 1; j < ctrls.length; j++)
        if (!ctrls[i].contains(ctrls[j]) && !ctrls[j].contains(ctrls[i]) && hit(crects[i], crects[j])) collide.push(`${name(ctrls[i]).slice(0, 16)} × ${name(ctrls[j]).slice(0, 16)}`);
    const outside = leaves.filter((el) => { const r = el.getBoundingClientRect(); return r.right > hr.right + 1 || r.left < hr.left - 1; }).map((el) => el.textContent.trim().slice(0, 24));
    const title = h.querySelector("[data-title-form]") ? h.querySelector("[data-title-form]").closest("span.relative")?.querySelector("button") : null;
    return {
      kind: h.tagName === "HEADER" ? "toolbar" : "bar",
      h: Math.round(hr.height),
      w: Math.round(hr.width),
      cut,
      under,
      collide,
      outside,
      title: title ? { text: title.textContent.trim(), w: Math.round(title.getBoundingClientRect().width), sw: title.scrollWidth, cw: title.clientWidth } : null,
      text: h.textContent.replace(/\s+/g, " ").trim().slice(0, 70),
    };
  });

  // frame header (EX-37)
  const tablist = frame.querySelector("[role=tablist]");
  const scroller = tablist?.parentElement;
  const restart = frame.querySelector('button[aria-label="Restart preview"]');
  const rr = restart?.getBoundingClientRect();
  const sc = scroller ? getComputedStyle(scroller) : null;
  const header = {
    tabs: tablist ? [...tablist.querySelectorAll("[role=tab]")].map((t) => { const r = t.getBoundingClientRect(); const pr = scroller.getBoundingClientRect(); return { t: t.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), hiddenBy: Math.round(Math.max(r.right - pr.right, pr.left - r.left, 0)) }; }) : [],
    scroller: scroller ? { cw: scroller.clientWidth, sw: scroller.scrollWidth, overflowX: sc.overflowX, mask: sc.maskImage !== "none" ? sc.maskImage.slice(0, 60) : "none", scrollbar: sc.scrollbarWidth, h: Math.round(scroller.getBoundingClientRect().height), tabIndex: scroller.tabIndex } : null,
    restart: rr ? { w: Math.round(rr.width), h: Math.round(rr.height), pastFrame: Math.round(rr.right - fr.right), title: restart.getAttribute("title") } : null,
    headerH: Math.round(frame.querySelector("[role=tablist]")?.closest("div.flex-wrap")?.getBoundingClientRect().height ?? 0),
  };

  const blocks = [...frame.querySelectorAll("[data-cal-event]")].filter(vis).map((el) => Math.round(el.getBoundingClientRect().width));
  return {
    frame: { x: Math.round(fr.left), w: Math.round(fr.width), h: Math.round(fr.height) },
    doc: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
    controls: controls.length,
    clippedControls,
    pastEdge,
    small,
    truncated: truncated.filter((t) => !t.inEvent).slice(0, 14),
    truncatedEvents: truncated.filter((t) => t.inEvent).length,
    vanished,
    lowContrast: lowContrast.sort((a, b) => a.ratio - b.ratio).slice(0, 10),
    rows,
    header,
    blocks: { n: blocks.length, minW: blocks.length ? Math.min(...blocks) : null },
    grids: [...frame.querySelectorAll("[data-cal-scroll]")].map((g) => Math.round(g.getBoundingClientRect().height)),
    kloqBoxes: [...frame.querySelectorAll("[data-kloq-root]")].map((g) => `${Math.round(g.getBoundingClientRect().width)}x${Math.round(g.getBoundingClientRect().height)}`),
    views: [...frame.querySelectorAll("[data-kloq-root] header button[aria-label$='calendar view']")].map((b) => b.textContent.trim()),
    dayCols: frame.querySelectorAll("[data-cal-day-header] > *").length || null,
    hint: [...frame.querySelectorAll("[data-dm-hint]")].map((h) => Math.round(h.getBoundingClientRect().height)),
    cls: Math.round(window.__cls.reduce((a, e) => a + e.v, 0) * 1000) / 1000,
    shifts: window.__cls.filter((e) => e.v > 0.01).slice(0, 4),
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    anims: document.getAnimations().filter((a) => a.effect?.target?.closest?.(sel) && a.playState === "running").map((a) => `${a.animationName ?? a.constructor.name}:${a.effect.target.tagName.toLowerCase()}`).slice(0, 6),
  };
};

// ───────────────────────────────────────────────────────────────── sweep
async function sweep(browser) {
  const tag = REDUCED ? "|reduced" : "";
  for (const scheme of SCHEMES)
    for (const w of WIDTHS) {
      const ctx = await context(browser, scheme, w);
      const page = await ctx.newPage();
      let errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
      for (const slug of EXAMPLES) {
        if (!wants(slug)) continue;
        errors = [];
        await open(page, `/docs/examples/${slug}`, scheme);
        const mounted = await waitMounted(page, slug);
        await page.waitForTimeout(1100);
        const sel = `[data-example="${slug}"]`;
        const c = await page.evaluate(census, sel).catch((e) => ({ FAILED: String(e.message).slice(0, 200) }));
        record(`${slug}|${scheme}|${w}${tag}`, { mounted, ...c, errors: [...new Set(errors)] });
        if (!REDUCED || process.env.SHOTS) await shoot(page, page.locator(sel), `verify-${num(slug)}-${slug}-default${REDUCED ? "-reduced" : ""}--${scheme}-${w}`, w).catch(() => {});
        flush();
      }
      for (const [n, url, name] of [
        ["19", "/docs/constraints", "constraints-demo"],
        ["20", "/docs/quick-add-input", "quick-add-input-demo"],
      ]) {
        if (!wants(name)) continue;
        errors = [];
        await open(page, url, scheme);
        const fsel = name === "constraints-demo" ? "[data-doc-demo]" : "main .not-prose.rounded-xl.shadow-sm:has(input)";
        const frame = page.locator(fsel).first();
        await frame.scrollIntoViewIfNeeded().catch(() => {});
        await page.waitForTimeout(1400);
        await page.evaluate((q) => document.querySelector(q)?.setAttribute("data-verify-frame", ""), fsel);
        const c = await page.evaluate(census, "[data-verify-frame]").catch((e) => ({ FAILED: String(e.message).slice(0, 200) }));
        record(`${name}|${scheme}|${w}${tag}`, { ...c, errors: [...new Set(errors)] });
        if (!REDUCED || process.env.SHOTS) await shoot(page, frame, `verify-${n}-${name}-default${REDUCED ? "-reduced" : ""}--${scheme}-${w}`, w).catch(() => {});
        flush();
      }
      await ctx.close();
    }
}

// ───────────────────────────────────────────────────────────────── gallery
async function gallery(browser) {
  for (const scheme of SCHEMES)
    for (const w of WIDTHS) {
      const ctx = await context(browser, scheme, w, { deviceScaleFactor: w < 500 ? 2 : 1 });
      const page = await ctx.newPage();
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
      await open(page, "/docs/examples", scheme);
      const urlBefore = page.url();
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      let peakRoots = 0;
      for (let y = 0; y < height; y += (HEIGHTS[w] ?? 900) * 0.7) {
        await page.evaluate((to) => window.scrollTo(0, to), y);
        await page.waitForTimeout(250);
        peakRoots = Math.max(peakRoots, await page.evaluate(() => document.querySelectorAll("main [data-kloq-root],[data-cal-canvas],[data-cal-event]").length));
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      const cards = await page.evaluate(() => {
        const out = [];
        const list = document.querySelector("section[aria-labelledby^='examples-'] ul");
        const cols = list ? getComputedStyle(list).gridTemplateColumns.split(" ").length : null;
        const container = document.querySelector(".\\@container.not-prose");
        for (const a of document.querySelectorAll("li a[href^='/docs/examples/']")) {
          const li = a.closest("li");
          const thumb = li.querySelector(".h-44");
          const r = li.getBoundingClientRect();
          const tr = thumb?.getBoundingClientRect();
          const all = thumb ? [...thumb.querySelectorAll("*")] : [];
          const vis = (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
          const cutNodes = all.filter((el) => { const e = el.getBoundingClientRect(); return e.width > 0 && (e.right > tr.right + 1 || e.bottom > tr.bottom + 1 || e.left < tr.left - 1); }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} "${el.textContent.trim().slice(0, 16)}"`);
          const texts = all.filter((el) => el.childElementCount === 0 && el.textContent.trim());
          const truncated = texts.filter((el) => el.scrollWidth > el.clientWidth + 1 || !vis(el)).map((el) => `${el.textContent.trim().slice(0, 28)} ${el.clientWidth}/${el.scrollWidth}`);
          // text boxes that overlap another text box or a drawn bar
          const tr2 = texts.filter(vis).map((el) => { const rg = document.createRange(); rg.selectNodeContents(el); return [el, rg.getBoundingClientRect()]; });
          const overlap = [];
          for (let i = 0; i < tr2.length; i++)
            for (let j = i + 1; j < tr2.length; j++) {
              const [a1, b1] = [tr2[i][1], tr2[j][1]];
              if (a1.left < b1.right - 1 && a1.right > b1.left + 1 && a1.top < b1.bottom - 1 && a1.bottom > b1.top + 1) overlap.push(`${tr2[i][0].textContent.trim().slice(0, 14)} × ${tr2[j][0].textContent.trim().slice(0, 14)}`);
            }
          const chips = [...li.querySelectorAll("[data-slot=card-panel] > *")];
          const chipRows = new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top))).size;
          const desc = li.querySelector("[data-slot=card-description]");
          out.push({ slug: a.getAttribute("href").split("/").pop(), w: Math.round(r.width), h: Math.round(r.height), cutNodes: cutNodes.slice(0, 5), truncated, overlap: overlap.slice(0, 5), chipRows, chips: chips.length, cols, containerW: container ? Math.round(container.getBoundingClientRect().width) : null, descLines: desc ? Math.round(desc.getBoundingClientRect().height / parseFloat(getComputedStyle(desc).lineHeight)) : null });
        }
        return out;
      });
      const groups = page.locator("section[aria-labelledby^='examples-'] ul");
      const n = await groups.count();
      for (let i = 0; i < n; i++) {
        const g = groups.nth(i);
        const box = await g.boundingBox();
        await page.setViewportSize({ width: w, height: Math.min(Math.ceil(box.height) + 200, 7000) });
        await g.scrollIntoViewIfNeeded();
        await page.waitForTimeout(250);
        await g.screenshot({ path: path.join(OUT, `verify-01-gallery-group-${i + 1}--${scheme}-${w}.png`) });
      }
      record(`gallery|${scheme}|${w}`, {
        urlMutated: urlBefore !== page.url(),
        peakRoots,
        cols: cards[0]?.cols,
        containerW: cards[0]?.containerW,
        cardW: [...new Set(cards.map((c) => c.w))],
        cardH: [Math.min(...cards.map((c) => c.h)), Math.max(...cards.map((c) => c.h))],
        cut: cards.filter((c) => c.cutNodes.length).map((c) => `${c.slug}: ${c.cutNodes.join(" | ")}`),
        truncated: cards.filter((c) => c.truncated.length).map((c) => `${c.slug}: ${c.truncated.join(" | ")}`),
        overlap: cards.filter((c) => c.overlap.length).map((c) => `${c.slug}: ${c.overlap.join(" | ")}`),
        chipRows: cards.map((c) => `${c.slug}:${c.chipRows}/${c.chips}`),
        descLines: cards.map((c) => c.descLines),
        doc: await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })),
        cls: await page.evaluate(() => Math.round(window.__cls.reduce((a, e) => a + e.v, 0) * 1000) / 1000),
        errors: [...new Set(errors)],
      });
      flush();
      await ctx.close();
    }
}

// ───────────────────────────────────────────────────────────────── interact
const SCEN = process.env.SCEN?.split(",");
const viewOf = (sel) => {
  const f = document.querySelector(sel);
  const trig = f.querySelector("[data-kloq-root] header button[aria-label$='calendar view']");
  const titleBtn = f.querySelector("[data-kloq-root] header [data-title-form]")?.closest("span.relative")?.querySelector("button");
  const heads = f.querySelectorAll("[data-cal-day-header] > *").length;
  return {
    url: location.search,
    switcher: trig?.textContent.trim() ?? null,
    title: titleBtn?.textContent.trim() ?? null,
    cols: f.querySelectorAll("[data-cal-canvas] [data-cal-col], [data-cal-canvas] > [data-day]").length || heads || null,
    month: !!f.querySelector("[data-cal-month], [data-slot=month-grid], [role=grid][aria-label*='Month' i]"),
    readout: [...f.querySelectorAll("div.font-mono")].find((d) => /view=/.test(d.textContent))?.querySelector("span")?.textContent ?? null,
    len: history.length,
    calls: window.__hist ? [...window.__hist] : null,
    box: Math.round(f.querySelector("[data-kloq-root]").getBoundingClientRect().width),
  };
};

async function pickView(page, frame, label) {
  await frame.locator("[data-kloq-root] header button[aria-label$='calendar view']").click();
  await page.waitForTimeout(350);
  const item = page.locator("[role=menuitemradio]", { hasText: label }).first();
  const disabled = await item.getAttribute("aria-disabled").catch(() => null);
  if (disabled === "true" || !(await item.count())) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    return false;
  }
  await item.click();
  await page.waitForTimeout(600);
  return true;
}
const stepBtn = (frame, dir) => frame.locator(`[data-kloq-root] header button[aria-label^='${dir}' i]`).first();

const SCENARIOS = {
  // EX-20 — url-state: URL, rendered view and history must agree
  "url-state": async ({ page, frame, sel, out, snap, w, ctx }) => {
    await ctx.addInitScript(() => {
      window.__hist = [];
      for (const k of ["pushState", "replaceState"]) {
        const orig = history[k].bind(history);
        history[k] = (s, t, u) => {
          if (typeof u === "string" && u.startsWith("?")) window.__hist.push(`${k === "pushState" ? "push" : "replace"} ${u}`);
          return orig(s, t, u);
        };
      }
    });
    const read = () => page.evaluate(viewOf, sel);
    const go = async (url) => {
      await open(page, url, "light");
      await waitMounted(page, "url-state");
      await page.waitForTimeout(900);
      await center(frame);
    };
    // 1. arrive from the gallery so Back has somewhere to go
    await open(page, "/docs/examples", "light");
    await go("/docs/examples/url-state");
    out.bare = await read();
    await snap("bare");
    // quiet? a collapse that keeps rewriting the entry would show as calls piling up
    await page.waitForTimeout(2500);
    out.bareQuiet = (await read()).calls.length - out.bare.calls.length;
    // 2. three dates forward
    out.steps = [];
    for (let i = 0; i < 3; i++) {
      await stepBtn(frame, "Next").click();
      await page.waitForTimeout(500);
      const r = await read();
      out.steps.push({ url: r.url, title: r.title, len: r.len });
    }
    // 3. back three times → the entry we started on; a fourth leaves the page
    out.backs = [];
    for (let i = 0; i < 3; i++) {
      await page.goBack({ waitUntil: "commit" }).catch(() => {});
      await page.waitForTimeout(700);
      const r = await read().catch(() => ({ url: "LEFT " + page.url() }));
      out.backs.push({ url: r.url, title: r.title, switcher: r.switcher, path: new URL(page.url()).pathname });
    }
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(1200);
    out.fourthBack = page.url().replace(BASE, "");
    await page.goForward({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(1500);
    await waitMounted(page, "url-state");
    await page.waitForTimeout(800);
    out.forwardAgain = await read().catch((e) => String(e.message).slice(0, 100));
    // 4. switch view, then step, then back
    await go("/docs/examples/url-state");
    const before = await read();
    out.viewSwitch = { before: { url: before.url, len: before.len } };
    const target = w >= 1000 ? "Month" : "Schedule";
    out.viewSwitch.picked = await pickView(page, frame, target);
    let r = await read();
    out.viewSwitch.after = { url: r.url, len: r.len, switcher: r.switcher };
    await snap(`view-${target.toLowerCase()}`);
    await stepBtn(frame, "Next").click();
    await page.waitForTimeout(500);
    r = await read();
    out.viewSwitch.afterNext = { url: r.url, len: r.len, switcher: r.switcher };
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(700);
    r = await read();
    out.viewSwitch.afterBack = { url: r.url, len: r.len, switcher: r.switcher, title: r.title };
    // 5. reload on explicit URLs
    out.reloads = {};
    for (const q of ["?view=week&date=2026-11-04", "?view=day&date=2026-11-04", "?view=month&date=2026-11-04", "?view=3&date=2026-11-04", "?view=agenda&date=2026-11-04", "?view=bogus&date=2026-02-31"]) {
      await go(`/docs/examples/url-state${q}`);
      r = await read();
      out.reloads[q] = { url: r.url, switcher: r.switcher, title: r.title, cols: r.cols, calls: r.calls };
    }
    // 6. resize across the breakpoint with history in play
    const other = w >= 1000 ? 375 : 1440;
    await go("/docs/examples/url-state?view=week&date=2026-11-04");
    const a = await read();
    await stepBtn(frame, "Next").click();
    await page.waitForTimeout(500);
    const b = await read();
    await page.setViewportSize({ width: other, height: HEIGHTS[other] });
    await page.waitForTimeout(1200);
    const c = await read();
    await shoot(page, frame, `verify-10-url-state-resized-to-${other}--light-${w}`, other).catch(() => {});
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(900);
    const d = await read();
    await shoot(page, frame, `verify-10-url-state-resized-to-${other}-then-back--light-${w}`, other).catch(() => {});
    await page.waitForTimeout(1500);
    const d2 = await read();
    await page.goForward({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(900);
    const e = await read();
    await page.setViewportSize({ width: w, height: HEIGHTS[w] });
    await page.waitForTimeout(1200);
    const f = await read();
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(900);
    const g = await read();
    const slim = (x) => ({ url: x.url, switcher: x.switcher, title: x.title, cols: x.cols, readout: x.readout, len: x.len, box: x.box });
    out.resize = { start: slim(a), afterNext: slim(b), resized: slim(c), back: slim(d), backSettled: slim(d2), forward: slim(e), resizedHome: slim(f), backHome: slim(g), calls: g.calls };
    // 7. reload after a collapse: is the intent gone?
    if (w < 1000) {
      await go("/docs/examples/url-state?view=week&date=2026-11-04");
      const n1 = await read();
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitMounted(page, "url-state");
      await page.waitForTimeout(900);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(1200);
      const n2 = await read();
      out.reloadThenWiden = { narrow: slim(n1), wideAfterReload: slim(n2) };
      await page.setViewportSize({ width: w, height: HEIGHTS[w] });
    }
    // 8. copy link
    await go("/docs/examples/url-state");
    await frame.getByRole("button", { name: /Copy link/ }).click();
    await page.waitForTimeout(300);
    out.copied = { clip: await page.evaluate(() => navigator.clipboard.readText()).catch((e2) => String(e2)), href: page.url() };
  },

  // EX-40 — ICS
  "ics-import-export": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const status = () => frame.locator("div.font-mono[role=status]").innerText().then((t) => t.replace(/\s+/g, " ").trim());
    const state = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const st = f.querySelector("div.font-mono[role=status]");
        const ids = new Set([...f.querySelectorAll("[data-cal-event]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getAttribute("data-cal-event")));
        return {
          button: [...f.querySelectorAll("button")].find((b) => /^Export/.test(b.textContent.trim()))?.textContent.trim(),
          status: st.textContent.replace(/\s+/g, " ").trim(),
          tick: !!([...st.querySelectorAll("span")].find((x) => x.textContent.trim() === "✓")),
          eventsInDom: ids.size,
          ids: [...ids],
          pane: !!f.querySelector("[data-code-pane]"),
          paneTitle: f.querySelector("[data-code-pane]")?.textContent.trim().slice(0, 24) ?? null,
          title: f.querySelector("[data-kloq-root] header [data-title-form]")?.closest("span.relative")?.querySelector("button")?.textContent.trim(),
          switcher: f.querySelector("[data-kloq-root] header button[aria-label$='calendar view']")?.textContent.trim(),
          grid: Math.round(f.querySelector("[data-cal-scroll]")?.getBoundingClientRect().height ?? 0),
          file: [...f.querySelectorAll("input[type=file]")].map((i) => ({ hidden: i.hidden, display: getComputedStyle(i).display, aria: i.getAttribute("aria-label"), accept: i.accept })),
        };
      }, sel);
    const exportNow = async () => {
      const dl = page.waitForEvent("download", { timeout: 2500 }).catch(() => null);
      await frame.locator("button", { hasText: /^Export visible/ }).click();
      const download = await dl;
      await page.waitForTimeout(350);
      let vevents = null, name = null, summaries = null;
      if (download) {
        name = download.suggestedFilename();
        const p = await download.path();
        const text = fs.readFileSync(p, "utf8");
        vevents = (text.match(/BEGIN:VEVENT/g) ?? []).length;
        summaries = [...text.matchAll(/SUMMARY:(.*)/g)].map((m) => m[1].trim());
      }
      return { ...(await state()), downloaded: name, vevents, summaries };
    };
    out.initial = await state();
    out.emptyExport = await exportNow();
    await snap("empty-export");
    await frame.getByRole("button", { name: "Import sample feed" }).click();
    await page.waitForTimeout(900);
    out.imported = await state();
    await snap("imported");
    out.exported = await exportNow();
    await snap("exported");
    await frame.getByRole("button", { name: "Import sample feed" }).click();
    await page.waitForTimeout(500);
    out.reimport = await state();
    // step to a neighbouring range and export again
    await stepBtn(frame, "Next").click();
    await page.waitForTimeout(600);
    out.nextRange = await exportNow();
    await stepBtn(frame, "Previous").click();
    await page.waitForTimeout(600);
    // other views name the button
    out.views = {};
    for (const v of ["Month", "3 days", "Schedule", "Day", "Week"]) {
      if (!(await pickView(page, frame, v))) { out.views[v] = "unavailable"; continue; }
      const ex = await exportNow();
      out.views[v] = { button: ex.button, status: ex.status, downloaded: ex.downloaded, vevents: ex.vevents, eventsInDom: ex.eventsInDom };
    }
    // a file of your own that lands far away
    const far = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:far-1", "DTSTART:20270315T100000", "DTEND:20270315T110000", "SUMMARY:Far away", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    await frame.locator("input[type=file]").setInputFiles({ name: "far.ics", mimeType: "text/calendar", buffer: Buffer.from(far) });
    await page.waitForTimeout(900);
    out.farImport = await state();
    await snap("far-import");
  },

  // EX-45 — conference sheet
  "conference-agenda": async ({ page, frame, sel, out, snap, w }) => {
    await center(frame);
    const rows = frame.locator("[data-cal-event]");
    const dialogs = () => page.locator("[role=dialog]").count();
    const sample = async (ms) => {
      const t0 = Date.now();
      const seen = [];
      for (const at of ms) {
        const wait = at - (Date.now() - t0);
        if (wait > 0) await page.waitForTimeout(wait);
        seen.push([at, await dialogs()]);
      }
      return seen;
    };
    const residue = () =>
      page.evaluate((s) => ({
        dialogs: document.querySelectorAll("[role=dialog]").length,
        backdrops: document.querySelectorAll("[data-slot=sheet-backdrop]").length,
        inert: [...document.body.children].filter((c) => c.hasAttribute("inert") || c.getAttribute("aria-hidden") === "true" || c.hasAttribute("data-base-ui-inert")).length,
        htmlOverflow: getComputedStyle(document.documentElement).overflow,
        bodyOverflow: getComputedStyle(document.body).overflow,
        selected: document.querySelectorAll(`${s} [data-cal-event][data-selected], ${s} [data-cal-event][aria-pressed=true], ${s} [data-cal-event][aria-current=true]`).length,
        focus: (() => { const a = document.activeElement; return `${a?.tagName.toLowerCase()} "${(a?.getAttribute("aria-label") ?? a?.textContent ?? "").trim().slice(0, 30)}" inFrame=${!!a?.closest(s)}`; })(),
      }), sel);
    const title = () => page.evaluate(() => document.querySelector("[role=dialog] [data-slot=sheet-title]")?.textContent ?? null);
    // Escape
    await rows.first().click();
    await page.waitForTimeout(700);
    out.openTitle = await title();
    await snap("sheet-open");
    await page.screenshot({ path: path.join(OUT, `verify-06-conference-agenda-sheet-page--light-${w}.png`) });
    await page.keyboard.press("Escape");
    out.escape = await sample([30, 80, 150, 300, 700]);
    out.afterEscape = await residue();
    // close button
    await rows.first().click();
    await page.waitForTimeout(700);
    const closeBtn = page.locator("[role=dialog] button[aria-label='Close'], [role=dialog] [data-slot=sheet-close]").first();
    out.closeButton = { exists: (await closeBtn.count()) > 0 };
    if (out.closeButton.exists) {
      await closeBtn.click();
      out.closeButton.seen = await sample([30, 80, 150, 300, 700]);
      out.closeButton.after = await residue();
    }
    // outside press
    await rows.first().click();
    await page.waitForTimeout(700);
    await page.mouse.click(12, 200);
    out.outside = { seen: await sample([30, 150, 700]), after: await residue() };
    // keyboard open + focus return
    await rows.nth(1).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
    out.kbdOpen = { title: await title(), focusIn: await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]")) };
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    out.kbdClose = await residue();
    // another session while the first is closing
    await rows.first().click();
    await page.waitForTimeout(700);
    const first = await title();
    const second = rows.nth(2);
    const sb = await second.boundingBox();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(40);
    await page.mouse.click(sb.x + Math.min(60, sb.width / 2), sb.y + sb.height / 2);
    const seen = await sample([60, 200, 500, 1000]);
    out.selectWhileClosing = { first, seen, titleAfter: await title(), after: await residue() };
    await snap("select-while-closing");
    if (await dialogs()) { await page.keyboard.press("Escape"); await page.waitForTimeout(800); }
    // the same by keyboard only: Escape, then Enter on the row focus returned to, 40ms later
    await rows.first().focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(40);
    await rows.nth(2).focus().catch(() => {});
    await page.keyboard.press("Enter");
    const seenK = await sample([60, 200, 500, 1000]);
    out.reopenWhileClosingKbd = { seen: seenK, titleAfter: await title(), after: await residue() };
    if (await dialogs()) { await page.keyboard.press("Escape"); await page.waitForTimeout(800); }
    // rapid open / close
    for (let i = 0; i < 5; i++) {
      await rows.first().focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(60);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(1200);
    out.rapid = await residue();
    // does it still open afterwards?
    await rows.first().click();
    await page.waitForTimeout(700);
    out.opensAfterRapid = { dialogs: await dialogs(), title: await title() };
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    // timetable
    await frame.getByRole("radio", { name: "Timetable" }).click();
    await page.waitForTimeout(800);
    await snap("timetable");
    out.timetable = await page.evaluate(census, sel).then((c) => ({ rows: c.rows, clipped: c.clippedControls, pastEdge: c.pastEdge }));
  },

  // EX-30 — booking form
  "booking-page": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const freeSlot = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const canvas = f.querySelector("[data-cal-canvas]");
        const scroll = f.querySelector("[data-cal-scroll]").getBoundingClientRect();
        const c = canvas.getBoundingClientRect();
        for (let col = 2; col >= 0; col--) {
          const x = c.left + (c.width / 3) * (col + 0.5);
          for (let y = Math.max(c.top, scroll.top) + 30; y < Math.min(c.bottom, scroll.bottom) - 60; y += 12) {
            const el = document.elementFromPoint(x, y);
            if (!el || el.closest("[data-cal-event],[data-cal-blocked],[data-kloq-unavailable],[data-disabled]")) continue;
            return { x, y };
          }
        }
        return null;
      }, sel);
    const tryPick = async () => {
      const c = await page.evaluate((s) => { const r = document.querySelector(`${s} [data-cal-canvas]`).getBoundingClientRect(); const sc = document.querySelector(`${s} [data-cal-scroll]`).getBoundingClientRect(); return { l: r.left, w: r.width, t: Math.max(r.top, sc.top), b: Math.min(r.bottom, sc.bottom) }; }, sel);
      for (let col = 2; col >= 0; col--)
        for (let y = c.t + 30; y < c.b - 50; y += 24) {
          await page.mouse.click(c.l + (c.w / 3) * (col + 0.5), y);
          await page.waitForTimeout(150);
          if (await frame.locator("input[name=name]").count()) return true;
        }
      return false;
    };
    out.picked = await tryPick();
    void freeSlot;
    const formState = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const form = f.querySelector("form");
        const name = f.querySelector("input[name=name]");
        const email = f.querySelector("input[name=email]");
        const cal = f.querySelector("[data-kloq-root]").getBoundingClientRect();
        return {
          form: !!form,
          noValidate: form?.noValidate,
          ariaInvalid: [name?.getAttribute("aria-invalid"), email?.getAttribute("aria-invalid")],
          dataInvalid: [...f.querySelectorAll("[data-slot=field]")].map((x) => x.hasAttribute("data-invalid")),
          errors: [...f.querySelectorAll("[data-slot=field-error]")].filter((e) => e.getBoundingClientRect().height > 0).map((e) => `${e.textContent.trim()} [${getComputedStyle(e).color}] ${getComputedStyle(e).fontSize}`),
          describedBy: [name, email].map((i) => { const id = i?.getAttribute("aria-describedby"); return id ? !!document.getElementById(id.split(" ")[0]) : false; }),
          border: [name, email].map((i) => i ? getComputedStyle(i.closest("[data-slot=input-control]") ?? i.parentElement).borderColor : null),
          focused: document.activeElement?.getAttribute("name") ?? document.activeElement?.tagName,
          labelsFor: [...f.querySelectorAll("form label")].map((l) => !!l.htmlFor && !!document.getElementById(l.htmlFor)),
          calH: Math.round(cal.height),
          aside: f.querySelector("aside").textContent.replace(/\s+/g, " ").trim().slice(0, 140),
        };
      }, sel);
    if (!out.picked) return;
    out.formOpen = await formState();
    await snap("form-open");
    await frame.getByRole("button", { name: "Confirm" }).click();
    await page.waitForTimeout(500);
    out.emptySubmit = await formState();
    await snap("empty-submit");
    await frame.locator("input[name=name]").fill("Ada Lovelace");
    await frame.locator("input[name=email]").fill("not-an-email");
    await frame.getByRole("button", { name: "Confirm" }).click();
    await page.waitForTimeout(500);
    out.badEmail = await formState();
    await snap("bad-email");
    await frame.locator("input[name=email]").fill("ada@example.com");
    await page.waitForTimeout(300);
    out.afterFix = await formState();
    await frame.locator("input[name=email]").press("Enter");
    await page.waitForTimeout(600);
    out.confirmed = await formState();
    await snap("confirmed");
    // cancel path
    await frame.getByRole("button", { name: "Book another" }).click().catch(() => {});
    await page.waitForTimeout(300);
    out.pickedAgain = await tryPick();
    if (out.pickedAgain) {
      await frame.getByRole("button", { name: "Confirm" }).click();
      await page.waitForTimeout(300);
      await frame.getByRole("button", { name: "Cancel" }).click();
      await page.waitForTimeout(400);
      out.cancelWithErrors = (await frame.locator("input[name=name]").count()) === 0;
    }
  },

  // EX-43 — planner mirror + parser
  "quick-add-planner": async ({ page, frame, sel, out, snap, w }) => {
    await center(frame);
    const input = frame.locator("input[aria-label^='Plan an event']");
    const measure = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const input = f.querySelector("input[aria-label^='Plan an event']");
        const mirror = input.closest("div.relative").querySelector("[aria-hidden]");
        const is = getComputedStyle(input);
        const ms = getComputedStyle(mirror);
        const ir = input.getBoundingClientRect();
        const mr = mirror.getBoundingClientRect();
        const c = document.createElement("canvas").getContext("2d");
        c.font = `${is.fontWeight} ${is.fontSize} ${is.fontFamily}`;
        c.letterSpacing = is.letterSpacing;
        let offset = 0;
        const spans = [...mirror.querySelectorAll("span")].map((sp) => {
          const expected = ir.left + parseFloat(is.borderLeftWidth) + parseFloat(is.paddingLeft) + c.measureText(input.value.slice(0, offset)).width - input.scrollLeft;
          const r = sp.getBoundingClientRect();
          const cs = getComputedStyle(sp);
          const row = { text: sp.textContent.slice(0, 22), under: cs.textDecorationLine, style: cs.textDecorationStyle, bg: cs.backgroundColor, dx: Math.round((r.left - expected) * 10) / 10 };
          offset += sp.textContent.length;
          return row;
        });
        return {
          value: input.value.slice(0, 40),
          box: { dx: Math.round((mr.left - ir.left) * 10) / 10, dy: Math.round((mr.top - ir.top) * 10) / 10, dw: Math.round((mr.width - ir.width) * 10) / 10, dh: Math.round((mr.height - ir.height) * 10) / 10 },
          input: { font: `${is.fontSize}/${is.lineHeight} ${is.fontFamily.split(",")[0]}`, pad: is.padding, border: is.borderLeftWidth, h: Math.round(ir.height), w: Math.round(ir.width), sl: input.scrollLeft, sw: input.scrollWidth },
          mirror: { font: `${ms.fontSize}/${ms.lineHeight} ${ms.fontFamily.split(",")[0]}`, pad: ms.padding, border: ms.borderLeftWidth, sl: mirror.scrollLeft, sw: mirror.scrollWidth, z: ms.zIndex },
          marked: spans.filter((x) => x.under !== "none"),
          maxDx: Math.max(0, ...spans.map((x) => Math.abs(x.dx))),
        };
      }, sel);
    const slim = (m) => ({ box: m.box, input: m.input, mirror: m.mirror, maxDx: m.maxDx, marked: m.marked.map((x) => `${x.text}|${x.under}|${x.dx}`) });
    await input.click();
    await page.keyboard.type("gym tomorrow 7am for 45 mins", { delay: 5 });
    await page.waitForTimeout(250);
    out.short = slim(await measure());
    await snap("typed");
    const long = "quarterly planning review with the whole platform team tomorrow from 2pm to 3:30pm at the office with sam@acme.com";
    await input.fill("");
    await page.keyboard.type(long, { delay: 2 });
    await page.waitForTimeout(250);
    out.longAtEnd = slim(await measure());
    await snap("long-at-end");
    await page.keyboard.press("Home");
    await page.waitForTimeout(250);
    out.longAtHome = slim(await measure());
    const ib = await input.boundingBox();
    await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2);
    await page.mouse.wheel(180, 0);
    await page.waitForTimeout(250);
    out.afterWheel = slim(await measure());
    for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.press("End");
    await page.waitForTimeout(200);
    out.afterEnd = slim(await measure());
    // held arrow key: keydown repeats scroll the input before keyup
    await page.keyboard.press("Home");
    await page.keyboard.down("ArrowRight");
    for (let i = 0; i < 70; i++) await page.keyboard.down("ArrowRight");
    await page.waitForTimeout(120);
    out.whileKeyHeld = slim(await measure());
    await page.keyboard.up("ArrowRight");
    await page.waitForTimeout(150);
    // drag-select to the right edge scrolls without keys
    await page.keyboard.press("Home");
    await page.mouse.move(ib.x + 30, ib.y + ib.height / 2);
    await page.mouse.down();
    await page.mouse.move(ib.x + ib.width + 60, ib.y + ib.height / 2, { steps: 8 });
    await page.waitForTimeout(500);
    out.whileDragSelecting = slim(await measure());
    await page.mouse.up();
    await page.waitForTimeout(200);
    out.afterDragSelect = slim(await measure());
    // resize across `sm` and back
    const other = w < 640 ? 768 : 375;
    await page.setViewportSize({ width: other, height: HEIGHTS[other] });
    await page.waitForTimeout(700);
    out.afterResize = slim(await measure());
    await shoot(page, frame, `verify-18-quick-add-planner-resized-to-${other}--light-${w}`, other).catch(() => {});
    await page.setViewportSize({ width: w, height: HEIGHTS[w] });
    await page.waitForTimeout(700);
    out.afterResizeBack = slim(await measure());
    // parser spread
    out.phrases = {};
    const PH = [
      "Retro thursday 2-3pm for 45 mins",
      "sprint 2 to 4",
      "dinner at 7",
      "call at 3",
      "breakfast at 8",
      "standup in 10 minutes",
      "workshop tomorrow 9am for 1 hour 30 mins",
      "lunch in Soho friday 1pm",
      "review in room 4 friday 2pm",
      "offsite next friday",
      "Deep work tomorrow from 9 to 11",
    ];
    for (const p of PH) {
      await input.fill("");
      await input.click();
      await page.keyboard.type(p, { delay: 2 });
      await page.waitForTimeout(250);
      const m = await measure();
      const readout = (await frame.locator("div.font-mono.flex-wrap").first().innerText()).replace(/\s+/g, " ");
      if (p.startsWith("Retro") || p.startsWith("workshop") || p.startsWith("dinner")) await snap(`phrase-${p.split(" ")[0].toLowerCase()}`);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      const added = await frame.locator("span[role=status]").first().innerText().catch(() => null);
      out.phrases[p] = { marks: m.marked.map((x) => `${x.text.trim()}:${x.under}${x.style !== "solid" ? "/" + x.style : ""}`), readout: readout.slice(0, 200), added: added?.replace(/\s+/g, " "), maxDx: m.maxDx };
    }
    out.chips = await frame.locator("div.font-mono.flex-wrap button").allInnerTexts();
    out.chipCut = await page.evaluate((s) => [...document.querySelectorAll(`${s} div.font-mono.flex-wrap button span`)].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => `${x.textContent} ${x.clientWidth}/${x.scrollWidth}`), sel);
  },

  // EX-20 — the three examples that lost `responsive={false}`: do they still show what they are about, narrow?
  "server-sync": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const state = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const st = f.querySelector("span[role=status]");
        const log = f.querySelector("div.font-mono[role=log]");
        return { status: st.textContent.trim(), syncing: f.querySelectorAll("[data-syncing]").length, log: [...log.querySelectorAll("p")].map((p) => p.textContent.replace(/\s+/g, " ").trim()), blocks: f.querySelectorAll("[data-cal-canvas] [data-cal-event]").length, switcher: f.querySelector("[data-kloq-root] header button[aria-label$='calendar view']")?.textContent.trim(), sliderFont: getComputedStyle(f.querySelector("[data-slot=slider-value]") ?? f).fontFamily.split(",")[0] };
      }, sel);
    out.idle = await state();
    const drag = async (dy) => {
      const target = frame.locator("[data-cal-canvas] [data-cal-event]").first();
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      if (!box) return false;
      const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 14);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy / 2, { steps: 5 });
      await page.mouse.move(x, y + dy, { steps: 5 });
      await page.mouse.up();
      return true;
    };
    out.dragged = await drag(48);
    const seen = [];
    let shot = false;
    for (let i = 0; i < 24; i++) {
      const st = await state();
      const key = `${st.status}|${st.syncing}`;
      if (seen.at(-1) !== key) seen.push(key);
      if (!shot && /syncing/.test(st.status)) { shot = true; await snap("pending"); }
      await page.waitForTimeout(60);
    }
    out.timeline = seen;
    await page.waitForTimeout(500);
    out.committed = await state();
    await frame.getByRole("switch").click();
    await page.waitForTimeout(200);
    await drag(-48);
    await page.waitForTimeout(1600);
    out.rejected = await state();
    await snap("rejected");
  },
  "range-fetching": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const state = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const bar = f.querySelector("div.font-mono.min-h-28");
        return { lines: [...bar.querySelectorAll("p")].map((p) => p.textContent.replace(/\s+/g, " ").trim()), blocks: f.querySelectorAll("[data-cal-event]").length, switcher: f.querySelector("[data-kloq-root] header button[aria-label$='calendar view']")?.textContent.trim(), barH: Math.round(bar.getBoundingClientRect().height) };
      }, sel);
    out.initial = await state();
    await snap("initial");
    for (let i = 0; i < 3; i++) {
      await stepBtn(frame, "Next").click();
      await page.waitForTimeout(120);
      if (i === 0) out.inFlight = await state();
      await page.waitForTimeout(600);
    }
    out.afterThree = await state();
    await snap("after-three");
    await stepBtn(frame, "Previous").click();
    await page.waitForTimeout(700);
    out.afterBackOne = await state();
  },
  "custom-persistence": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const keys = () => page.evaluate(() => Object.keys(sessionStorage).sort());
    out.keysBefore = await keys();
    out.switcher = await frame.locator("[data-kloq-root] header button[aria-label$='calendar view']").innerText();
    const target = frame.locator("[data-cal-canvas] [data-cal-event]").first();
    out.blocks = await frame.locator("[data-cal-canvas] [data-cal-event]").count();
    if (out.blocks) {
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 14);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 24, { steps: 5 });
      await page.mouse.move(x, y + 48, { steps: 5 });
      await page.mouse.up();
      await page.waitForTimeout(700);
    }
    out.keysAfterDrag = await keys();
    await frame.getByRole("radio", { name: "globex" }).click();
    await page.waitForTimeout(700);
    out.globex = { bar: (await frame.locator("div.font-mono.flex-wrap").first().innerText()).replace(/\s+/g, " "), blocks: await frame.locator("[data-cal-event]").count() };
    await snap("globex");
    await frame.getByRole("radio", { name: "acme" }).click();
    await page.waitForTimeout(500);
    await frame.getByRole("button", { name: "Clear this tenant" }).click();
    await page.waitForTimeout(500);
    out.keysAfterClear = await keys();
  },

  // commands: "Copy this week as ICS" in a narrow box
  "commands-and-keys": async ({ page, frame, sel, out, snap, w }) => {
    await center(frame);
    const sb = await frame.locator("[data-cal-scroll]").first().boundingBox();
    await page.mouse.click(sb.x + sb.width - 30, sb.y + sb.height - 20);
    out.switcher = await frame.locator("[data-kloq-root] header button[aria-label$='calendar view']").innerText();
    await page.keyboard.press("Meta+k");
    await page.waitForTimeout(700);
    if (!(await page.locator("[role=dialog]").count())) { await page.keyboard.press("Control+k"); await page.waitForTimeout(700); out.neededCtrl = true; }
    out.palette = (await page.locator("[role=dialog]").count()) > 0;
    if (out.palette) {
      // what the bar tells the reader to do: type "focus" — then Enter
      await page.keyboard.type("focus");
      await page.waitForTimeout(500);
      out.focusOptions = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] [role=option]")].map((o) => `${o.getAttribute("aria-selected") === "true" || o.hasAttribute("data-highlighted") || o.hasAttribute("data-selected") ? "▶ " : ""}${o.textContent.trim().slice(0, 44)}`).slice(0, 6));
      await page.screenshot({ path: path.join(OUT, `verify-17-commands-and-keys-palette-focus-page--light-${w}.png`) });
      await page.keyboard.press("Enter");
      await page.waitForTimeout(900);
      out.focusStatus = await frame.locator("span[role=status]").first().innerText();
      out.focusCreated = await frame.locator("[data-cal-event]").evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") ?? "").slice(0, 50)).filter((t) => /focus/i.test(t)));
      await snap("after-focus-enter");
      if (await page.locator("[role=dialog]").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(400); }
      await page.mouse.click(sb.x + sb.width - 30, sb.y + sb.height - 20);
      await page.waitForTimeout(200);
      if (await page.locator("[role=dialog]").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(400); }
      await page.keyboard.press("Meta+k");
      await page.waitForTimeout(700);
      if (!(await page.locator("[role=dialog]").count())) { await page.keyboard.press("Control+k"); await page.waitForTimeout(700); }
      await page.keyboard.type("copy this week");
      await page.waitForTimeout(400);
      out.options = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] [role=option]")].map((o) => o.textContent.trim().slice(0, 40)).slice(0, 5));
      await page.locator("[role=dialog] [role=option]", { hasText: "Copy this week as ICS" }).first().click().catch(() => {});
      await page.waitForTimeout(900);
      out.status = await frame.locator("span[role=status]").first().innerText();
      out.clip = await page.evaluate(() => navigator.clipboard.readText()).then((t) => ({ vevents: (t.match(/BEGIN:VEVENT/g) ?? []).length, summaries: [...t.matchAll(/SUMMARY:(.*)/g)].map((m) => m[1].trim()) })).catch((e) => String(e));
      await snap("copied-week");
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.mouse.click(sb.x + sb.width - 30, sb.y + sb.height - 20);
    await page.keyboard.press("Shift+?");
    await page.waitForTimeout(700);
    out.sheet = await page.evaluate(() => { const d = document.querySelector("[role=dialog]"); return d ? { customize: [...d.querySelectorAll("button")].map((b) => b.textContent.trim()).filter((t) => /custom/i.test(t)) } : null; });
    if (out.sheet?.customize.length) {
      await page.locator("[role=dialog] button", { hasText: /custom/i }).first().click();
      await page.waitForTimeout(600);
      out.bindingsOpened = await frame.locator("button[aria-expanded=true]").count();
      await snap("bindings");
    }
  },
};

// design mode on the two timeline pages
for (const slug of ["room-booking", "shift-roster"])
  SCENARIOS[slug] = async ({ page, frame, sel, out, snap, w }) => {
    await center(frame);
    const geo = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const fr = f.getBoundingClientRect();
        const root = f.querySelector("[data-kloq-root]").getBoundingClientRect();
        const hint = f.querySelector("[data-dm-hint]");
        const panel = document.querySelector("[data-dm-panel]");
        const pr = panel?.getBoundingClientRect();
        const overlay = document.querySelector("[data-design-overlay]")?.getBoundingClientRect();
        const rowsEl = [...f.querySelectorAll("[data-slot=timeline-row]")];
        const rows = rowsEl.map((r) => Math.round(r.getBoundingClientRect().height));
        const lastRow = rowsEl.at(-1)?.getBoundingClientRect();
        const scrollers = [...f.querySelectorAll("[data-kloq-root] *")].filter((el) => { const c = getComputedStyle(el); return /(auto|scroll)/.test(c.overflowY) && el.scrollHeight > el.clientHeight + 1; }).map((el) => `${el.getAttribute("data-slot") ?? el.className.toString().slice(0, 30)} ${el.clientHeight}/${el.scrollHeight}`);
        const bars = [...f.querySelectorAll("[data-cal-event]")].map((b) => Math.round(b.getBoundingClientRect().height));
        return {
          frame: [Math.round(fr.left), Math.round(fr.top), Math.round(fr.width), Math.round(fr.height)],
          root: [Math.round(root.left), Math.round(root.top), Math.round(root.width), Math.round(root.height)],
          hint: hint ? { h: Math.round(hint.getBoundingClientRect().height), bottomGapToRoot: Math.round(root.bottom - hint.getBoundingClientRect().bottom), text: hint.textContent.trim(), pressed: hint.querySelector("button")?.getAttribute("aria-pressed") } : null,
          panel: pr ? { rect: [Math.round(pr.left), Math.round(pr.top), Math.round(pr.width), Math.round(pr.height)], outsideRoot: Math.round(Math.max(root.left - pr.left, pr.right - root.right, root.top - pr.top, pr.bottom - root.bottom, 0)), outsideFrame: Math.round(Math.max(fr.left - pr.left, pr.right - fr.right, fr.top - pr.top, pr.bottom - fr.bottom, 0)) } : null,
          overlay: overlay ? [Math.round(overlay.left), Math.round(overlay.top), Math.round(overlay.width), Math.round(overlay.height)] : null,
          panels: document.querySelectorAll("[data-dm-panel]").length,
          rows,
          barH: [...new Set(bars)],
          emptyBelowRows: lastRow ? Math.round((hint?.getBoundingClientRect().top ?? root.bottom) - lastRow.bottom) : null,
          scrollers,
          doc: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
          dmAttr: document.documentElement.getAttribute("data-design-mode"),
          sections: panel ? [...panel.querySelectorAll("button[aria-expanded]")].map((b) => `${b.textContent.trim().slice(0, 18)}:${b.getAttribute("aria-expanded")}`) : [],
          panelText: panel ? panel.textContent.replace(/\s+/g, " ").trim().slice(0, 500) : null,
        };
      }, sel);
    out.before = await geo();
    await frame.locator("[data-dm-hint] button").click();
    await page.waitForTimeout(900);
    out.open = await geo();
    await snap("design-open");
    await page.screenshot({ path: path.join(OUT, `verify-${num(slug)}-${slug}-design-open-page--light-${w}.png`) });
    // inspect a bar, then an empty lane slot
    const bar = frame.locator("[data-cal-event]").first();
    const bb = await bar.boundingBox();
    if (bb) {
      await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 4 });
      await page.waitForTimeout(500);
      out.hoverBar = await page.evaluate(() => ({ panel: document.querySelector("[data-dm-panel]")?.textContent.replace(/\s+/g, " ").trim().slice(0, 360), overlayText: [...document.querySelectorAll("[data-design-overlay] > *:not(:has([data-dm-panel]))")].map((e) => e.textContent.replace(/\s+/g, " ").trim().slice(0, 120)).filter(Boolean) }));
      await snap("design-hover-bar");
    }
    const row = frame.locator("[data-slot=timeline-row]").nth(2);
    const rb = await row.boundingBox();
    if (rb) {
      const vp = page.viewportSize();
      const x = Math.min(rb.x + rb.width - 40, vp.width - 30);
      await page.mouse.move(x, rb.y + rb.height / 2, { steps: 4 });
      await page.waitForTimeout(500);
      out.hoverSlot = await page.evaluate(() => document.querySelector("[data-dm-panel]")?.textContent.replace(/\s+/g, " ").trim().slice(0, 360));
      await snap("design-hover-slot");
      // drag a bar a little: snap lines + motion readout
      if (bb) {
        await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
        await page.mouse.down();
        await page.mouse.move(bb.x + bb.width / 2 + 30, bb.y + bb.height / 2, { steps: 6 });
        await page.waitForTimeout(250);
        await snap("design-dragging");
        out.dragging = await page.evaluate(() => ({ panel: document.querySelector("[data-dm-panel]")?.textContent.replace(/\s+/g, " ").trim().slice(0, 360), layers: document.querySelectorAll("[data-design-overlay] *").length }));
        await page.mouse.up();
        await page.waitForTimeout(600);
        out.afterDrag = await page.evaluate(() => document.querySelector("[data-dm-panel]")?.textContent.replace(/\s+/g, " ").trim().slice(0, 360));
      }
    }
    // scroll the page: does the fixed overlay follow the example?
    await page.mouse.wheel(0, 160);
    await page.waitForTimeout(500);
    out.afterScroll = await geo();
    await page.mouse.wheel(0, -160);
    await page.waitForTimeout(300);
    // close
    const close = page.locator("[data-dm-panel] button[aria-label*='Close' i], [data-dm-panel] button[aria-label*='Exit' i]").first();
    out.closeBtn = await close.count();
    if (out.closeBtn) await close.click();
    else await frame.locator("[data-dm-hint] button").click();
    const gone = [];
    for (const ms of [40, 120, 400]) { await page.waitForTimeout(ms === 40 ? 40 : ms === 120 ? 80 : 280); gone.push([ms, await page.locator("[data-dm-panel]").count()]); }
    out.exit = gone;
    out.closed = await geo();
  };

async function interact(browser) {
  const widths = (process.env.WIDTHS ?? "375,1440").split(",").map(Number);
  for (const w of widths) {
    for (const slug of Object.keys(SCENARIOS)) {
      if (!wants(slug)) continue;
      const ctx = await context(browser, "light", w, { acceptDownloads: true });
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
      const out = {};
      try {
        const sel = `[data-example="${slug}"]`;
        const frame = page.locator(sel);
        const snap = (state) => shoot(page, frame, `verify-${num(slug)}-${slug}-${state}${REDUCED ? "-reduced" : ""}--light-${w}`, w).catch(() => {});
        if (slug !== "url-state") {
          await open(page, `/docs/examples/${slug}`, "light");
          await waitMounted(page, slug);
          await page.waitForTimeout(800);
        }
        await SCENARIOS[slug]({ page, frame, sel, out, snap, w, ctx });
      } catch (e) {
        out.FAILED = String(e.message).split("\n").slice(0, 3).join(" | ").slice(0, 400);
      }
      out.errors = [...new Set(errors)];
      record(`${slug}|${w}${REDUCED ? "|reduced" : ""}`, out);
      flush();
      await ctx.close();
    }
  }
}

// ───────────────────────────────────────────────────────────────── frame (EX-37 / EX-34 / chrome consistency)
async function frameMode(browser) {
  const widths = (process.env.WIDTHS ?? "320,375,1440").split(",").map(Number);
  for (const w of widths) {
    const ctx = await context(browser, "light", w);
    const page = await ctx.newPage();
    for (const slug of EXAMPLES) {
      if (!wants(slug)) continue;
      const out = {};
      try {
        await open(page, `/docs/examples/${slug}`, "light");
        await waitMounted(page, slug);
        await page.waitForTimeout(700);
        const sel = `[data-example="${slug}"]`;
        const frame = page.locator(sel);
        await center(frame);
        // chrome that should be identical across the 17
        out.chrome = await page.evaluate((s) => {
          const f = document.querySelector(s);
          const px = (v) => Math.round(parseFloat(v) * 10) / 10;
          const fam = (el) => getComputedStyle(el).fontFamily.split(",")[0].replace(/"/g, "").slice(0, 14);
          const root = f.querySelector("[role=tabpanel] > div > div > div");
          const bars = [...f.querySelectorAll("div.font-mono.flex-wrap.shrink-0")].filter((d) => d.getBoundingClientRect().width > 0).map((d) => { const c = getComputedStyle(d); return `${Math.round(d.getBoundingClientRect().height)}h px${px(c.paddingLeft)} py${px(c.paddingTop)} ${c.fontSize} ${fam(d)} ${c.borderTopWidth}/${c.borderBottomWidth}`; });
          const toolbar = [...f.querySelectorAll("[data-kloq-root] header")].map((d) => { const c = getComputedStyle(d); return `${Math.round(d.getBoundingClientRect().height)}h px${px(c.paddingLeft)} py${px(c.paddingTop)}`; });
          const navTitle = [...f.querySelectorAll("[data-kloq-root] header")].map((h) => { const stock = h.querySelector("[data-title-form]")?.closest("span.relative")?.querySelector("button"); const own = h.querySelector("span.truncate.tabular-nums"); const el = stock ?? own; if (!el) return null; const c = getComputedStyle(el); return `${stock ? "stock" : "parts"} "${el.textContent.trim()}" ${c.fontSize}/${c.fontWeight} ${fam(el)} ${c.color}`; });
          const today = [...f.querySelectorAll("[data-kloq-root] button")].filter((b) => b.textContent.trim() === "Today" && b.getBoundingClientRect().width > 0).map((b) => { const c = getComputedStyle(b); return `${Math.round(b.getBoundingClientRect().height)}h ${c.fontSize} ${c.color} disabled=${b.disabled}`; });
          const steppers = [...f.querySelectorAll("[data-kloq-root] header button[aria-label^='Previous' i],[data-kloq-root] header button[aria-label^='Next' i]")].map((b) => `${b.getAttribute("aria-label")} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`);
          const labels = [...f.querySelectorAll("label,[data-slot=label]")].map((l) => { const c = getComputedStyle(l); return `${l.textContent.trim().slice(0, 16)} ${c.fontSize}/${c.fontWeight} ${fam(l)}`; });
          const buttons = [...f.querySelectorAll("button,[role=radio]")].filter((b) => !b.closest("[data-kloq-root] header,[data-cal-scroll],[data-cal-canvas],[data-slot^=timeline],[role=tablist],[data-dm-hint]") && b.getBoundingClientRect().width > 0).map((b) => { const c = getComputedStyle(b); return `${(b.getAttribute("aria-label") ?? b.textContent).trim().slice(0, 18)}|${b.getAttribute("data-slot")}|${Math.round(b.getBoundingClientRect().height)}h|${c.fontSize}|${fam(b)}`; });
          return { rootClass: root?.className ?? null, rootTag: root?.tagName, bars, toolbar, navTitle, today, steppers, labels, buttons, uses: f.querySelector("p.border-t")?.textContent.trim().slice(0, 80) };
        }, sel);
        // tab strip: keyboard reach
        const tabs = await frame.locator("[role=tab]").allInnerTexts();
        out.tabs = tabs;
        await frame.getByRole("tab", { name: "Preview", exact: true }).focus();
        const reach = [];
        for (let i = 0; i < tabs.length - 1; i++) {
          await page.keyboard.press("ArrowRight");
          await page.waitForTimeout(220);
          reach.push(await page.evaluate((s) => {
            const f = document.querySelector(s);
            const a = document.activeElement;
            const sc = f.querySelector("[role=tablist]").parentElement.getBoundingClientRect();
            const r = a.getBoundingClientRect();
            const c = getComputedStyle(a);
            return { t: a.textContent.trim(), isTab: a.getAttribute("role") === "tab", selected: a.getAttribute("aria-selected"), hidden: Math.round(Math.max(r.right - sc.right, sc.left - r.left, 0)), sl: f.querySelector("[role=tablist]").parentElement.scrollLeft, ring: c.outlineStyle !== "none" ? `outline ${c.outlineWidth}` : c.boxShadow !== "none" ? "shadow" : "none" };
          }, sel));
        }
        out.reach = reach;
        if (w <= 375 && ["booking-page", "quick-add-planner"].includes(slug)) await frame.locator("[role=tablist]").first().locator("xpath=ancestor::div[contains(@class,'flex-wrap')][1]").screenshot({ path: path.join(OUT, `verify-${num(slug)}-${slug}-header-last-tab-focused--light-${w}.png`) }).catch(() => {});
        // heights per tab + what the source pane looks like
        const hs = {};
        const y0 = await page.evaluate(() => scrollY);
        for (const t of tabs) {
          await frame.getByRole("tab", { name: t, exact: true }).click();
          await page.waitForTimeout(300);
          const m = await page.evaluate((s) => {
            const f = document.querySelector(s);
            const panel = [...f.querySelectorAll("[role=tabpanel]")].find((p) => !p.hidden && p.getBoundingClientRect().height > 0);
            const pre = panel?.querySelector("pre");
            const scroller = pre ? [...panel.querySelectorAll("*")].find((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY)) : null;
            const fig = panel?.querySelector("figure") ?? panel?.firstElementChild;
            return {
              frameH: Math.round(f.getBoundingClientRect().height),
              panelH: Math.round(panel?.getBoundingClientRect().height ?? 0),
              codeBoxH: fig ? Math.round(fig.getBoundingClientRect().height) : null,
              scrollerH: scroller ? `${scroller.clientHeight}/${scroller.scrollHeight} max ${getComputedStyle(scroller).maxHeight}` : null,
              emptyBelowCode: pre && panel ? Math.round(panel.getBoundingClientRect().bottom - (scroller ?? pre).getBoundingClientRect().bottom) : null,
              codeShorterBy: pre && scroller ? Math.max(0, scroller.clientHeight - pre.getBoundingClientRect().height) : null,
              panelBg: panel ? getComputedStyle(panel).backgroundColor : null,
              copy: panel?.querySelectorAll("button").length ?? 0,
              focusableScroller: scroller ? scroller.tabIndex : null,
            };
          }, sel);
          hs[t] = m;
        }
        out.tabHeights = Object.fromEntries(Object.entries(hs).map(([k, v]) => [k, v.frameH]));
        out.source = Object.fromEntries(Object.entries(hs).filter(([k]) => k !== "Preview"));
        out.scrollJump = (await page.evaluate(() => scrollY)) - y0;
        if (["booking-page", "quick-add-planner", "room-booking", "team-schedule"].includes(slug)) {
          const short = tabs.includes("data.ts") ? "data.ts" : tabs[1];
          await frame.getByRole("tab", { name: short, exact: true }).click();
          await page.waitForTimeout(300);
          await shoot(page, frame, `verify-${num(slug)}-${slug}-source-${short.replace(".", "-")}--light-${w}`, w).catch(() => {});
        }
        // restart: returns to the preview and resets it; tooltip
        await frame.getByRole("button", { name: "Restart preview" }).hover();
        await page.waitForTimeout(700);
        out.tooltip = await page.locator("[data-slot=tooltip-popup]").allInnerTexts().catch(() => []);
        await frame.getByRole("button", { name: "Restart preview" }).click();
        await page.waitForTimeout(900);
        out.afterRestart = { selected: await frame.locator("[role=tab][aria-selected=true]").innerText(), frameH: Math.round((await frame.boundingBox()).height), mounted: await frame.locator("[data-kloq-root]").count() };
      } catch (e) {
        out.FAILED = String(e.message).split("\n")[0].slice(0, 300);
      }
      record(`${slug}|${w}`, out);
      flush();
    }
    await ctx.close();
  }
}

// ───────────────────────────────────────────────────────────────── keys
async function keys(browser) {
  const widths = (process.env.WIDTHS ?? "1440,375").split(",").map(Number);
  for (const w of widths)
    for (const slug of EXAMPLES) {
      if (!wants(slug)) continue;
      const ctx = await context(browser, "light", w);
      const page = await ctx.newPage();
      const out = { stops: [] };
      try {
        await open(page, `/docs/examples/${slug}`, "light");
        await waitMounted(page, slug);
        await page.waitForTimeout(600);
        const sel = `[data-example="${slug}"]`;
        await page.locator(sel).scrollIntoViewIfNeeded();
        await page.evaluate((s) => {
          const f = document.querySelector(s);
          const paint = (el) => { const c = getComputedStyle(el); return `${c.boxShadow}|${c.outlineStyle}|${c.outlineWidth}|${c.borderColor}|${c.backgroundColor}`; };
          window.__paint = paint;
          window.__before = new Map();
          for (const el of f.querySelectorAll("a[href],button,input,select,textarea,[tabindex],[role=radio],[role=checkbox],[role=switch],[role=tab],[role=combobox],[role=slider]")) {
            const chain = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
            window.__before.set(el, chain.map(paint));
          }
          const marker = document.createElement("span");
          marker.tabIndex = -1;
          f.parentElement.insertBefore(marker, f);
          marker.focus();
        }, sel);
        for (let i = 0; i < 70; i++) {
          await page.keyboard.press("Tab");
          await page.waitForTimeout(40);
          const stop = await page.evaluate((s) => {
            const f = document.querySelector(s);
            const a = document.activeElement;
            if (!a || !f.contains(a)) return null;
            const chain = [a, a.parentElement, a.parentElement?.parentElement].filter(Boolean);
            const now = chain.map(window.__paint);
            const was = window.__before.get(a);
            const c = getComputedStyle(a);
            const r = a.getBoundingClientRect();
            const fr = f.getBoundingClientRect();
            const outlined = c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0;
            const changed = was ? now.some((p, i) => p !== was[i]) : null;
            // is the stop actually visible: inside every clipping ancestor
            let clipped = 0;
            for (let p = a.parentElement; p && p !== f.parentElement; p = p.parentElement) {
              const ps = getComputedStyle(p);
              if (ps.overflowX !== "visible") { const pr = p.getBoundingClientRect(); clipped = Math.max(clipped, r.right - pr.right, pr.left - r.left); }
            }
            return {
              el: `${a.tagName.toLowerCase()}${a.getAttribute("data-slot") ? `[${a.getAttribute("data-slot")}]` : ""}${a.getAttribute("role") ? `(${a.getAttribute("role")})` : ""}`,
              name: (a.getAttribute("aria-label") ?? a.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 36),
              inCal: !!a.closest("[data-cal-scroll],[data-cal-canvas],[data-slot^=timeline]"),
              size: `${Math.round(r.width)}x${Math.round(r.height)}`,
              visible: r.width > 0 && r.right <= fr.right + 1 && r.left >= fr.left - 1 && clipped <= 1,
              clipped: Math.round(clipped),
              indicator: outlined ? `outline ${c.outlineWidth}` : c.boxShadow !== "none" && (!was || was[0].split("|")[0] !== c.boxShadow) ? "ring" : changed ? "ancestor/paint" : "NONE",
            };
          }, sel);
          if (!stop) break;
          out.stops.push(stop);
        }
        out.count = out.stops.length;
        out.noIndicator = out.stops.filter((x) => x.indicator === "NONE");
        out.offscreen = out.stops.filter((x) => !x.visible && !x.inCal);
        out.order = out.stops.map((x) => x.name.slice(0, 14)).join(" › ").slice(0, 600);
        delete out.stops;
      } catch (e) {
        out.FAILED = String(e.message).split("\n")[0].slice(0, 300);
      }
      record(`${slug}|${w}`, out);
      flush();
      await ctx.close();
    }
}

const modes = { sweep, gallery, interact, frame: frameMode, keys };
export { modes, context, open, waitMounted, shoot, center, census, record, flush, OUT, num, HEIGHTS, BASE, wants, EXAMPLES as SLUGS, REDUCED };

if (modes[MODE] && !process.env.V3_IMPORT) {
  const browser = await chromium.launch();
  try {
    await modes[MODE](browser);
  } finally {
    flush();
    await browser.close().catch(() => {});
  }
}
