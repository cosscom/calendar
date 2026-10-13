// Round-2 independent re-audit probe for the commerce area.
//
//   PART=cta,table,invite,frame,rsvp,forms,token,reveal,warn node screenshots/audit/_scripts/verify-commerce.mjs
//
// Writes verify-*.png and verify-<part>.json to screenshots/audit/round-2/commerce/.
// Never reaches Stripe, Cal.com or email: /api/waitlist, /api/checkout and every non-GET to
// /registry/* are intercepted. /registry/welcome is never loaded with a session_id.

import { chromium } from "@playwright/test";
import { encryptOverrides } from "flags";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-2/commerce");
const PARTS = (process.env.PART ?? "cta,table,invite,frame,rsvp,forms,token,reveal").split(",");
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

async function makeContext({ w = 1440, h = 900, scheme = "light", flag = "on", js = true, motion = "reduce", touch = false, clock = NOW } = {}) {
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
    window.__shifts = [];
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries())
          if (!e.hadRecentInput) {
            window.__cls += e.value;
            window.__shifts.push({
              t: Math.round(e.startTime),
              v: Number(e.value.toFixed(4)),
              nodes: (e.sources ?? []).slice(0, 3).map((s) => {
                const n = s.node;
                if (!n || n.nodeType !== 1) return "?";
                return `${n.tagName.toLowerCase()}${n.getAttribute("data-slot") ? `[${n.getAttribute("data-slot")}]` : ""}.${String(n.className).slice(0, 50)}`;
              }),
            });
          }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
  }, scheme);
  await ctx.route("**/api/checkout**", (r) => {
    blocked.push(`checkout ${r.request().method()}`);
    return r.fulfill({ status: 204, body: "" });
  });
  await ctx.route("**/api/waitlist**", (r) => r.fulfill({ status: 599, contentType: "application/json", body: '{"error":"unstubbed"}' }));
  await ctx.route("**/registry/**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  if (js && clock) await ctx.clock.setFixedTime(clock);
  return ctx;
}

function watch(page, tag) {
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") consoleLog.push({ tag, url: page.url(), vw: page.viewportSize()?.width, type: m.type(), text: m.text().slice(0, 4000) });
  });
  page.on("pageerror", (e) => consoleLog.push({ tag, url: page.url(), vw: page.viewportSize()?.width, type: "pageerror", text: `${e.message}\n${e.stack ?? ""}`.slice(0, 4000) }));
}

async function go(page, url) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await page.goto(BASE + url, { waitUntil: "load", timeout: NAV });
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
      await page.evaluate(() => document.fonts.ready).catch(() => {});
      await page.waitForTimeout(500);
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

  // contrast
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
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const s0 = t.nodeValue.trim();
    const el = t.parentElement;
    if (!s0 || !el || !visible(el) || inCal(el) || el.closest(".sr-only")) continue;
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
      if (!seen.has(key)) seen.set(key, { ratio: Math.round(ratio * 100) / 100, px, sample: s0.slice(0, 40), cls: String(el.className).slice(0, 70), n: 0 });
      seen.get(key).n += 1;
    }
  }

  const links = [...document.querySelectorAll("a[href], button")]
    .filter((el) => visible(el) && !inCal(el))
    .map((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        where: where(el),
        tag: el.tagName.toLowerCase(),
        slot: el.getAttribute("data-slot"),
        text: txt(el),
        href: el.getAttribute("href"),
        w: Math.round(r.width),
        h: Math.round(r.height),
        font: s.fontSize,
        radius: s.borderTopLeftRadius,
        inline: s.display === "inline",
        section: (() => { const sec = el.closest("main section"); return sec ? [...main.querySelectorAll("section")].indexOf(sec) : -1; })(),
      };
    });

  const h1s = [...document.querySelectorAll("h1")];
  const leftOf = (sel) => { const el = main.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().left) : null; };
  const cards = [...main.querySelectorAll("[data-slot=card]")].map((c) => { const s = getComputedStyle(c); const r = c.getBoundingClientRect(); return { radius: s.borderTopLeftRadius, shadow: s.boxShadow.slice(0, 60), border: s.borderTopWidth + " " + s.borderTopColor, left: Math.round(r.left), right: Math.round(de.clientWidth - r.right), w: Math.round(r.width) }; });
  const alerts = [...main.querySelectorAll("[data-slot=alert]")].map((a) => { const s = getComputedStyle(a); return { role: a.getAttribute("role"), text: a.innerText.slice(0, 80), radius: s.borderTopLeftRadius, pad: s.paddingTop + " " + s.paddingLeft, bg: s.backgroundColor, border: s.borderTopColor }; });
  const wide = [...main.querySelectorAll("*")].filter((el) => visible(el) && !inCal(el) && el.getBoundingClientRect().right > de.clientWidth + 1).slice(0, 6).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(el.getBoundingClientRect().right)}`);

  return {
    vw: de.clientWidth,
    overflow: de.scrollWidth > de.clientWidth + 1,
    scrollWidth: de.scrollWidth,
    wide,
    h1Count: h1s.length,
    h1: h1s[0] && { text: h1s[0].innerText.slice(0, 50), size: getComputedStyle(h1s[0]).fontSize, left: Math.round(h1s[0].getBoundingClientRect().left), cls: h1s[0].className.slice(0, 80) },
    headings: [...main.querySelectorAll("h1,h2,h3,h4")].filter(visible).filter((h) => !inCal(h)).map((h) => `${h.tagName.toLowerCase()}:${getComputedStyle(h).fontSize}:${h.innerText.slice(0, 24)}`),
    edges: { h1: leftOf("h1"), sectionHead: leftOf("section + section h2, section:nth-of-type(2) h2"), eyebrow: leftOf("section p.font-mono"), header: (() => { const a = document.querySelector("header a"); return a ? Math.round(a.getBoundingClientRect().left) : null; })(), footer: (() => { const a = document.querySelector("footer a, footer p"); return a ? Math.round(a.getBoundingClientRect().left) : null; })() },
    links,
    cards,
    alerts,
    lowContrast: [...seen.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 10),
    smallTargets: links.filter((t) => !t.inline && (t.h < 24 || t.w < 24)),
    cls: Number((window.__cls ?? 0).toFixed(4)),
    shifts: (window.__shifts ?? []).filter((s) => s.v >= 0.005).slice(0, 8),
    js: (() => { const r = performance.getEntriesByType("resource").filter((e) => e.initiatorType === "script" || /\.js(\?|$)/.test(e.name)); return { files: r.length, kb: Math.round(r.reduce((n, e) => n + (e.decodedBodySize || 0), 0) / 1024) }; })(),
  };
};

/* ---------- parts ---------- */

const PAGES = [
  ["waitlist", "/waitlist"],
  ["pricing", "/pricing"],
  ["compare", "/compare"],
  ...SLUGS.map((s) => [`compare-${s}`, `/compare/${s}`]),
  ["token-ask", "/registry/token"],
  ["token-sent", "/registry/token?sent=1"],
  ["token-expired", "/registry/token?expired=1"],
  ["token-badkey", "/registry/token?k=not.a-key"],
  ["welcome-nosession", "/registry/welcome"],
];

/** Every CTA on every page in both flag states, plus page-level consistency numbers at four widths. */
async function cta() {
  const out = [];
  const schemes = (process.env.SCHEMES ?? "light,dark").split(",");
  const flags = (process.env.FLAGS ?? "on,off").split(",");
  for (const scheme of schemes) {
    for (const flag of flags) {
      const ctx = await makeContext({ scheme, flag });
      const page = await ctx.newPage();
      watch(page, `cta ${flag} ${scheme}`);
      for (const [name, url] of PAGES) {
        if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
        await page.setViewportSize({ width: 1440, height: 900 });
        let res;
        try {
          res = await go(page, url);
        } catch (e) {
          out.push({ name, url, flag, scheme, error: String(e).slice(0, 200) });
          continue;
        }
        const finalPath = new URL(page.url()).pathname + new URL(page.url()).search;
        const entry = { name, url, flag, scheme, status: res?.status(), finalPath, widths: {} };
        const redirected = new URL(page.url()).pathname !== url.split("?")[0];
        if (redirected && !(name === "welcome-nosession")) {
          entry.redirected = true;
          out.push(entry);
          continue;
        }
        if (redirected) { entry.redirected = true; out.push(entry); continue; }
        await hydrated(page, "header a");
        for (const w of [1440, 1024, 768, 375]) {
          await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
          await page.waitForTimeout(450);
          entry.widths[w] = await page.evaluate(pageProbe);
          const wantShot = scheme === "light" ? true : w === 375 || w === 1440;
          if (wantShot) await page.screenshot({ path: shot(`10-${name}-flag-${flag}`, scheme, w), fullPage: true });
        }
        out.push(entry);
        save(`cta-${process.env.SCHEMES ?? "all"}-${process.env.FLAGS ?? "all"}`, out);
      }
      await ctx.close();
    }
  }
  save(`cta-${process.env.SCHEMES ?? "all"}-${process.env.FLAGS ?? "all"}`, out);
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
    // the verdict is absolutely positioned on a phone: does it sit on top of the label text?
    const label = cells[0].querySelector("span") ?? cells[0];
    const range = document.createRange();
    range.selectNodeContents(label);
    const verdict = cells[cells.length - 1].querySelector("span");
    if (verdict) {
      const v = verdict.getBoundingClientRect();
      for (const lr of range.getClientRects()) {
        if (lr.right > v.left - 4 && lr.left < v.right && lr.bottom > v.top && lr.top < v.bottom) {
          overlaps.push(`row ${i} '${label.innerText.slice(0, 30)}' label right ${Math.round(lr.right)} vs verdict left ${Math.round(v.left)}`);
          break;
        }
      }
    }
  }
  const first = rows[0];
  return {
    vw: de.clientWidth,
    docOverflow: de.scrollWidth > de.clientWidth + 1,
    containerScrolls: cont ? cont.scrollWidth > cont.clientWidth + 1 : null,
    container: cont && { scrollWidth: cont.scrollWidth, clientWidth: cont.clientWidth, overflowX: getComputedStyle(cont).overflowX, tabindex: cont.getAttribute("tabindex") },
    tableLayout: getComputedStyle(t).tableLayout,
    tableDisplay: getComputedStyle(t).display,
    theadDisplay: thead && getComputedStyle(thead).display,
    theadPosition: thead && getComputedStyle(thead).position,
    theadRect: thead && rect(thead),
    colWidths: ths.map((th) => Math.round(th.getBoundingClientRect().width)),
    rowDisplay: first && getComputedStyle(first).display,
    firstRow: first && [...first.children].map((c) => ({ tag: c.tagName.toLowerCase(), role: c.getAttribute("role"), scope: c.getAttribute("scope"), display: getComputedStyle(c).display, position: getComputedStyle(c).position, pad: getComputedStyle(c).padding, ...rect(c) })),
    cellLabels: first && [...first.querySelectorAll("[aria-hidden].font-mono")].map((n) => ({ text: n.innerText, display: getComputedStyle(n).display })),
    caption: t.querySelector("caption")?.innerText,
    clipped,
    outside,
    overlaps,
    fonts: first && { label: getComputedStyle(first.children[0]).fontSize, cell: getComputedStyle(first.children[1]).fontSize, note: first.children[0].querySelector(".text-xs") && getComputedStyle(first.children[0].querySelector(".text-xs")).fontSize },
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
    for (const w of [1440, 1280, 1024, 1023, 900, 768, 767, 430, 375, 320]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(350);
      out[slug].widths[w] = await page.evaluate(tableProbe);
      if ([320, 430, 767, 768, 1023].includes(w) && (slug === "fullcalendar" || w === 320)) await crop(page, shot(`20-table-${slug}`, "light", w), "main table");
      if (w === 1440 || w === 375) out[slug][`aria${w}`] = (await page.locator("main table").ariaSnapshot()).split("\n").slice(0, 26);
    }
    // what the platform accessibility tree says a cell's column header is, restacked
    if (slug === "fullcalendar") {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Accessibility.enable");
      const { nodes } = await cdp.send("Accessibility.getFullAXTree");
      const roles = {};
      for (const n of nodes) { const r = n.role?.value; if (["table", "grid", "row", "cell", "gridcell", "columnheader", "rowheader", "rowgroup", "caption", "LayoutTable", "LayoutTableRow", "LayoutTableCell"].includes(r)) roles[r] = (roles[r] ?? 0) + 1; }
      out[slug].axRoles320 = roles;
      const sample = nodes.filter((n) => ["columnheader", "rowheader", "cell", "gridcell"].includes(n.role?.value)).slice(0, 9).map((n) => `${n.role.value}: ${n.name?.value?.slice(0, 50)}`);
      out[slug].axSample320 = sample;
    }
  }
  await ctx.close();
  // dark, phone
  const d = await makeContext({ flag: "on", scheme: "dark", w: 375, h: 812, touch: true });
  const dp = await d.newPage();
  watch(dp, "table dark");
  await go(dp, "/compare/schedule-x");
  await crop(dp, shot("20-table-schedule-x", "dark", 375), "main table");
  out.darkProbe = await dp.evaluate(pageProbe).then((p) => ({ lowContrast: p.lowContrast, overflow: p.overflow }));
  await d.close();
  save("table", out);
}

const inviteProbe = () => {
  const box = document.querySelector("[data-slot=invite-calendar]");
  if (!box) return { missing: true };
  const b = box.getBoundingClientRect();
  const ev = box.querySelector("[data-cal-event]");
  const er = ev?.getBoundingClientRect();
  const frame = box.querySelector("[aria-hidden].\\@container");
  const within = er && er.left >= b.left - 1 && er.right <= b.right + 1 && er.top >= b.top - 1 && er.bottom <= b.bottom + 1;
  let onTop = null;
  if (er) {
    const el = document.elementFromPoint(er.left + er.width / 2, er.top + er.height / 2);
    onTop = Boolean(el && (ev.contains(el) || el.contains(ev)));
  }
  const buttons = [...box.querySelectorAll("button")].map((x) => x.innerText.trim() || x.getAttribute("aria-label")).filter(Boolean);
  const scrollers = [...box.querySelectorAll("*")].filter((n) => n.scrollHeight > n.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)).map((n) => ({ cls: String(n.className).slice(0, 50), sh: n.scrollHeight, ch: n.clientHeight, top: n.scrollTop }));
  const card = document.querySelector("[data-slot=invite] > div:last-child")?.getBoundingClientRect();
  return {
    vw: document.documentElement.clientWidth,
    box: { w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top + scrollY) },
    cardH: card && Math.round(card.height),
    nowLine: (() => { const n = [...box.querySelectorAll("[aria-label^='Current time']")][0]; if (!n) return null; return [n, ...n.querySelectorAll("*")].slice(0, 4).map((x) => { const s = getComputedStyle(x); const r = x.getBoundingClientRect(); return `${Math.round(r.width)}x${r.height.toFixed(1)} bg=${s.backgroundColor} border=${s.borderTopWidth} ${s.borderTopColor} op=${s.opacity}`; }); })(),
    frame: Boolean(frame),
    kloq: Boolean(box.querySelector("[data-craft], [data-cal-event], [data-kloq]")),
    events: box.querySelectorAll("[data-cal-event]").length,
    event: er && { l: Math.round(er.left - b.left), t: Math.round(er.top - b.top), w: Math.round(er.width), h: Math.round(er.height), text: ev.innerText.replace(/\s+/g, " ").slice(0, 70) },
    eventWithinBox: within,
    eventOnTop: onTop,
    buttons,
    text: box.innerText.replace(/\s+/g, " ").slice(0, 160),
    scrollers,
    h1: document.querySelector("h1")?.innerText,
    cls: Number((window.__cls ?? 0).toFixed(4)),
    shifts: (window.__shifts ?? []).filter((s) => s.v >= 0.002),
    timeline: window.__timeline,
  };
};

/** Records what the calendar box holds on every animation frame from first paint. */
const inviteSampler = () => {
  window.__timeline = [];
  let last = "";
  const tick = () => {
    const box = document.querySelector("[data-slot=invite-calendar]");
    if (box) {
      const b = box.getBoundingClientRect();
      const ev = box.querySelector("[data-cal-event]");
      const er = ev?.getBoundingClientRect();
      const frame = box.querySelector("div[aria-hidden]");
      const state = [
        frame && String(frame.getAttribute("class")).includes("@container") ? "frame" : "",
        box.firstElementChild && box.firstElementChild.children.length === 0 ? "EMPTY-BOX" : "",
        box.querySelector("[data-cal-event]") ? "event" : "",
        `btn:${[...box.querySelectorAll("button")].map((x) => x.innerText.trim()).filter(Boolean).join("|")}`,
        `h:${Math.round(b.height)}`,
        er ? `ev@${Math.round(er.left - b.left)},${Math.round(er.top - b.top)} ${Math.round(er.width)}x${Math.round(er.height)}` : "noev",
        `kids:${box.querySelectorAll("*").length > 60 ? "many" : box.querySelectorAll("*").length}`,
      ].join(" ");
      if (state !== last) {
        window.__timeline.push(`${Math.round(performance.now())}ms ${state}`);
        last = state;
      }
    }
    if (performance.now() < 60000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

async function invite() {
  const out = {};
  const widths = (process.env.WIDTHS ?? "1024,1040,1055,1100,1280,375,320,768,1440").split(",").map(Number);
  for (const w of widths) {
    const ctx = await makeContext({ flag: "off", w, h: w < 500 ? 812 : 900, touch: w < 500 });
    await ctx.addInitScript(inviteSampler);
    const page = await ctx.newPage();
    watch(page, `invite ${w}`);
    try {
      await go(page, "/pricing");
      await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(1200);
      out[w] = await page.evaluate(inviteProbe);
      out[w].path = new URL(page.url()).pathname;
      await crop(page, shot("30-invite-on-load", "light", w), "[data-slot=invite]", 0);
    } catch (e) {
      out[w] = { error: String(e).slice(0, 200) };
    }
    save("invite", out);
    await ctx.close();
  }
  // the visitor's real clock, not the sweep's
  const real = await makeContext({ flag: "off", w: 1280, clock: null });
  const rp = await real.newPage();
  watch(rp, "invite real-clock");
  await go(rp, "/pricing");
  await rp.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 }).catch(() => {});
  await rp.waitForTimeout(1000);
  out.realClock1280 = await rp.evaluate(inviteProbe);
  await crop(rp, shot("31-invite-real-clock", "light", 1280), "[data-slot=invite]", 0);
  await real.close();
  // late evening: is "today" still the day the card says?
  const late = await makeContext({ flag: "off", w: 1280, clock: new Date(2026, 9, 14, 23, 50, 0) });
  const lp = await late.newPage();
  await go(lp, "/pricing");
  await lp.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 }).catch(() => {});
  await lp.waitForTimeout(1000);
  out.late2350 = await lp.evaluate(inviteProbe);
  await crop(lp, shot("31-invite-2350", "light", 1280), "[data-slot=invite]", 0);
  await late.close();
  save("invite", out);
}

/** What the server sends for the calendar box, against what replaces it. */
async function frame() {
  const out = {};
  for (const w of [375, 1024, 1440]) {
    const ctx = await makeContext({ flag: "off", w, h: 900, js: false });
    const page = await ctx.newPage();
    await page.goto(BASE + "/pricing", { waitUntil: "load", timeout: NAV });
    await page.waitForTimeout(600);
    out[w] = await page.evaluate(() => {
      const box = document.querySelector("[data-slot=invite-calendar]");
      const b = box.getBoundingClientRect();
      const rel = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left - b.left), t: Math.round(r.top - b.top), w: Math.round(r.width), h: Math.round(r.height) }; };
      const ev = [...box.querySelectorAll("*")].find((n) => n.children.length <= 3 && /your copy lands/.test(n.textContent) && n.getBoundingClientRect().height < 60);
      const rows = [...box.firstElementChild.children].map((c) => rel(c));
      return { box: { w: Math.round(b.width), h: Math.round(b.height) }, rows, event: rel(ev), text: box.innerText.replace(/\s+/g, " ").slice(0, 160), cols: [...box.querySelectorAll(".border-l")].filter((c) => getComputedStyle(c).display !== "none").length };
    });
    await page.locator("[data-slot=invite]").screenshot({ path: shot("32-invite-frame-nojs", "light", w) });
    await ctx.close();
  }
  save("frame", out);
}

async function rsvp() {
  const out = {};
  const ctx = await makeContext({ flag: "off", w: 1440 });
  const page = await ctx.newPage();
  watch(page, "rsvp");
  await go(page, "/pricing");
  if (new URL(page.url()).pathname !== "/pricing") throw new Error("flag override failed");
  await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
  const group = page.locator("[role=group][aria-labelledby=invite-rsvp]");
  const measure = () =>
    page.evaluate(() => {
      const g = document.querySelector("[role=group][aria-labelledby=invite-rsvp]");
      return [...g.querySelectorAll("button")].map((b) => {
        const r = b.getBoundingClientRect();
        const [label, meta] = b.querySelectorAll("span");
        const s = getComputedStyle(b);
        return { text: b.innerText.replace(/\s+/g, " "), w: Math.round(r.width), h: Math.round(r.height), font: s.fontSize, slot: b.getAttribute("data-slot"), labelTruncated: label.scrollWidth > label.clientWidth, labelW: `${label.clientWidth}/${label.scrollWidth}`, metaFont: getComputedStyle(meta).fontSize, gap: Math.round(meta.getBoundingClientRect().left - label.getBoundingClientRect().right), radius: s.borderTopLeftRadius };
      });
    });
  for (const w of [1440, 1280, 1024, 768, 430, 375, 320]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(350);
    out[`buttons${w}`] = await measure();
    if ([320, 375, 1024, 1440].includes(w)) await crop(page, shot("40-rsvp-pending", "light", w), "[data-slot=invite] > div:last-child", 0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);

  // keyboard: tab to the first answer, look at the ring, answer with Enter
  await page.evaluate(() => document.querySelector("[data-slot=invite] h2").scrollIntoView({ block: "center" }));
  const first = group.locator("button").first();
  await first.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  out.focusFirst = await first.evaluate((el) => { const s = getComputedStyle(el); return { focusVisible: el.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth}`, boxShadow: s.boxShadow.slice(0, 140) }; });
  await crop(page, shot("41-rsvp-focus-yes", "light", 1440), "[data-slot=invite] > div:last-child", 0);
  await page.keyboard.press("Tab");
  out.focusSecond = await page.evaluate(() => { const el = document.activeElement; const s = getComputedStyle(el); return { text: el.innerText, outline: `${s.outlineStyle} ${s.outlineWidth}`, boxShadow: s.boxShadow.slice(0, 140) }; });
  await crop(page, shot("41-rsvp-focus-maybe", "light", 1440), "[data-slot=invite] > div:last-child", 0);
  await page.keyboard.press("Shift+Tab");

  const active = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      const s = getComputedStyle(el);
      return { tag: el.tagName, role: el.getAttribute("role"), slot: el.getAttribute("data-slot"), text: el.innerText?.replace(/\s+/g, " ").slice(0, 60), focusVisible: el.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, outlineOffset: s.outlineOffset, boxShadow: s.boxShadow.slice(0, 80) };
    });
  const outcome = () =>
    page.evaluate(() => {
      const o = document.querySelector("[data-slot=invite] > div:last-child [role=status]");
      if (!o) return null;
      const cta = o.querySelector("[data-slot=button]");
      const change = [...o.querySelectorAll("button")].find((b) => /change answer/.test(b.innerText));
      const cr = change.getBoundingClientRect();
      const after = getComputedStyle(change, "::before");
      return {
        text: o.innerText.replace(/\s+/g, " ").slice(0, 200),
        cta: { tag: cta.tagName, text: cta.innerText, href: cta.getAttribute("href"), h: Math.round(cta.getBoundingClientRect().height), w: Math.round(cta.getBoundingClientRect().width) },
        change: { w: Math.round(cr.width), h: Math.round(cr.height), font: getComputedStyle(change).fontSize, hitBefore: `${after.content} ${after.position} ${after.inset}` },
        guests: document.querySelector("[data-slot=invite] dl").innerText.replace(/\s+/g, " "),
        eventText: document.querySelector("[data-slot=invite-calendar] [data-cal-event]")?.innerText.replace(/\s+/g, " "),
        cardH: Math.round(document.querySelector("[data-slot=invite] > div:last-child").getBoundingClientRect().height),
        calH: Math.round(document.querySelector("[data-slot=invite-calendar]").getBoundingClientRect().height),
      };
    });

  const cardH0 = await page.evaluate(() => Math.round(document.querySelector("[data-slot=invite] > div:last-child").getBoundingClientRect().height));
  out.cardHPending = cardH0;
  // accepted, by keyboard
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  out.accepted = { outcome: await outcome(), active: await active() };
  await crop(page, shot("42-rsvp-accepted-kbd", "light", 1440), "[data-slot=invite]", 0);
  // change answer by keyboard
  const change = page.locator("[data-slot=invite] > div:last-child [role=status] button", { hasText: "change answer" });
  await change.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  out.changeFocus = await active();
  await crop(page, shot("42-rsvp-change-focus", "light", 1440), "[data-slot=invite] > div:last-child", 0);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  out.afterChange = { active: await active(), buttons: (await measure()).length };
  await crop(page, shot("42-rsvp-after-change-kbd", "light", 1440), "[data-slot=invite] > div:last-child", 0);
  // tentative, declined by mouse
  for (const [i, name] of [[1, "tentative"], [2, "declined"]]) {
    await group.locator("button").nth(i).click();
    await page.waitForTimeout(500);
    out[name] = { outcome: await outcome(), active: await active() };
    await crop(page, shot(`43-rsvp-${name}`, "light", 1440), "[data-slot=invite]", 0);
    await page.locator("[data-slot=invite] > div:last-child [role=status] button", { hasText: "change answer" }).click();
    await page.waitForTimeout(400);
    out[`${name}AfterChange`] = await active();
  }
  // outcome at phone widths
  await group.locator("button").first().click();
  await page.waitForTimeout(400);
  for (const w of [375, 320]) {
    await page.setViewportSize({ width: w, height: 812 });
    await page.waitForTimeout(400);
    out[`accepted${w}`] = await outcome();
    await crop(page, shot("44-rsvp-accepted", "light", w), "[data-slot=invite] > div:last-child", 0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);
  await page.locator("[data-slot=invite] > div:last-child [role=status] button", { hasText: "change answer" }).click();
  await page.waitForTimeout(400);

  // the panel path: click the event, look at what opens
  await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().click();
  await page.waitForTimeout(900);
  out.panel = await page.evaluate(() => {
    const dlg = document.querySelector("[role=dialog], [data-slot=popover-popup], [data-slot=sheet-popup]");
    return dlg && { role: dlg.getAttribute("role"), text: dlg.innerText.replace(/\s+/g, " ").slice(0, 300), links: [...dlg.querySelectorAll("a[href]")].map((a) => `${a.innerText.trim()} -> ${a.getAttribute("href")}`) };
  });
  await page.screenshot({ path: shot("45-rsvp-event-panel", "light", 1440) });
  out.blocked = blocked.slice();
  await ctx.close();

  // touch: hit area of 'change answer'
  const t = await makeContext({ flag: "off", w: 375, h: 812, touch: true, scheme: "dark" });
  const tp = await t.newPage();
  watch(tp, "rsvp touch");
  await go(tp, "/pricing");
  await tp.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
  await crop(tp, shot("40-rsvp-pending", "dark", 375), "[data-slot=invite] > div:last-child", 0);
  await tp.locator("[role=group][aria-labelledby=invite-rsvp] button").first().tap();
  await tp.waitForTimeout(500);
  out.touchAccepted = await tp.evaluate(() => {
    const o = document.querySelector("[data-slot=invite] > div:last-child [role=status]");
    const change = [...o.querySelectorAll("button")].find((b) => /change answer/.test(b.innerText));
    const r = change.getBoundingClientRect();
    const b = getComputedStyle(change, "::before");
    const a = getComputedStyle(change, "::after");
    return { w: Math.round(r.width), h: Math.round(r.height), before: `${b.content}|${b.position}|${b.width}x${b.height}`, after: `${a.content}|${a.position}|${a.width}x${a.height}`, pointerCoarse: matchMedia("(pointer: coarse)").matches, active: document.activeElement.getAttribute("role") };
  });
  await crop(tp, shot("44-rsvp-accepted", "dark", 375), "[data-slot=invite] > div:last-child", 0);
  await t.close();
  save("rsvp", out);
}

const formState = () => {
  const form = document.querySelector("main form");
  const el = document.activeElement;
  const describe = (n) => n && { tag: n.tagName, name: n.getAttribute("name"), slot: n.getAttribute("data-slot"), role: n.getAttribute("role"), text: n.tagName === "BODY" ? "" : n.innerText?.slice(0, 50) };
  if (!form) {
    const a = document.querySelector("main [data-slot=alert]");
    return { form: false, active: describe(el), alert: a && { role: a.getAttribute("role"), text: a.innerText.replace(/\s+/g, " "), h: Math.round(a.getBoundingClientRect().height), tabindex: a.getAttribute("tabindex") } };
  }
  const controls = [...form.querySelectorAll("input:not([hidden]), textarea")].map((c) => {
    const ids = (c.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
    const shell = c.closest("[data-slot=input-control], [data-slot=textarea-control]") ?? c;
    const label = c.labels?.[0] ?? (c.getAttribute("aria-labelledby") && document.getElementById(c.getAttribute("aria-labelledby")));
    return {
      name: c.getAttribute("name"),
      label: label?.innerText ?? c.getAttribute("aria-label"),
      invalid: c.getAttribute("aria-invalid"),
      describedby: ids.map((id) => document.getElementById(id)?.innerText ?? `MISSING #${id}`),
      border: getComputedStyle(shell).borderColor,
      disabled: c.disabled,
      readOnly: c.readOnly,
      h: Math.round(shell.getBoundingClientRect().height),
      font: getComputedStyle(c).fontSize,
      autocomplete: c.getAttribute("autocomplete"),
    };
  });
  const submit = form.querySelector("button[type=submit]");
  const sr = submit.getBoundingClientRect();
  return {
    form: true,
    busy: form.getAttribute("aria-busy"),
    noValidate: form.noValidate,
    active: describe(el),
    controls,
    errors: [...form.querySelectorAll("[data-slot=field-error]")].map((e) => ({ text: e.innerText, color: getComputedStyle(e).color, font: getComputedStyle(e).fontSize, role: e.getAttribute("role"), live: e.getAttribute("aria-live") })),
    alerts: [...form.parentElement.querySelectorAll("[data-slot=alert]")].map((a) => ({ role: a.getAttribute("role"), text: a.innerText.replace(/\s+/g, " "), tabindex: a.getAttribute("tabindex") })),
    submit: { text: submit.innerText, disabled: submit.disabled, ariaDisabled: submit.getAttribute("aria-disabled"), loading: submit.getAttribute("data-loading"), w: Math.round(sr.width), h: Math.round(sr.height) },
    formH: Math.round(form.getBoundingClientRect().height),
  };
};

async function forms() {
  const out = {};
  for (const [w, scheme, touch] of [[1440, "light", false], [375, "light", true], [375, "dark", true]]) {
    const key = `${scheme}-${w}`;
    const o = (out[key] = {});
    const ctx = await makeContext({ flag: "on", w, h: w === 375 ? 812 : 900, scheme, touch });
    const page = await ctx.newPage();
    watch(page, `forms ${key}`);
    await go(page, "/waitlist");
    await hydrated(page, "main form");
    const form = page.locator("main form");
    const name = page.locator("main form [name=name]");
    const email = page.locator("main form [name=email]");
    const submit = form.locator("button[type=submit]");
    const snap = async (label) => {
      o[label] = await page.evaluate(formState);
      o[label].calls = calls;
      save("forms", out);
      await crop(page, shot(`50-waitlist-${label}`, scheme, w), page.locator("main section").first().locator("form, [data-slot=alert]").first(), 16);
    };
    let calls = 0;
    let respond = (r) => r.fulfill({ status: 599, body: "{}" });
    await page.route("**/api/waitlist", (r) => { calls++; return respond(r); });

    await snap("01-empty");
    await submit.click();
    await page.waitForTimeout(400);
    await snap("02-submit-empty");
    o.callsAfterEmpty = calls;

    await name.fill("Ada");
    await email.fill("not-an-email");
    await submit.click();
    await page.waitForTimeout(400);
    await snap("03-invalid-email");
    // does the error clear as soon as it is fixed, or only on the next submit?
    await email.fill("ada@example.invalid");
    await page.waitForTimeout(250);
    o.afterFixingEmail = (await page.evaluate(formState)).errors;
    await email.blur();
    await page.waitForTimeout(250);
    o.afterFixingEmailBlur = (await page.evaluate(formState)).errors;

    // submitting
    let release;
    let held = new Promise((r) => (release = r));
    respond = async (r) => { await held; return r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "That email doesn't look right." }) }); };
    await submit.click();
    await page.locator("main form[aria-busy=true]").waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    await snap("04-submitting");
    // can the user fire it twice?
    await submit.click({ force: true, timeout: 2000 }).catch(() => {});
    await page.keyboard.press("Enter").catch(() => {});
    await page.waitForTimeout(200);
    o.callsWhileSending = calls;
    release();
    await page.waitForTimeout(600);
    await snap("05-rejected-400");
    const before = calls;
    // resubmit the rejected address untouched
    await submit.click();
    await page.waitForTimeout(500);
    o.resubmitUnchanged = { callsBefore: before, callsAfter: calls, state: await page.evaluate(formState) };
    await crop(page, shot("50-waitlist-06-rejected-resubmit", scheme, w), form, 16);
    // Enter from another field
    await name.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    o.resubmitUnchangedEnter = { callsAfter: calls, active: (await page.evaluate(formState)).active };
    // type one character: does the server's message go away?
    // (the rejected field is focused with its text selected, so the next keystroke replaces the address)
    o.selectionOnReject = await email.evaluate((el) => ({ start: el.selectionStart, end: el.selectionEnd, len: el.value.length }));
    await email.fill("ada+retry@example.invalid");
    await page.waitForTimeout(250);
    o.afterEditing = { errors: (await page.evaluate(formState)).errors, invalid: await email.getAttribute("aria-invalid") };

    respond = (r) => r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "Too many requests — try again in a few minutes." }) });
    await submit.click();
    await page.waitForTimeout(600);
    await snap("07-ratelimited-429");
    o.failureRing = await page.evaluate(() => { const a = document.querySelector("main form [data-slot=alert]"); if (!a) return null; const s = getComputedStyle(a); return { isActive: document.activeElement === a, focusVisible: a.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, boxShadow: s.boxShadow.slice(0, 60) }; });

    respond = (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The waitlist isn't open yet. Email hello@kloq.dev instead." }) });
    await submit.click();
    await page.waitForTimeout(600);
    await snap("08-closed-503");

    respond = (r) => r.fulfill({ status: 500, contentType: "text/html", body: "<html>Internal Server Error</html>" });
    await submit.click();
    await page.waitForTimeout(600);
    await snap("09-html-500");

    respond = (r) => r.abort("failed");
    await submit.click();
    await page.waitForTimeout(600);
    await snap("10-network");

    const heroBefore = await page.evaluate(() => Math.round(document.querySelector("main section").getBoundingClientRect().height));
    respond = (r) => r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    await submit.click();
    await page.locator("main [role=status]").first().waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    await snap("11-success");
    o.successShift = { heroBefore, heroAfter: await page.evaluate(() => Math.round(document.querySelector("main section").getBoundingClientRect().height)), alertInView: await page.evaluate(() => { const r = document.querySelector("main [data-slot=alert]")?.getBoundingClientRect(); return r ? r.top >= 0 && r.bottom <= innerHeight : "no alert"; }), ring: await page.evaluate(() => { const a = document.querySelector("main [data-slot=alert]"); if (!a) return null; const s = getComputedStyle(a); return { focusVisible: a.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth}` }; }) };
    await page.screenshot({ path: shot("50-waitlist-11-success-viewport", scheme, w) });

    // success with a redirect
    await page.reload({ waitUntil: "load", timeout: NAV });
    await hydrated(page, "main form");
    await page.route("**/api/waitlist", (r) => r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ ok: true, message: "Thanks — pick a time and we'll walk you through the registry.", redirectUrl: "https://example.invalid/next" }) }));
    await name.fill("Ada");
    await email.fill("ada@example.invalid");
    await email.press("Enter");
    await page.locator("main [role=status]").first().waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    await snap("12-success-redirect");
    o.continueButton = await page.evaluate(() => { const b = document.querySelector("main [data-slot=alert] [data-slot=button]"); return b && { h: Math.round(b.getBoundingClientRect().height), text: b.innerText, href: b.getAttribute("href") }; });
    await ctx.close();
    save("forms", out);
  }
}

async function token() {
  const out = {};
  for (const [w, scheme] of [[1440, "light"], [375, "dark"], [320, "light"]]) {
    const key = `${scheme}-${w}`;
    const o = (out[key] = {});
    const ctx = await makeContext({ flag: "on", w, h: 812, scheme, touch: w < 500 });
    const page = await ctx.newPage();
    watch(page, `token ${key}`);
    await go(page, "/registry/token");
    await hydrated(page, "main form");
    const form = page.locator("main form");
    const email = form.locator("[name=email]");
    const submit = form.locator("button[type=submit]");
    const base = async () => ({ ...(await page.evaluate(formState)), page: await page.evaluate(() => ({ h1: document.querySelectorAll("h1").length, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, row: (() => { const i = document.querySelector("main form [data-slot=input-control]") ?? document.querySelector("main form input"); const b = document.querySelector("main form button"); return { inputW: Math.round(i.getBoundingClientRect().width), inputH: Math.round(i.getBoundingClientRect().height), buttonH: Math.round(b.getBoundingClientRect().height), buttonW: Math.round(b.getBoundingClientRect().width) }; })() })) });
    o.empty = await base();
    await crop(page, shot("60-token-01-ask", scheme, w), "main section", 0);
    await submit.click();
    await page.waitForTimeout(400);
    o.submitEmpty = await base();
    await crop(page, shot("60-token-02-submit-empty", scheme, w), "main section", 0);
    await email.fill("nope");
    await submit.click();
    await page.waitForTimeout(400);
    o.invalid = await base();
    await crop(page, shot("60-token-03-invalid", scheme, w), "main section", 0);

    // a valid address: hold the server action, look at the pending state, then answer with the redirect the action sends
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
    o.pending = await base();
    await submit.click({ force: true, timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(500);
    o.postsWhilePending = posts;
    await crop(page, shot("60-token-04-pending", scheme, w), "main section", 0);
    release();
    await page.waitForURL(/sent=1/, { timeout: 60000 }).catch(() => (o.redirectFailed = true));
    await page.waitForTimeout(1500);
    o.sent = { url: page.url().replace(BASE, ""), state: await page.evaluate(formState), h1: await page.evaluate(() => [...document.querySelectorAll("h1")].map((h) => h.innerText)) };
    await crop(page, shot("60-token-05-sent", scheme, w), "main section", 0);

    for (const [label, url] of [["expired", "/registry/token?expired=1"], ["badkey", "/registry/token?k=not.a-key"]]) {
      await go(page, url);
      o[label] = { state: await page.evaluate(formState), probe: await page.evaluate(() => ({ h1: document.querySelectorAll("h1").length, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 })) };
      await crop(page, shot(`60-token-06-${label}`, scheme, w), "main section", 0);
    }
    await ctx.close();
    save("token", out);
  }
}

/** Mid-scroll with motion on: what a hairline grid looks like while its cells are still fading in. */
async function reveal() {
  const out = {};
  for (const [w, scheme] of [[1440, "light"], [1440, "dark"], [375, "light"]]) {
    const ctx = await makeContext({ flag: "on", w, h: 900, scheme, motion: "no-preference" });
    const page = await ctx.newPage();
    watch(page, `reveal ${scheme}-${w}`);
    await go(page, "/compare/fullcalendar");
    // the "choose them" hairline grid: well below the fold at every width
    const grid = page.locator("main [data-slot=card].grid").first();
    const top = await grid.evaluate((el) => el.getBoundingClientRect().top + scrollY);
    for (const [label, inside] of [["entering", 40], ["later", 130]]) {
      await page.evaluate((y) => scrollTo(0, y), top - 900 + inside);
      await page.waitForTimeout(500);
      out[`${scheme}-${w}-${label}`] = await grid.evaluate((el) => ({ scrollY: Math.round(scrollY), gridTop: Math.round(el.getBoundingClientRect().top), gridBg: getComputedStyle(el).backgroundColor, cells: [...el.children].map((c) => ({ opacity: Number(getComputedStyle(c).opacity).toFixed(2), top: Math.round(c.getBoundingClientRect().top) })) }));
      await page.screenshot({ path: shot(`70-reveal-choices-grid-${label}`, scheme, w), clip: { x: 0, y: 600, width: w, height: 300 } });
    }
    await ctx.close();
  }
  save("reveal", out);
}

/** Try to catch React's "state update on a component that hasn't mounted yet" with its stack. */
async function warn() {
  const out = [];
  const runs = Number(process.env.RUNS ?? 4);
  for (const w of [375, 768]) {
    for (const url of ["/compare", "/compare/fullcalendar", "/waitlist", "/registry/token"]) {
      for (let i = 0; i < runs; i++) {
        const ctx = await makeContext({ flag: "on", w, h: 812, touch: w === 375, scheme: i % 2 ? "dark" : "light", motion: "no-preference" });
        const page = await ctx.newPage();
        const seen = [];
        page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") seen.push(`${m.type()}: ${m.text().slice(0, 5000)}`); });
        page.on("pageerror", (e) => seen.push(`pageerror: ${e.message}`));
        try {
          await page.goto(BASE + url, { waitUntil: "commit", timeout: NAV });
          // resize and scroll while it hydrates: the chrome's menu/inline switch is the suspect
          for (let k = 0; k < 6; k++) {
            await page.setViewportSize({ width: k % 2 ? 800 : w, height: 812 }).catch(() => {});
            await page.mouse.wheel(0, 400).catch(() => {});
            await page.waitForTimeout(250);
          }
          await page.waitForLoadState("load", { timeout: NAV }).catch(() => {});
          await page.waitForTimeout(1200);
        } catch (e) {
          seen.push(`nav: ${String(e).slice(0, 120)}`);
        }
        out.push({ url, w, i, seen });
        await ctx.close();
      }
      save("warn", out);
    }
  }
  save("warn", out);
}


/** Follow-ups: can the RSVP row shrink, and what happens to the card when the invite is deleted from the calendar. */
async function extra() {
  const out = {};
  const ctx = await makeContext({ flag: "off", w: 1440 });
  const page = await ctx.newPage();
  watch(page, "extra");
  await go(page, "/pricing");
  await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
  for (const w of [430, 390, 375, 360, 320]) {
    await page.setViewportSize({ width: w, height: 812 });
    await page.waitForTimeout(350);
    out[`rsvp${w}`] = await page.evaluate(() => {
      const de = document.documentElement;
      const g = document.querySelector("[role=group][aria-labelledby=invite-rsvp]");
      const card = g.closest("[data-slot=invite] > div");
      const cs = getComputedStyle(card);
      const contentRight = card.getBoundingClientRect().right - parseFloat(cs.paddingRight);
      const rule = g.parentElement.getBoundingClientRect();
      const btn = g.querySelector("button").getBoundingClientRect();
      return { vw: de.clientWidth, docScrollWidth: de.scrollWidth, bodyOverflowX: getComputedStyle(document.body).overflowX, htmlOverflowX: getComputedStyle(de).overflowX, contentRight: Math.round(contentRight), ruleRight: Math.round(rule.right), buttonLeft: Math.round(btn.left), buttonRight: Math.round(btn.right), overhang: Math.round(btn.right - contentRight), beyondViewport: Math.round(btn.right - de.clientWidth), gridCols: getComputedStyle(g).gridTemplateColumns };
    });
  }
  await page.setViewportSize({ width: 360, height: 812 });
  await page.waitForTimeout(300);
  await crop(page, shot("46-rsvp-pending", "light", 360), "[data-slot=invite] > div:last-child", 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);

  // delete the invite the way the calendar lets anyone do it, then try to buy
  await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().click();
  await page.waitForTimeout(800);
  const dlg = page.locator("[role=dialog]").first();
  out.panelButtons = await dlg.locator("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label") || b.innerText.trim()).filter(Boolean));
  const del = dlg.locator("button[aria-label*='elete' i], button[title*='elete' i]").first();
  if (await del.count()) {
    await del.click();
    await page.waitForTimeout(900);
    // some builds confirm
    const confirm = page.locator("[role=alertdialog] button, [role=dialog] button", { hasText: /^delete/i }).first();
    if (await confirm.count()) { await confirm.click().catch(() => {}); await page.waitForTimeout(600); }
    out.afterDelete = await page.evaluate(() => ({ events: document.querySelectorAll("[data-slot=invite-calendar] [data-cal-event]").length, guests: document.querySelector("[data-slot=invite] dl").innerText.replace(/\s+/g, " "), buttons: [...document.querySelectorAll("[role=group][aria-labelledby=invite-rsvp] button")].map((b) => ({ text: b.innerText.replace(/\s+/g, " "), disabled: b.disabled })) }));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.locator("[role=group][aria-labelledby=invite-rsvp] button").first().click({ timeout: 5000 }).catch((e) => (out.clickError = String(e).slice(0, 200)));
    await page.waitForTimeout(600);
    out.afterDeleteThenYes = await page.evaluate(() => ({ outcome: document.querySelector("[data-slot=invite] > div:last-child [role=status]")?.innerText.slice(0, 60) ?? null, stillPending: Boolean(document.querySelector("[role=group][aria-labelledby=invite-rsvp]")), guests: document.querySelector("[data-slot=invite] dl").innerText.replace(/\s+/g, " "), headline: document.querySelector("h1").innerText }));
    await crop(page, shot("47-invite-deleted-then-yes", "light", 1440), "main section", 0);
  } else out.noDeleteButton = true;
  await ctx.close();
  save("extra", out);
}

/** Per-cell <Reveal> inside an overflow-hidden card: the card becomes the view() timeline's scroller, so a cell's progress never changes. */
async function dim() {
  const out = {};
  for (const [w, scheme] of [[1440, "light"], [1024, "light"], [768, "light"], [375, "light"], [1440, "dark"]]) {
    const ctx = await makeContext({ flag: "on", w, h: 900, scheme, motion: "no-preference" });
    const page = await ctx.newPage();
    watch(page, `dim ${scheme}-${w}`);
    for (const url of ["/compare", "/compare/fullcalendar", "/compare/react-big-calendar", "/compare/schedule-x"]) {
      await go(page, url);
      const grids = page.locator("main [data-slot=card].grid");
      const n = await grids.count();
      for (let i = 0; i < n; i++) {
        const g = grids.nth(i);
        await g.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await page.waitForTimeout(450);
        const cells = await g.evaluate((el) => [...el.children].map((c) => { const s = getComputedStyle(c); const p = c.querySelector("p"); return { opacity: Number(s.opacity).toFixed(2), h: Math.round(c.getBoundingClientRect().height), timeline: s.animationTimeline, range: `${s.animationRangeStart} / ${s.animationRangeEnd}`, title: (c.querySelector("h3")?.innerText ?? "").slice(0, 28) }; }));
        out[`${scheme}-${w} ${url} grid${i}`] = cells.map((c) => `${c.opacity} (h${c.h}) ${c.title}`);
        if (cells.some((c) => Number(c.opacity) < 0.99) && (w === 1440 || w === 375) && url !== "/compare/react-big-calendar" && url !== "/compare/schedule-x")
          await g.screenshot({ path: shot(`71-dimmed-cells${url.replace(/\//g, "-")}-grid${i}`, scheme, w) });
      }
    }
    // the same grid with motion reduced, for the pixel comparison
    if (w === 1440 && scheme === "light") {
      const still = await makeContext({ flag: "on", w, h: 900, scheme, motion: "reduce" });
      const sp = await still.newPage();
      await go(sp, "/compare/fullcalendar");
      const g = sp.locator("main [data-slot=card].grid").first();
      await g.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await sp.waitForTimeout(400);
      await g.screenshot({ path: shot("71-dimmed-cells-compare-fullcalendar-grid0-REDUCED-MOTION", scheme, w) });
      await still.close();
    }
    await ctx.close();
  }
  save("dim", out);
}

/** Where the waitlist result lands when focus scrolls to it on a phone, relative to the sticky header. */
async function sticky() {
  const out = {};
  for (const [w, h] of [[375, 812], [375, 667], [1440, 900]]) {
    const ctx = await makeContext({ flag: "on", w, h, touch: w === 375 });
    const page = await ctx.newPage();
    watch(page, `sticky ${w}x${h}`);
    await go(page, "/waitlist");
    await hydrated(page, "main form");
    await page.route("**/api/waitlist", (r) => r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ ok: true }) }));
    await page.locator("main form [name=name]").fill("Ada");
    await page.locator("main form [name=email]").fill("ada@example.invalid");
    await page.locator("main form button[type=submit]").scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => Math.round(scrollY));
    await page.locator("main form button[type=submit]").click();
    await page.locator("main [role=status]").first().waitFor({ timeout: 8000 });
    await page.waitForTimeout(500);
    out[`${w}x${h}`] = await page.evaluate((before) => {
      const a = document.querySelector("main [data-slot=alert]").getBoundingClientRect();
      const hd = document.querySelector("header").getBoundingClientRect();
      return { scrollBefore: before, scrollAfter: Math.round(scrollY), headerBottom: Math.round(hd.bottom), alertTop: Math.round(a.top), alertBottom: Math.round(a.bottom), hiddenUnderHeader: Math.max(0, Math.round(hd.bottom - a.top)), scrollMarginTop: getComputedStyle(document.querySelector("main [data-slot=alert]")).scrollMarginTop };
    }, before);
    if (w === 375) await page.screenshot({ path: shot(`51-waitlist-success-under-header-${h}`, "light", w) });
    await ctx.close();
  }
  save("sticky", out);
}

const parts = { sticky, dim, cta, table, invite, frame, rsvp, forms, token, reveal, warn, extra };
for (const p of PARTS) {
  const t0 = Date.now();
  try {
    await parts[p]();
    console.log(`${p}: done in ${Math.round((Date.now() - t0) / 1000)}s`);
  } catch (e) {
    console.log(`${p}: FAILED ${String(e.stack ?? e).slice(0, 600)}`);
  }
}
const tag = PARTS.join("-") + (process.env.SCHEMES ? `-${process.env.SCHEMES}` : "") + (process.env.FLAGS ? `-${process.env.FLAGS}` : "");
fs.writeFileSync(path.join(OUT, `verify-console-${tag}.json`), JSON.stringify(consoleLog, null, 1));
console.log(`console messages: ${consoleLog.length}; blocked: ${blocked.length}`);
await browser.close();
