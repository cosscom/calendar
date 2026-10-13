// Commerce-area audit sweep: /pricing, /waitlist, /compare, /compare/[competitor], /registry/*.
//
//   ROUND=1 node screenshots/audit/_scripts/commerce.mjs
//   ONLY=waitlist,pricing  SCHEMES=light  WIDTHS=375  MOTIONS=no-preference  — optional filters while iterating
//
// Two passes: motion allowed (the default visitor; plain file names) and prefers-reduced-motion
// (`-reduce` suffix, reveal-heavy pages only). The scroll-driven reveals only run in the first.
//
// Writes PNGs + metrics.json to screenshots/audit/round-$ROUND/commerce/.
// Never reaches Cal.com, Stripe or email: /api/waitlist, /api/checkout and every non-GET to
// /registry/* are intercepted in the browser.

import { chromium } from "@playwright/test";
import { encryptOverrides } from "flags";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const ROUND = process.env.ROUND ?? "1";
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/commerce`);
const ONLY = (process.env.ONLY ?? "waitlist,pricing,compare,registry,narrow,extras").split(",");
const SCHEMES = (process.env.SCHEMES ?? "light,dark").split(",");
const MOTIONS = (process.env.MOTIONS ?? "no-preference,reduce").split(",");
const NOW = new Date(2026, 9, 14, 15, 20, 0); // fixed local clock so the invite calendar is stable

const VIEWPORTS = [
  { w: 375, h: 812, dpr: 2, touch: true },
  { w: 768, h: 1024, dpr: 1, touch: false },
  { w: 1024, h: 768, dpr: 1, touch: false },
  { w: 1440, h: 900, dpr: 1, touch: false },
].filter((v) => !process.env.WIDTHS || process.env.WIDTHS.split(",").includes(String(v.w)));

const SLUGS = ["fullcalendar", "react-big-calendar", "schedule-x"];

function flagsSecret() {
  const env = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8");
  const m = /^FLAGS_SECRET=(.*)$/m.exec(env);
  if (!m) throw new Error("FLAGS_SECRET missing from .env.local");
  return m[1].trim().replace(/^["']|["']$/g, "");
}

fs.mkdirSync(OUT, { recursive: true });
const waitlistOff = await encryptOverrides({ waitlist: false }, flagsSecret());
const browser = await chromium.launch();
const report = { base: BASE, round: Number(ROUND), pages: [], notes: [], shots: 0 };

function save() {
  report.shots = fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).length;
  fs.writeFileSync(path.join(OUT, "metrics.json"), JSON.stringify(report, null, 2));
}

/* ---------- in-page probes ---------- */

const probe = () => {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const paint = (layers) => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = "#fff";
    cx.fillRect(0, 0, 1, 1);
    for (const c of layers) {
      cx.fillStyle = c;
      cx.fillRect(0, 0, 1, 1);
    }
    const [r, g, b] = cx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
  };
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgLayers = (el) => {
    const out = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor;
      if (c && c !== "rgba(0, 0, 0, 0)" && c !== "transparent") out.unshift(c);
    }
    return out;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  const label = (el) =>
    (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.getAttribute("name") || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 60);
  const inCalendar = (el) => Boolean(el.closest("[data-slot=invite-calendar], [data-craft]"));

  const main = document.querySelector("main") ?? document.body;

  // contrast of text in <main>, calendar embed excluded
  const seen = new Map();
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const txt = t.nodeValue.trim();
    const el = t.parentElement;
    if (!txt || !el || !visible(el) || inCalendar(el)) continue;
    const s = getComputedStyle(el);
    const bg = paint(bgLayers(el));
    const fg = paint([...bgLayers(el), s.color]);
    const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const px = parseFloat(s.fontSize);
    const large = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      const key = `${fg}|${bg}|${px}`;
      if (!seen.has(key))
        seen.set(key, { ratio: Math.round(ratio * 100) / 100, px, fg: `rgb(${fg})`, bg: `rgb(${bg})`, sample: txt.slice(0, 50), cls: el.className.toString().slice(0, 90), n: 0 });
      seen.get(key).n += 1;
    }
  }

  const targets = [...main.querySelectorAll("a, button, input:not([type=hidden]), textarea, select, [role=button]")]
    .filter((el) => visible(el) && !inCalendar(el))
    .map((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        slot: el.getAttribute("data-slot"),
        label: label(el),
        w: Math.round(r.width),
        h: Math.round(r.height),
        radius: s.borderTopLeftRadius,
        font: s.fontSize,
        inline: s.display === "inline",
      };
    });

  const tables = [...main.querySelectorAll("table")].map((t) => {
    const wrap = t.parentElement;
    return {
      cols: t.querySelectorAll("thead th").length,
      rows: t.querySelectorAll("tbody tr").length,
      tableWidth: Math.round(t.getBoundingClientRect().width),
      wrapClient: wrap.clientWidth,
      wrapScroll: wrap.scrollWidth,
      scrolls: wrap.scrollWidth > wrap.clientWidth + 1,
      wrapOverflowX: getComputedStyle(wrap).overflowX,
      wrapTabindex: wrap.getAttribute("tabindex"),
      wrapRole: wrap.getAttribute("role"),
      caption: Boolean(t.querySelector("caption")) || t.getAttribute("aria-label") || t.getAttribute("aria-labelledby"),
      theadPosition: getComputedStyle(t.querySelector("thead") ?? t).position,
      rowHeaderPosition: t.querySelector("tbody th") ? getComputedStyle(t.querySelector("tbody th")).position : null,
      emptyHeaders: [...t.querySelectorAll("thead th")].filter((th) => !th.textContent.trim() && !th.getAttribute("aria-label")).length,
      primitive: t.getAttribute("data-slot") === "table",
    };
  });

  const fields = [...main.querySelectorAll("input:not([type=hidden]), textarea, select")].map((el) => ({
    id: el.id,
    name: el.getAttribute("name"),
    type: el.getAttribute("type"),
    required: el.required,
    ariaRequired: el.getAttribute("aria-required"),
    ariaInvalid: el.getAttribute("aria-invalid"),
    describedby: el.getAttribute("aria-describedby"),
    labelled: Boolean(el.labels?.length) || Boolean(el.getAttribute("aria-label")),
    ariaHidden: el.getAttribute("aria-hidden"),
    insideField: Boolean(el.closest("[data-slot=field]")),
    h: Math.round(el.getBoundingClientRect().height),
    font: getComputedStyle(el).fontSize,
  }));

  const wide = [];
  if (de.scrollWidth > de.clientWidth + 1) {
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > vw + 1 && wide.length < 8) wide.push(`${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 60)} right=${Math.round(r.right)}`);
    }
  }

  const h1 = document.querySelector("h1");
  const h1s = h1 && getComputedStyle(h1);
  const boxes = [...main.querySelectorAll("section > div, section > div > div > div")].slice(0, 40).map((d) => Math.round(d.getBoundingClientRect().width));

  return {
    overflow: de.scrollWidth > de.clientWidth + 1,
    scrollWidth: de.scrollWidth,
    clientWidth: de.clientWidth,
    wide,
    h1: h1 && { text: h1.innerText.slice(0, 60), size: h1s.fontSize, line: h1s.lineHeight, weight: h1s.fontWeight },
    h1Count: document.querySelectorAll("h1").length,
    headings: [...main.querySelectorAll("h1,h2,h3,h4")].filter(visible).map((h) => `${h.tagName.toLowerCase()}:${getComputedStyle(h).fontSize}`),
    containerWidths: [...new Set(boxes)].sort((a, b) => b - a).slice(0, 6),
    lowContrast: [...seen.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 14),
    smallTargets: targets.filter((t) => !t.inline && (t.h < 24 || t.w < 24)),
    controls: targets.filter((t) => t.tag !== "a" || t.slot === "button"),
    tables,
    fields,
    reveals: document.querySelectorAll(".landing-reveal").length,
    // the hero's ruled rows: a rule that is narrower than its row stops short of the frame
    heroRules: [...(main.querySelector("section")?.querySelectorAll(".divide-y > *:not(:last-child)") ?? [])].map((el) => ({
      width: Math.round(el.getBoundingClientRect().width),
      row: Math.round(el.parentElement.getBoundingClientRect().width),
      stacked: getComputedStyle(el).borderBottomWidth !== "0px",
    })),
    tableColumns: [...main.querySelectorAll("table")].map((t) => [...t.querySelectorAll("thead th")].map((th) => Math.round(th.getBoundingClientRect().width))),
    cls: (window.__cls ?? 0).toFixed ? Number((window.__cls ?? 0).toFixed(4)) : 0,
    js: (() => {
      const r = performance.getEntriesByType("resource").filter((e) => e.initiatorType === "script" || /\.js(\?|$)/.test(e.name));
      return { files: r.length, kb: Math.round(r.reduce((n, e) => n + (e.decodedBodySize || 0), 0) / 1024) };
    })(),
  };
};

/** Every <Reveal>, brought fully on screen, must rest at opacity 1. Returns the ones that do not. */
const revealProbe = async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const dim = [];
  let checked = 0;
  for (const el of document.querySelectorAll(".landing-reveal")) {
    const tall = el.getBoundingClientRect().height > innerHeight - 80;
    if (tall) scrollTo(0, el.getBoundingClientRect().top + scrollY - 80);
    else el.scrollIntoView({ block: "center" });
    await frame();
    const r = el.getBoundingClientRect();
    if (!tall && (r.top < 0 || r.bottom > innerHeight)) continue;
    checked++;
    const cs = getComputedStyle(el);
    if (Number(cs.opacity) < 0.999 || (cs.translate !== "none" && cs.translate !== "0px")) {
      dim.push({ opacity: Number(cs.opacity).toFixed(2), translate: cs.translate, h: Math.round(r.height), text: el.innerText.trim().slice(0, 40) });
    }
  }
  scrollTo(0, 0);
  await frame();
  return { checked, dim };
};

/** Sentences in <main> that name a price or call something free or paid. */
const offerWords = () => {
  const re = /\$\s?\d|€\s?\d|\bfree\b|\bpaid\b|\bprice[ds]?\b|\bpricing\b|\btiers?\b|\bpurchase[ds]?\b|\bpay\b|\bcharges?\b|\bbuy\b|\bbought\b/i;
  const out = new Set();
  const walker = document.createTreeWalker(document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const text = t.nodeValue.trim().replace(/\s+/g, " ");
    if (text && re.test(text)) out.add(text.slice(0, 140));
  }
  return [...out];
};

/* ---------- harness ---------- */

let MOTION = "no-preference";

async function makeContext(vp, scheme, { flagOff = false, js = true, motion = MOTION } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: vp.dpr,
    hasTouch: vp.touch,
    isMobile: vp.touch,
    colorScheme: scheme,
    reducedMotion: motion,
    javaScriptEnabled: js,
  });
  if (flagOff) await ctx.addCookies([{ name: "vercel-flag-overrides", value: waitlistOff, domain: "localhost", path: "/" }]);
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
  // nothing in this sweep may reach Stripe, Cal.com or a mail provider
  await ctx.route("**/api/checkout**", (r) => r.fulfill({ status: 204, body: "" }));
  await ctx.route("**/api/waitlist**", (r) => r.fulfill({ status: 599, contentType: "application/json", body: '{"error":"unstubbed"}' }));
  await ctx.route("**/registry/**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  if (js) await ctx.clock.setFixedTime(NOW);
  return ctx;
}

function session(ctx, vp, scheme, { js = true } = {}) {
  const tag = `${scheme}-${vp.w}${MOTION === "reduce" ? "-reduce" : ""}`;
  let hovering = false;
  let page;
  let current;
  const file = (name) => path.join(OUT, `${name}--${tag}.png`);
  const api = {
    tag,
    get page() {
      return page;
    },
    async open(url, surface, { expectPath } = {}) {
      page ??= await ctx.newPage();
      current = { surface, url, tag, console: [], failed: [] };
      page.removeAllListeners("console");
      page.removeAllListeners("pageerror");
      page.removeAllListeners("response");
      page.on("console", (m) => m.type() === "error" && !current.stubbing && current.console.push(m.text().slice(0, 300)));
      page.on("pageerror", (e) => current.console.push(`pageerror: ${e.message.slice(0, 300)}`));
      page.on("response", (r) => r.status() >= 400 && !current.stubbing && current.failed.push(`${r.status()} ${new URL(r.url()).pathname}`));
      const res = await page.goto(BASE + url, { waitUntil: "load", timeout: 90000 });
      current.status = res?.status();
      current.finalPath = new URL(page.url()).pathname + new URL(page.url()).search;
      if (expectPath && new URL(page.url()).pathname !== expectPath) current.unexpected = `expected ${expectPath}`;
      await api.settle();
      report.pages.push(current);
      return current;
    },
    async settle(ms = 500) {
      // the Next dev indicator is not part of the site
      if (js) await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
      await page.evaluate(() => document.fonts.ready).catch(() => {});
      await page.waitForTimeout(ms);
    },
    async hydrated(selector) {
      await page
        .waitForFunction((s) => { const el = document.querySelector(s); return el && Object.keys(el).some((k) => k.startsWith("__reactProps") || k.startsWith("__reactFiber")); }, selector, { timeout: 30000 })
        .catch(() => current.console.push(`hydration probe timed out: ${selector}`));
    },
    async probe(extra = {}) {
      Object.assign(current, await page.evaluate(probe), { offerWords: await page.evaluate(offerWords) }, extra);
      if (MOTION !== "reduce") current.reveal = await page.evaluate(revealProbe);
    },
    note(k, v) {
      current[k] = v;
    },
    async full(name) {
      await page.screenshot({ path: file(name), fullPage: true });
      report.shots++;
    },
    async view(name) {
      await page.screenshot({ path: file(name) });
      report.shots++;
    },
    /** Element crop in document coordinates, so a sticky header never lands on top of it. */
    async crop(name, locator, pad = 12) {
      const loc = typeof locator === "string" ? page.locator(locator).first() : locator;
      if (!(await loc.count())) {
        current.console.push(`crop target missing: ${name}`);
        return;
      }
      // bring it on screen first, so scroll-driven reveals inside it have run (a hover would be lost by scrolling)
      if (!hovering) {
        await loc.evaluate((el) => el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight ? "start" : "center" }));
        await page.waitForTimeout(200);
      }
      const box = await loc.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height };
      });
      // a sticky header paints at the scroll offset in a full-page capture; un-stick it for the shot
      await page.evaluate(() => {
        window.__stuck = [...document.querySelectorAll("body *")].filter((n) => !n.closest("main") && getComputedStyle(n).position === "sticky");
        for (const n of window.__stuck) n.style.setProperty("position", "static", "important");
      });
      const dw = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth));
      const x = Math.max(0, box.x - pad);
      const y = Math.max(0, box.y - pad);
      await page.screenshot({
        path: file(name),
        fullPage: true,
        clip: { x, y, width: Math.min(dw - x, box.width + pad * 2), height: box.height + pad * 2 },
      });
      await page.evaluate(() => { for (const n of window.__stuck ?? []) n.style.removeProperty("position"); });
      report.shots++;
    },
    async hover(locator) {
      await locator.hover();
      hovering = true;
      await page.waitForTimeout(250);
    },
    async unhover() {
      await page.mouse.move(2, 2);
      hovering = false;
    },
    /** Move focus with the keyboard so :focus-visible applies. */
    async keyFocus(locator) {
      const loc = typeof locator === "string" ? page.locator(locator).first() : locator;
      await loc.evaluate((el) => {
        const all = [...document.querySelectorAll("a[href], button:not([disabled]), input:not([type=hidden]):not([tabindex='-1']), textarea, select, [tabindex]:not([tabindex='-1'])")].filter((n) => n.getClientRects().length);
        const i = all.indexOf(el);
        (all[i + 1] ?? document.body).focus();
        window.__wantFocus = el;
      });
      await page.keyboard.press("Shift+Tab");
      const ok = await page.evaluate(() => document.activeElement === window.__wantFocus);
      if (!ok) await loc.focus();
      await page.waitForTimeout(200);
      return loc.evaluate((el) => {
        const s = getComputedStyle(el);
        return { focusVisible: el.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, boxShadow: s.boxShadow.slice(0, 120) };
      });
    },
    async close() {
      await page?.close();
    },
  };
  return api;
}

/* ---------- surfaces ---------- */

async function waitlist(s) {
  const { page } = await s.open("/waitlist", "waitlist").then(() => s);
  const form = page.locator("main form");
  await s.hydrated("main form");
  await s.probe();
  await s.full("01-waitlist-full");
  await s.crop("02-waitlist-form-empty", form);

  await page.locator("main form [name=name]").focus();
  await page.waitForTimeout(250);
  await s.crop("03-waitlist-form-focus-input", form);
  await page.locator("main form [name=notes]").focus();
  await page.waitForTimeout(250);
  await s.crop("04-waitlist-form-focus-textarea", form);

  const submit = form.locator("button[type=submit]");
  s.note("submitFocus", await s.keyFocus(submit));
  await s.crop("05-waitlist-form-focus-submit", form);
  await page.evaluate(() => document.activeElement?.blur());
  await s.hover(submit);
  await s.crop("06-waitlist-cta-hover", form);
  await s.unhover();

  s.note("stubbing", true); // the 400 / 429 / aborted responses below are ours
  let calls = 0;
  let respond = (r) => r.fulfill({ status: 599, body: "{}" });
  await page.route("**/api/waitlist", (r) => {
    calls++;
    return respond(r);
  });

  // empty submit: whatever the page shows for a missing required field
  await submit.click();
  await page.waitForTimeout(400);
  const emptyState = await page.evaluate(() => ({
    active: document.activeElement?.id,
    nativeMessage: document.activeElement?.validationMessage,
    ariaInvalid: [...document.querySelectorAll("main form [aria-invalid=true]")].length,
    inlineErrors: [...document.querySelectorAll("main form [role=alert], main form [data-slot=field-error]")].map((e) => e.textContent),
  }));
  await s.crop("07-waitlist-form-invalid-empty", form);

  await page.locator("main form [name=name]").fill("Audit Bot");
  await page.locator("main form [name=email]").fill("not-an-email");
  await submit.click();
  await page.waitForTimeout(400);
  const emailState = await page.evaluate(() => ({
    active: document.activeElement?.id,
    nativeMessage: document.activeElement?.validationMessage,
    ariaInvalid: [...document.querySelectorAll("main form [aria-invalid=true]")].length,
    inlineErrors: [...document.querySelectorAll("main form [role=alert], main form [data-slot=field-error]")].map((e) => e.textContent),
    emailBorder: getComputedStyle(document.querySelector("main form [name=email]").closest("[data-slot=input-control]")).borderColor,
    emailDescribedby: document.querySelector("main form [name=email]").getAttribute("aria-describedby"),
  }));
  await s.crop("08-waitlist-form-invalid-email", form);
  s.note("validation", { emptyState, emailState, requestsWhileInvalid: calls });

  // submitting → server error
  await page.locator("main form [name=email]").fill("audit@example.invalid");
  await page.locator("main form [name=company]").fill("Audit Co");
  await page.locator("main form [name=notes]").fill("A scheduling view for a clinic.");
  let release;
  const held = new Promise((r) => (release = r));
  respond = async (r) => {
    await held;
    return r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "That email doesn't look right." }) });
  };
  await submit.click();
  await page.locator("main form[aria-busy=true]").waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  s.note("submitting", await submit.evaluate((b) => ({ disabled: b.disabled, ariaDisabled: b.getAttribute("aria-disabled"), text: b.innerText, inputsDisabled: [...b.form.elements].filter((e) => e.disabled).length })));
  await s.crop("09-waitlist-form-submitting", form);
  release();
  await page.locator("main form [data-slot=field-error]").first().waitFor({ timeout: 5000 }).catch(() => {});
  s.note("errorState", await page.evaluate(() => { const a = document.querySelector("main form [data-slot=field-error]"); return a && { text: a.textContent, color: getComputedStyle(a).color, focusMoved: document.activeElement?.getAttribute("name") ?? document.activeElement?.getAttribute("data-slot") ?? document.activeElement?.tagName, emailAriaInvalid: document.querySelector("main form [name=email]").getAttribute("aria-invalid"), describedby: document.querySelector("main form [name=email]").getAttribute("aria-describedby"), fieldErrors: [...document.querySelectorAll("main form [data-slot=field-error]")].map((e) => e.textContent) }; }));
  await s.crop("10-waitlist-form-error", form);

  // a rejected address blocks resubmission until it is edited
  await page.locator("main form [name=email]").fill("audit+retry@example.invalid");
  respond = (r) => r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "Too many requests — try again in a few minutes." }) });
  await submit.click();
  await page.waitForTimeout(500);
  s.note("failureFocus", await page.evaluate(() => { const el = document.activeElement; return { slot: el?.getAttribute("data-slot"), role: el?.getAttribute("role"), text: el?.textContent?.slice(0, 60) }; }));
  await s.crop("11-waitlist-form-error-ratelimit", form);

  respond = (r) => r.abort("failed");
  await submit.click();
  await page.waitForTimeout(500);
  await s.crop("12-waitlist-form-error-network", form);

  const formBox = await form.boundingBox();
  respond = (r) => r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  await submit.click();
  const done = page.locator("main [role=status]").first();
  await done.waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  const doneBox = await done.boundingBox();
  s.note("success", { formHeightBefore: Math.round(formBox?.height ?? 0), heightAfter: Math.round(doneBox?.height ?? 0), focus: await page.evaluate(() => document.activeElement?.getAttribute("data-slot") ?? document.activeElement?.tagName) });
  s.note("successClearOfHeader", await page.evaluate(() => {
    const header = document.querySelector("header").getBoundingClientRect();
    const alert = document.querySelector("main [role=status]").getBoundingClientRect();
    return { headerBottom: Math.round(header.bottom), alertTop: Math.round(alert.top), alertBottom: Math.round(alert.bottom), viewport: innerHeight, clear: alert.top >= header.bottom && alert.bottom <= innerHeight };
  }));
  await s.view("13-waitlist-form-success-viewport");
  await s.crop("13-waitlist-form-success", page.locator("main section").first());

  // success with a routing redirect — fresh page, same stub
  await page.reload({ waitUntil: "load", timeout: 90000 });
  await s.hydrated("main form");
  await s.settle();
  await page.route("**/api/waitlist", (r) => r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ ok: true, message: "Thanks — pick a time and we'll walk you through the registry.", redirectUrl: "https://example.invalid/next" }) }));
  await page.locator("main form [name=name]").fill("Audit Bot");
  await page.locator("main form [name=email]").fill("audit@example.invalid");
  await page.locator("main form button[type=submit]").click();
  await page.locator("main [role=status]").first().waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  await s.crop("14-waitlist-form-success-redirect", page.locator("main [role=status]").first());

  await page.reload({ waitUntil: "load", timeout: 90000 });
  await s.settle();
  s.note("stubbing", false);
  await s.crop("15-waitlist-faq", page.locator("main > section").nth(1));
}

async function pricing(s) {
  const cur = await s.open("/pricing", "pricing", { expectPath: "/pricing" });
  const { page } = s;
  if (cur.unexpected) {
    report.notes.push(`flag override failed at ${s.tag}: /pricing landed on ${cur.finalPath}`);
    return;
  }
  await page.locator("[data-cal-event]").first().waitFor({ timeout: 30000 }).catch(() => cur.console.push("invite calendar never rendered an event"));
  await s.settle(800);
  await s.probe();
  // is the invite actually on the calendar the hero says it is on?
  s.note("inviteCalendar", await page.evaluate(() => {
    const box = document.querySelector("main [data-slot=invite-calendar]");
    const b = box.getBoundingClientRect();
    const onScreen = [...box.querySelectorAll("[data-cal-event]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= b.top && r.bottom <= b.bottom && r.left >= b.left && r.right <= b.right + 1; }).length;
    const card = box.nextElementSibling.getBoundingClientRect();
    const sideBySide = Math.abs(card.top - b.top) < 2;
    return { calendarWidth: Math.round(b.width), calendarHeight: Math.round(b.height), eventsFullyVisible: onScreen, toolbar: (box.querySelector("[role=toolbar], header")?.innerText ?? box.innerText).replace(/\s+/g, " ").slice(0, 60), toolbarRows: new Set([...box.querySelectorAll("button")].slice(0, 6).map((x) => Math.round(x.getBoundingClientRect().top))).size, sideBySide, blankBelowCalendar: sideBySide ? Math.round(card.height - b.height) : 0 };
  }));
  // pricing.spec.ts is skipped while the waitlist flag is on, so its assertions are repeated here with the flag off
  const index = await (await page.request.get(BASE + "/r/registry.json")).json();
  const files = index.items.find((i) => i.name === "kloq").files.length;
  const spec = {
    h1Invite: /invite/.test(await page.locator("h1").innerText()),
    pending: await page.getByText("You · pending").isVisible(),
    whatLandsMatchesRegistryIndex: await page.getByRole("heading", { level: 2, name: new RegExp(`^${files} files\\.`) }).isVisible(),
    checkoutLinks: await page.locator('a[href="/api/checkout"]').evaluateAll((as) => as.map((a) => ({ text: a.textContent, nextLink: Object.keys(a).some((k) => k.startsWith("__reactProps")) && a.getAttribute("data-slot") }))),
  };
  await s.full("20-pricing-full");
  const hero = page.locator("main > section").first();
  await s.crop("21-pricing-hero", hero, 0);

  const invite = page.locator("[data-slot=invite]");
  const rsvp = page.locator("[aria-labelledby=invite-rsvp] button");
  await s.crop("22-pricing-invite-pending", invite);
  s.note("rsvpButtons", await rsvp.evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); const st = getComputedStyle(b); return { text: b.innerText.replace(/\s+/g, " "), h: Math.round(r.height), radius: st.borderTopLeftRadius, font: st.fontSize, slot: b.getAttribute("data-slot"), wraps: b.scrollHeight > 52 }; })));

  await s.hover(rsvp.nth(0));
  await s.crop("23-pricing-invite-hover-yes", invite);
  await s.hover(rsvp.nth(1));
  await s.crop("24-pricing-invite-hover-maybe", invite);
  await s.unhover();
  s.note("rsvpFocus", await s.keyFocus(rsvp.nth(0)));
  await s.crop("25-pricing-invite-focus-yes", invite);
  s.note("rsvpFocusOutline", await s.keyFocus(rsvp.nth(1)));
  await s.crop("26-pricing-invite-focus-maybe", invite);

  const change = page.locator("button", { hasText: "change answer" });
  await rsvp.nth(0).click();
  await page.waitForTimeout(500);
  spec.accepted = (await page.getByText("You're in.").isVisible()) && (await page.getByRole("link", { name: "Continue to checkout" }).isVisible()) && (await page.getByText("You · accepted").isVisible());
  s.note("specEquivalent", spec);
  s.note("rsvpFocusAfterAnswer", await page.evaluate(() => document.activeElement?.getAttribute("role") ?? document.activeElement?.tagName));
  await s.crop("27-pricing-invite-accepted", invite);
  s.note("changeAnswer", await change.evaluate((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }));
  s.note("changeFocus", await s.keyFocus(change));
  await s.crop("28-pricing-invite-accepted-focus-change", invite);
  await change.click();
  await page.waitForTimeout(300);
  await rsvp.nth(1).click();
  await page.waitForTimeout(500);
  await s.crop("29-pricing-invite-tentative", invite);
  await change.click();
  await page.waitForTimeout(300);
  await rsvp.nth(2).click();
  await page.waitForTimeout(500);
  await s.crop("30-pricing-invite-declined", invite);
  await change.click();
  await page.waitForTimeout(300);

  // the event panel, opened from the embedded calendar
  const ev = page.locator("[data-cal-event]").first();
  if (await ev.count()) {
    await ev.scrollIntoViewIfNeeded();
    await ev.click({ force: true }).catch(() => {});
    await page.waitForTimeout(900);
    await s.view("31-pricing-invite-event-panel");
    const del = page.getByRole("button", { name: "Delete event" });
    if (await del.count()) {
      await del.click().catch(() => {});
      await page.waitForTimeout(500);
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const survives = (await page.locator("[data-slot=invite-calendar] [data-cal-event]").count()) > 0;
    await rsvp.nth(0).click();
    await page.waitForTimeout(400);
    s.note("inviteAfterDelete", { deleteOffered: (await del.count()) > 0 || survives, eventStillOnCalendar: survives, yesStillWorks: await page.getByText("You're in.").isVisible() });
    await s.crop("31-pricing-invite-after-delete-then-yes", invite);
    await change.click();
    await page.waitForTimeout(300);
  }

  const sec = (i) => page.locator("main > section").nth(i);
  await s.crop("32-pricing-what-lands", sec(1), 0);
  await s.crop("33-pricing-tiers", sec(2), 0);
  const tierCtas = sec(2).locator("[data-slot=button]");
  await s.hover(tierCtas.nth(1));
  await s.crop("34-pricing-tiers-hover-source", sec(2).locator("div.grid").first());
  await s.unhover();
  s.note("tierFocus", await s.keyFocus(tierCtas.nth(1)));
  await s.crop("35-pricing-tiers-focus-source", sec(2).locator("div.grid").first());
  await s.crop("36-pricing-faq", sec(3), 0);
  await s.crop("37-pricing-outro", sec(4), 0);
  await s.hover(sec(4).locator("[data-slot=button]").first());
  await s.crop("38-pricing-outro-hover", sec(4).locator("div.flex-wrap").first(), 24);
  await s.unhover();
}

async function compare(s) {
  await s.open("/compare", "compare-index");
  const { page } = s;
  await s.probe();
  await s.full("40-compare-index-full");
  const cards = page.locator('main a[href^="/compare/"]');
  const grid = page.locator("main > section").nth(1).locator("div.grid").first();
  await s.hover(cards.nth(0));
  await s.crop("41-compare-index-card-hover", grid);
  await s.unhover();
  s.note("cardFocus", await s.keyFocus(cards.nth(1)));
  await s.crop("42-compare-index-card-focus", grid);
  await s.crop("43-compare-index-cta", page.locator("main > section").nth(2), 0);

  for (const [i, slug] of SLUGS.entries()) {
    const n = 50 + i * 10;
    await s.open(`/compare/${slug}`, `compare-${slug}`);
    await s.probe();
    await s.full(`${n}-compare-${slug}-full`);
    const sec = (k) => page.locator("main > section").nth(k);
    await s.crop(`${n + 1}-compare-${slug}-hero`, sec(0), 0);
    const wrap = page.locator("main table").first().locator("xpath=..");
    await s.crop(`${n + 2}-compare-${slug}-table`, wrap);
    const scrolls = await wrap.evaluate((w) => w.scrollWidth > w.clientWidth + 1);
    if (scrolls) {
      await wrap.evaluate((w) => (w.scrollLeft = w.scrollWidth));
      await page.waitForTimeout(200);
      await s.crop(`${n + 3}-compare-${slug}-table-scrolled-end`, wrap);
      await wrap.evaluate((w) => (w.scrollLeft = 0));
    }
    // mid-table viewport: is there any header context left once the thead scrolls away?
    await page.locator("main table tbody tr").nth(6).scrollIntoViewIfNeeded();
    await page.evaluate(() => { const r = document.querySelectorAll("main table tbody tr")[6]; if (r) scrollTo(0, r.getBoundingClientRect().top + scrollY - 80); });
    await page.waitForTimeout(250);
    await s.view(`${n + 4}-compare-${slug}-table-midscroll`);
    await page.evaluate(() => scrollTo(0, 0));
    await s.crop(`${n + 5}-compare-${slug}-choose`, sec(2), 0);
    await s.crop(`${n + 6}-compare-${slug}-migration`, sec(4), 0);
    await s.crop(`${n + 7}-compare-${slug}-sources-cta`, sec(5), 0);
    if (i === 0) {
      const ctas = sec(5).locator("[data-slot=button]");
      await s.hover(ctas.nth(0));
      await s.crop(`${n + 8}-compare-${slug}-cta-hover`, sec(5).locator("div.flex-wrap").first(), 24);
      await s.unhover();
      s.note("sourceLinkFocus", await s.keyFocus(sec(5).locator("ul a").first()));
      await s.crop(`${n + 9}-compare-${slug}-source-link-focus`, sec(5).locator("ul").first(), 16);
    }
  }
  await s.open("/compare/not-a-library", "compare-unknown");
  await s.full("80-compare-unknown");
}

async function registry(s) {
  const { page } = await s.open("/registry/token", "registry-token-ask").then(() => s);
  await s.probe();
  await s.full("85-registry-token-ask-full");
  const form = page.locator("main form").first();
  const input = form.locator("input[type=email]");
  await input.focus();
  await page.waitForTimeout(250);
  await s.crop("86-registry-token-ask-focus", form, 24);
  await input.fill("not-an-email");
  await page.evaluate(() => document.activeElement?.blur());
  s.note("tokenForm", await form.evaluate((f) => { const i = f.querySelector("input[type=email]"); const b = f.querySelector("button"); return { inputH: Math.round(i.closest("[data-slot=input-control]").getBoundingClientRect().height), buttonH: Math.round(b.getBoundingClientRect().height), ariaInvalid: i.getAttribute("aria-invalid"), validity: i.validity.valid, visibleLabel: Boolean(i.labels?.length), autocomplete: i.getAttribute("autocomplete") }; }));
  await s.crop("87-registry-token-ask-invalid", form, 24);
  // hold the server action in the browser: pending state, then a stubbed redirect to ?sent=1
  await input.fill("audit@example.invalid");
  let releaseAction;
  const actionHeld = new Promise((r) => (releaseAction = r));
  await page.route("**/registry/token**", async (route) => {
    if (route.request().method() === "GET") return route.continue();
    await actionHeld;
    return route.fulfill({ status: 200, headers: { "x-action-redirect": "/registry/token?sent=1;push", "content-type": "text/plain" }, body: "" });
  });
  await form.locator("button").click();
  await page.waitForTimeout(500);
  s.note("tokenPending", await form.evaluate((f) => { const b = f.querySelector("button"); return { ariaBusy: f.getAttribute("aria-busy"), disabled: b.disabled, loading: b.hasAttribute("data-loading") }; }));
  await s.crop("87-registry-token-ask-pending", form, 24);
  releaseAction();
  await page.waitForURL(/sent=1/, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  s.note("tokenSentAfterSubmit", await page.evaluate(() => { const el = document.activeElement; const h = document.querySelector("header").getBoundingClientRect(); const r = el?.getBoundingClientRect(); return { url: location.search, focus: el?.getAttribute("data-slot") ?? el?.tagName, role: el?.getAttribute("role"), clear: r ? r.top >= h.bottom : null }; }));
  await page.unroute("**/registry/token**");
  await page.goto(BASE + "/registry/token", { waitUntil: "load", timeout: 90000 });
  await s.settle();
  await input.fill("not-an-email");
  s.note("sendFocus", await s.keyFocus(form.locator("button")));
  await s.crop("88-registry-token-ask-focus-button", form, 24);
  await s.hover(form.locator("button"));
  await s.crop("89-registry-token-ask-hover-button", form, 24);
  await s.unhover();

  await s.open("/registry/token?sent=1", "registry-token-sent");
  await s.probe();
  await s.full("90-registry-token-sent-full");
  await s.open("/registry/token?expired=1", "registry-token-expired");
  await s.probe();
  await s.full("91-registry-token-expired-full");
  // a malformed key fails the HMAC check locally — it never reaches Stripe
  await s.open("/registry/token?k=bm90LWEta2V5.bm90LWEtc2ln", "registry-token-badkey");
  await s.full("92-registry-token-badkey-full");
  // no session_id → the page redirects before touching Stripe
  await s.open("/registry/welcome", "registry-welcome-nosession");
  await s.full("93-registry-welcome-nosession");
}

/** 320 and 360 wide, and a short 375: the cases that broke after round 2. */
async function narrow(scheme) {
  for (const w of [320, 360]) {
    const vp = { w, h: 640, dpr: 2, touch: true };
    const off = await makeContext(vp, scheme, { flagOff: true });
    const p = session(off, vp, scheme);
    try {
      const cur = await p.open("/pricing", "pricing-narrow", { expectPath: "/pricing" });
      if (!cur.unexpected) {
        await p.page.locator("[data-cal-event]").first().waitFor({ timeout: 30000 }).catch(() => {});
        await p.settle(600);
        const group = p.page.locator("[aria-labelledby=invite-rsvp]");
        p.note("rsvpFit", await group.evaluate((g) => {
          const box = g.getBoundingClientRect();
          return {
            docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            buttons: [...g.querySelectorAll("button")].map((b) => {
              const r = b.getBoundingClientRect();
              const [label, meta] = b.querySelectorAll("span");
              return { text: b.innerText.replace(/\s+/g, " "), h: Math.round(r.height), overhang: Math.round(r.right - box.right), labelCut: label.scrollWidth > label.clientWidth, metaCut: meta.getBoundingClientRect().right > r.right };
            }),
          };
        }));
        await p.crop("22-pricing-invite-pending", p.page.locator("[data-slot=invite]"));
      }
    } catch (e) {
      report.notes.push(`${p.tag} narrow pricing: ${e.message.split("\n")[0]}`);
    }
    await off.close();

    const on = await makeContext(vp, scheme);
    const c = session(on, vp, scheme);
    try {
      await c.open("/compare/react-big-calendar", "compare-narrow");
      const table = c.page.locator("main table").first();
      c.note("tableFit", await table.evaluate((t) => ({
        docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        clipped: [...t.querySelectorAll("td, th")].filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.innerText.slice(0, 40)),
      })));
      await c.crop("62-compare-react-big-calendar-table", table.locator("xpath=.."));
    } catch (e) {
      report.notes.push(`${c.tag} narrow compare: ${e.message.split("\n")[0]}`);
    }
    await on.close();
  }

  // a short phone: does the confirmation land clear of the sticky header?
  const vp = { w: 375, h: 667, dpr: 2, touch: true };
  const ctx = await makeContext(vp, scheme);
  const s = session(ctx, { ...vp, w: "375x667" }, scheme);
  try {
    await s.open("/waitlist", "waitlist-short");
    await s.hydrated("main form");
    const { page } = s;
    await page.route("**/api/waitlist", (r) => r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ ok: true }) }));
    await page.locator("main form [name=name]").fill("Audit Bot");
    await page.locator("main form [name=email]").fill("audit@example.invalid");
    await page.locator("main form button[type=submit]").click();
    await page.locator("main [role=status]").first().waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    s.note("successClearOfHeader", await page.evaluate(() => {
      const header = document.querySelector("header").getBoundingClientRect();
      const alert = document.querySelector("main [role=status]").getBoundingClientRect();
      return { headerBottom: Math.round(header.bottom), alertTop: Math.round(alert.top), alertBottom: Math.round(alert.bottom), clear: alert.top >= header.bottom && alert.bottom <= innerHeight };
    }));
    await s.view("13-waitlist-form-success-viewport");
  } catch (e) {
    report.notes.push(`${s.tag} short waitlist: ${e.message.split("\n")[0]}`);
  }
  await ctx.close();
}

/* ---------- run ---------- */

for (const motion of MOTIONS) {
  MOTION = motion;
  const reduced = motion === "reduce";
  for (const scheme of SCHEMES) {
    for (const vp of VIEWPORTS) {
      // the reduced pass repeats only the reveal-heavy pages, at the two ends of the range
      if (reduced && vp.w !== 375 && vp.w !== 1440) continue;
      const on = await makeContext(vp, scheme);
      const s = session(on, vp, scheme);
      for (const [name, run] of [["waitlist", waitlist], ["compare", compare], ["registry", registry]]) {
        if (!ONLY.includes(name) || (reduced && name !== "compare")) continue;
        try {
          await run(s);
        } catch (e) {
          report.notes.push(`${s.tag} ${name}: ${e.message.split("\n")[0]}`);
        }
      }
      await on.close();

      if (ONLY.includes("pricing")) {
        const off = await makeContext(vp, scheme, { flagOff: true });
        const p = session(off, vp, scheme);
        try {
          await pricing(p);
          if (vp.w === 1440 || vp.w === 375) {
            // the same pages with the flag off: selling copy instead of waitlist copy
            await p.open("/compare/fullcalendar", "compare-fullcalendar-selling");
            await p.probe();
            await p.full("81-compare-fullcalendar-selling-full");
            await p.crop("81-compare-fullcalendar-sources-cta-selling", p.page.locator("main > section").nth(5), 0);
            await p.open("/waitlist", "waitlist-selling");
            await p.open("/registry/welcome", "registry-welcome-nosession-selling");
          }
        } catch (e) {
          report.notes.push(`${p.tag} (flag off): ${e.message.split("\n")[0]}`);
        }
        await off.close();
      }
      save();
      console.log(`done ${scheme}-${vp.w}${reduced ? " (reduced motion)" : ""}`);
    }
    if (!reduced && ONLY.includes("narrow")) {
      await narrow(scheme);
      save();
      console.log(`done ${scheme} narrow`);
    }
  }
}
MOTION = "no-preference";

if (ONLY.includes("extras")) {
  const vp = VIEWPORTS.find((v) => v.w === 1440) ?? VIEWPORTS.at(-1);
  // no JavaScript, motion allowed: what a crawler or a slow hydration sees below the fold
  for (const [name, url, flagOff] of [["95-nojs-compare-fullcalendar-full", "/compare/fullcalendar", false], ["96-nojs-waitlist-full", "/waitlist", false], ["97-nojs-pricing-full", "/pricing", true]]) {
    const ctx = await makeContext(vp, "light", { js: false, motion: "no-preference", flagOff });
    const s = session(ctx, vp, "light", { js: false });
    try {
      await s.open(url, name.slice(3, -5));
      await s.settle(1200);
      await s.full(name);
      s.note("hiddenReveals", await s.page.evaluate(() => [...document.querySelectorAll(".landing-reveal")].filter((e) => getComputedStyle(e).opacity === "0").length));
    } catch (e) {
      report.notes.push(`${name}: ${e.message.split("\n")[0]}`);
    }
    await ctx.close();
  }
}

await browser.close();
save();

const flat = report.pages.map((p) => `${p.tag.padEnd(10)} ${p.surface.padEnd(34)} ${String(p.status).padEnd(4)} overflow=${p.overflow ?? "-"} errors=${p.console.length} failed=${p.failed.length}${p.unexpected ? " UNEXPECTED " + p.finalPath : ""}`);
console.log(flat.join("\n"));
for (const p of report.pages) for (const c of new Set(p.console)) console.log(`  [${p.tag} ${p.surface}] ${c}`);
if (report.notes.length) console.log("notes:\n  " + report.notes.join("\n  "));
console.log(`${report.shots} screenshots → ${path.relative(ROOT, OUT)}`);
