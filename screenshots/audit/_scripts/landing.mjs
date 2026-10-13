// Golden audit — area `landing` (landing page + site chrome + 404).
//
//   ROUND=1 node screenshots/audit/_scripts/landing.mjs
//   ONLY=sweep,states node screenshots/audit/_scripts/landing.mjs   (subset of phases)
//
// Writes PNGs + metrics.json to screenshots/audit/round-$ROUND/landing/.
// Needs the dev server on :3217 (or KLOQ_URL). Reads FLAGS_SECRET from .env.local to
// pin the `waitlist` flag per context via the encrypted `vercel-flag-overrides` cookie.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const ROUND = process.env.ROUND ?? "1";
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/landing`);
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean);
const on = (phase) => ONLY.length === 0 || ONLY.includes(phase);

fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  375: { h: 812, dpr: 2, mobile: true },
  768: { h: 1024, dpr: 1 },
  1024: { h: 768, dpr: 1 },
  1440: { h: 900, dpr: 1 },
};
const WIDTHS = [375, 768, 1024, 1440];
const SCHEMES = ["light", "dark"];
const QUICK_ADD_TEXT = "lunch with sam@acme.com tomorrow 1pm at Padella";
const SECTIONS = ["hero", "physics", "quickadd", "keyboard", "scale", "themes", "install", "outro"];

// flag overrides
try {
  process.loadEnvFile(path.join(ROOT, ".env.local"));
} catch {}
const flagCookie = { on: null, off: null };
if (process.env.FLAGS_SECRET) {
  const { encryptOverrides } = await import("flags");
  flagCookie.on = await encryptOverrides({ waitlist: true });
  flagCookie.off = await encryptOverrides({ waitlist: false });
}

const metricsPath = path.join(OUT, "metrics.json");
const metrics = fs.existsSync(metricsPath) && ONLY.length ? JSON.parse(fs.readFileSync(metricsPath, "utf8")) : {};
metrics.flagOverride = Boolean(flagCookie.on);
const failures = [];
let shots = 0;

const browser = await chromium.launch();

async function open({ scheme, width, flag = "on", motion = false, js = true }) {
  const vp = VIEWPORTS[width];
  const ctx = await browser.newContext({
    viewport: { width, height: vp.h },
    deviceScaleFactor: vp.dpr,
    isMobile: Boolean(vp.mobile),
    hasTouch: Boolean(vp.mobile),
    colorScheme: scheme,
    reducedMotion: motion ? "no-preference" : "reduce",
    javaScriptEnabled: js,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  if (flagCookie[flag]) await ctx.addCookies([{ name: "vercel-flag-overrides", value: flagCookie[flag], url: BASE }]);
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
      localStorage.removeItem("kloq-theme");
    } catch {}
  }, scheme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 400));
  });
  // long enough to keep React's hydration diff, which is what says where a mismatch is
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 4000)}`));
  const tag = `${scheme}-${width}`;
  const animations = motion ? "allow" : "disabled";
  const file = (n, name) => path.join(OUT, `${String(n).padStart(2, "0")}-${name}--${tag}.png`);
  const snap = async (n, name, target, opts = {}) => {
    try {
      if (target && typeof target.screenshot === "function" && target !== page) {
        await target.screenshot({ path: file(n, name), animations, ...opts });
      } else {
        await page.screenshot({ path: file(n, name), animations, ...opts });
      }
      shots += 1;
    } catch (e) {
      failures.push(`${n}-${name}--${tag}: ${String(e.message).split("\n")[0]}`);
    }
  };
  const attempt = async (label, fn) => {
    try {
      await fn();
    } catch (e) {
      failures.push(`${label}--${tag}: ${String(e.message).split("\n")[0]}`);
    }
  };
  return { ctx, page, errors, tag, snap, attempt, width, scheme, vp };
}

/** many agents share one dev server: a cold compile can outlast one navigation timeout */
async function go(page, url, opts = {}) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      return await page.goto(url, { waitUntil: "load", timeout: 60_000, ...opts });
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

const settle = async (page, ms = 250) => {
  await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => {});
  await page.waitForTimeout(ms);
};

async function walk(page) {
  await page.evaluate(async () => {
    const step = Math.round(window.innerHeight * 0.7);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 70));
    }
    window.scrollTo(0, 0);
  });
}

async function freezeQuickAdd(page, text = QUICK_ADD_TEXT) {
  const input = page.getByLabel("Quick add an event");
  await input.waitFor({ timeout: 20_000 });
  await input.fill(text);
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
}

/** header is sticky; element shots of tall sections want it out of the way (sticky is in-flow, so no layout change) */
const staticHeader = (page, yes) =>
  page.evaluate((y) => {
    let s = document.getElementById("audit-static");
    if (y && !s) {
      s = document.createElement("style");
      s.id = "audit-static";
      s.textContent = "header.sticky{position:static!important}";
      document.head.append(s);
    } else if (!y && s) s.remove();
  }, yes);

async function gotoLanding(o, { freeze = true } = {}) {
  const { page } = o;
  await go(page, `${BASE}/`);
  await page.waitForSelector("main > section:first-of-type [data-cal-event]", { timeout: 60_000 }).catch(() => {
    failures.push(`hero calendar never mounted--${o.tag}`);
  });
  await walk(page);
  if (freeze) await freezeQuickAdd(page).catch((e) => failures.push(`freezeQuickAdd--${o.tag}: ${e.message.split("\n")[0]}`));
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page, 500);
}

const section = (page, name) => page.locator("main > section").nth(SECTIONS.indexOf(name));

const overflowInfo = (page) =>
  page.evaluate(() => {
    const de = document.documentElement;
    const over = de.scrollWidth > de.clientWidth + 1;
    const offenders = [];
    if (over) {
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > de.clientWidth + 1) {
          offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(r.right)}`);
          if (offenders.length >= 8) break;
        }
      }
    }
    const scrollers = [];
    for (const el of document.querySelectorAll("main pre, main [class*='overflow-x-auto']")) {
      if (el.scrollWidth > el.clientWidth + 1)
        scrollers.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} ${el.scrollWidth}>${el.clientWidth}`);
    }
    return { over, scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, offenders, scrollers };
  });

/** things measured from the DOM so findings cite numbers, not impressions */
const domAudit = (page) =>
  page.evaluate(() => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    const rgba = (c) => {
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = "rgba(0,0,0,0)";
      cx.fillStyle = c;
      cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const over = (top, bottom) => {
      const a = top[3] + bottom[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat(a);
    };
    const lum = ([r, g, b]) => {
      const f = (v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bgOf = (el) => {
      const stack = [];
      for (let e = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c[3] > 0) stack.push(c);
        if (c[3] >= 0.999) break;
      }
      const dark = document.documentElement.classList.contains("dark");
      let base = dark ? [10, 10, 10, 1] : [255, 255, 255, 1];
      for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base);
      return base;
    };
    const inCalendar = (el) => {
      const root = el.closest("[data-kloq-root]");
      return root && root !== document.body && !root.matches("section.dark > div");
    };
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.01;
    };
    const srOnly = (el) => el.closest(".sr-only") !== null;
    const short = (el) =>
      `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(/\s+/).slice(0, 4).join(".") : ""}`;

    // contrast
    const low = new Map();
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const text = n.textContent.trim();
      if (!text) continue;
      const el = n.parentElement;
      if (!el || inCalendar(el) || srOnly(el) || !visible(el) || el.closest("[aria-hidden='true']")) continue;
      const cs = getComputedStyle(el);
      const fg0 = rgba(cs.color);
      const bg = bgOf(el);
      const fg = over(fg0, bg);
      const l1 = lum(fg);
      const l2 = lum(bg);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const px = parseFloat(cs.fontSize);
      const large = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) {
        const key = `${short(el)}|${Math.round(px)}`;
        if (!low.has(key)) low.set(key, { el: short(el), text: text.slice(0, 40), px, ratio: Math.round(ratio * 100) / 100 });
      }
    }

    // interactive hit targets
    const small = [];
    for (const el of document.querySelectorAll("a[href], button, [role=tab], input, select, textarea")) {
      if (inCalendar(el) || !visible(el) || srOnly(el)) continue;
      const r = el.getBoundingClientRect();
      const after = getComputedStyle(el, "::after");
      const expanded = after.position === "absolute" && parseFloat(after.minHeight) >= 40;
      if ((r.height < 24 || r.width < 24) && !expanded)
        small.push({ el: short(el), text: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) });
    }

    // type inventory
    const sizes = {};
    for (const el of document.querySelectorAll("main *, header *, footer *")) {
      if (inCalendar(el) || !visible(el)) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el);
      const k = `${parseFloat(cs.fontSize)}px`;
      sizes[k] = (sizes[k] ?? 0) + 1;
    }

    const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")]
      .filter((h) => !inCalendar(h))
      .map((h) => {
        const cs = getComputedStyle(h);
        return {
          tag: h.tagName,
          text: h.textContent.trim().slice(0, 50),
          px: parseFloat(cs.fontSize),
          weight: cs.fontWeight,
          tracking: cs.letterSpacing,
          family: cs.fontFamily.split(",")[0],
          inButton: Boolean(h.closest("button")),
        };
      });

    const left = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { contentLeft: Math.round(r.left + parseFloat(cs.paddingLeft)), contentRight: Math.round(r.right - parseFloat(cs.paddingRight)), maxWidth: cs.maxWidth };
    };
    const containers = {
      header: left("body > div > header > div"),
      heroRow: left("main > section:first-of-type .max-w-7xl.px-6"),
      section: left("main > section:nth-of-type(2) > div"),
      footer: left("body > div > footer > div"),
    };

    const surface = (sel, label) =>
      [...document.querySelectorAll(sel)].slice(0, 1).map((el) => {
        const cs = getComputedStyle(el);
        return { label, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow.slice(0, 120), border: cs.borderTopWidth, bg: cs.backgroundColor };
      })[0];
    const surfaces = [
      surface("[data-spring-card]", "spring card"),
      surface("main > section:nth-of-type(3) .rounded-2xl", "quick-add surface"),
      surface("main > section:nth-of-type(4) [data-slot=frame]", "keyboard"),
      surface("main > section:nth-of-type(6) [data-slot=frame-panel]", "specimen calendar"),
      surface("#install [data-slot=card]", "tier cards"),
      surface("#install [data-slot=code-panes]", "install code"),
      surface("#channels [data-slot=frame-panel]", "sample calendar"),
      surface("#install [role=tablist]", "install tablist"),
      surface("main > section:nth-of-type(8) .rounded-xl", "outro fragment"),
    ].filter(Boolean);

    const controls = [...document.querySelectorAll("button, [role=tab]")]
      .filter((el) => !inCalendar(el) && visible(el))
      .map((el) => ({ el: short(el), slot: el.getAttribute("data-slot"), h: Math.round(el.getBoundingClientRect().height), text: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 24) }));
    const handRolled = controls.filter((c) => !c.slot);

    return {
      lowContrast: [...low.values()].slice(0, 40),
      smallTargets: small.slice(0, 60),
      fontSizes: sizes,
      headings,
      containers,
      surfaces,
      handRolledControls: { count: handRolled.length, total: controls.length, heights: [...new Set(handRolled.map((c) => c.h))].sort((a, b) => a - b) },
      linkButtonHeights: [...document.querySelectorAll("a[data-slot=button]")].filter(visible).map((a) => `${a.textContent.trim().slice(0, 28)}:${Math.round(a.getBoundingClientRect().height)}`),
      nodes: document.querySelectorAll("*").length,
      htmlBytes: document.documentElement.outerHTML.length,
      fontPreloads: [...document.querySelectorAll("link[rel=preload][as=font]")].length,
      skipLink: Boolean(document.querySelector("a[href^='#'][class*='sr-only'], a[href='#main'], a[href='#content']")),
      mainId: document.querySelector("main")?.id ?? null,
    };
  });

/* ───────────────────────── sweep: every section, both schemes, four widths ───────────────────────── */

async function sweep(motion) {
  const sfx = motion ? "-motion" : "";
  for (const scheme of SCHEMES) {
    for (const width of WIDTHS) {
      const o = await open({ scheme, width, motion });
      const { page, snap } = o;
      await gotoLanding(o);
      await snap(1, `landing-full${sfx}`, page, { fullPage: true });
      await snap(2, `header-top${sfx}`, page, { clip: { x: 0, y: 0, width, height: 140 } });
      await page.evaluate(() => window.scrollTo(0, 640));
      await page.waitForTimeout(150);
      await snap(3, `header-scrolled${sfx}`, page, { clip: { x: 0, y: 0, width, height: 140 } });
      // the hero calendar as a visitor meets it: one viewport, calendar row at the top
      await page.evaluate(() => {
        const cal = document.querySelector("main > section:first-of-type .bg-card");
        if (cal) window.scrollTo(0, cal.getBoundingClientRect().top + window.scrollY - 72);
      });
      await page.waitForTimeout(250);
      await snap(19, `hero-calendar-viewport${sfx}`, page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await snap(20, `hero-above-fold${sfx}`, page);

      await staticHeader(page, true);
      for (let i = 0; i < SECTIONS.length; i++) await snap(4 + i, `${SECTIONS[i]}${sfx}`, section(page, SECTIONS[i]));
      await snap(12, `footer${sfx}`, page.locator("body > div > footer"));
      await staticHeader(page, false);

      const m = (metrics[`landing${sfx} ${o.tag}`] = { overflow: await overflowInfo(page), consoleErrors: [...new Set(o.errors)] });
      if (!motion && (width === 1440 || width === 375)) m.dom = await domAudit(page);
      await o.ctx.close();
      console.log(`sweep${sfx} ${o.tag} overflow=${m.overflow.over} errors=${m.consoleErrors.length}`);
    }
  }
}

if (on("sweep")) await sweep(false);
if (on("sweepmotion")) await sweep(true);

/* ───────────────────────── flag off: selling mode ───────────────────────── */

if (on("flagoff") && flagCookie.off) {
  for (const scheme of SCHEMES) {
    for (const width of WIDTHS) {
      const o = await open({ scheme, width, flag: "off" });
      const { page, snap } = o;
      await gotoLanding(o);
      await snap(13, "landing-full-flagoff", page, { fullPage: true });
      await snap(14, "header-flagoff", page, { clip: { x: 0, y: 0, width, height: 140 } });
      await snap(21, "hero-above-fold-flagoff", page);
      await staticHeader(page, true);
      await snap(15, "hero-flagoff", section(page, "hero"));
      await snap(16, "install-flagoff", section(page, "install"));
      await snap(17, "outro-flagoff", section(page, "outro"));
      await snap(18, "footer-flagoff", page.locator("body > div > footer"));
      await staticHeader(page, false);
      const m = (metrics[`landing-flagoff ${o.tag}`] = { overflow: await overflowInfo(page), consoleErrors: [...new Set(o.errors)] });
      if (width === 1440 || width === 375) m.dom = await domAudit(page);
      await o.ctx.close();
      console.log(`flagoff ${o.tag} overflow=${m.overflow.over} errors=${m.consoleErrors.length}`);
    }
  }
}

/* ───────────────────────── interactive labs ───────────────────────── */

if (on("states")) {
  for (const scheme of SCHEMES) {
    for (const width of [375, 1440]) {
      const o = await open({ scheme, width });
      const { page, snap, attempt } = o;
      await gotoLanding(o);
      await staticHeader(page, true);

      // quick add
      const qa = section(page, "quickadd");
      const input = page.getByLabel("Quick add an event");
      await attempt("quickadd-empty", async () => {
        await input.fill("");
        await page.evaluate(() => document.activeElement.blur());
        await snap(22, "quickadd-empty", qa);
      });
      await attempt("quickadd-focused", async () => {
        await input.fill("review 1-2pm");
        await snap(23, "quickadd-typed-focused", qa);
      });
      await attempt("quickadd-created", async () => {
        await input.fill(QUICK_ADD_TEXT);
        await input.press("Enter");
        await page.waitForTimeout(200);
        await page.evaluate(() => document.activeElement.blur());
        await snap(24, "quickadd-created", qa);
      });
      await attempt("quickadd-move", async () => {
        await qa.getByRole("button", { name: "+2h", exact: true }).click();
        await page.waitForTimeout(150);
        await snap(25, "quickadd-move-chip", qa);
        const move = qa.getByRole("textbox", { name: /^Move / });
        await move.press("Enter");
        await page.waitForTimeout(200);
        await page.evaluate(() => document.activeElement.blur());
        await snap(26, "quickadd-moved", qa);
      });
      await input.fill(QUICK_ADD_TEXT).catch(() => {});
      await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());

      // spring lab
      const physics = section(page, "physics");
      const cards = physics.locator("[data-spring-card]");
      await attempt("spring", async () => {
        await cards.first().scrollIntoViewIfNeeded();
        if (!o.vp.mobile) {
          await cards.nth(1).hover();
          await page.waitForTimeout(150);
          await snap(27, "spring-hover", physics.locator(".grid").first());
        }
        await page.keyboard.press("Tab");
        await cards.nth(1).getByRole("button").focus();
        await snap(28, "spring-focus", physics.locator(".grid").first());
        await page.evaluate(() => document.activeElement.blur());
      });

      // install
      const install = section(page, "install");
      const channels = page.locator("#channels");
      await attempt("install", async () => {
        const tabs = install.getByRole("tablist", { name: "Install channel" }).getByRole("tab");
        await channels.scrollIntoViewIfNeeded();
        await snap(29, "install-tab-npm", channels);
        await tabs.nth(1).click();
        await page.mouse.move(2, 2);
        await page.waitForTimeout(150);
        await snap(30, "install-tab-source", channels);
        await page.keyboard.press("Tab");
        await tabs.nth(0).focus();
        await snap(33, "install-tab-focus", channels.locator("> div").first());
        await tabs.nth(0).click();
        await page.evaluate(() => document.activeElement.blur());
      });

      // keyboard
      const keys = section(page, "keyboard");
      await attempt("keyboard", async () => {
        const layers = keys.locator("[data-slot=segmented-control] [role=radio]");
        const n = await layers.count();
        const names = ["base", "shift", "alt", "meta", "shift-meta", "alt-shift", "alt-shift-meta"];
        for (const i of [3, 4, 6]) {
          if (i >= n) continue;
          await layers.nth(i).click();
          await page.mouse.move(2, 2);
          await page.waitForTimeout(150);
          await snap(35, `keyboard-layer-${names[i]}`, keys);
        }
        await layers.nth(0).click();
        await keys.getByRole("button", { name: "⌥ layer" }).first().click();
        await page.mouse.move(2, 2);
        await page.waitForTimeout(150);
        await snap(36, "keyboard-mod-key-clicked", keys);
        await page.keyboard.press("Tab");
        await layers.nth(1).focus();
        await snap(37, "keyboard-layer-focus", keys.locator(".flex.flex-col.gap-5"));
        await keys.getByRole("button", { name: "⇧ layer" }).first().focus();
        await snap(38, "keyboard-mod-key-focus", keys.locator(".flex.flex-col.gap-5"));
        await page.evaluate(() => document.activeElement.blur());
        await layers.nth(0).click();
      });

      // themes: views and the scheme flip link
      const themes = section(page, "themes");
      await attempt("themes-views", async () => {
        const views = themes.locator("[aria-label=View] [role=radio]");
        for (const [i, v] of [[0, "day"], [3, "month"], [4, "agenda"], [5, "year"]]) {
          await views.nth(i).click();
          await page.mouse.move(2, 2);
          await page.waitForTimeout(500);
          await snap(39, `themes-view-${v}`, themes);
        }
        await views.nth(2).click();
        await page.waitForTimeout(400);
        await themes.getByRole("button", { name: /see it in/ }).click();
        await page.mouse.move(2, 2);
        await page.waitForTimeout(400);
        await snap(40, "themes-scheme-flipped", themes);
        await page.keyboard.press("Tab");
        await views.nth(1).focus();
        await snap(41, "themes-tab-focus", themes.locator("> div > div").nth(1));
        await themes.locator("button[aria-pressed]").nth(1).focus();
        await snap(42, "themes-chip-focus", themes.locator("> div > div").nth(1));
        await page.evaluate(() => document.activeElement.blur());
      });

      // hero: design mode on
      await attempt("design-mode", async () => {
        const hero = section(page, "hero");
        await page.evaluate(() => window.scrollTo(0, 0));
        const btn = hero.getByRole("button", { name: /design mode|⌥/ }).first();
        await btn.scrollIntoViewIfNeeded();
        await btn.click();
        await page.mouse.move(2, 2);
        await page.waitForTimeout(700);
        await snap(43, "hero-design-mode-on", hero.locator(".bg-card").first());
        await btn.click();
        await page.waitForTimeout(300);
      });

      await staticHeader(page, false);
      metrics[`states ${o.tag}`] = { consoleErrors: [...new Set(o.errors)] };
      await o.ctx.close();

      if (flagCookie.off) {
        const sell = await open({ scheme, width, flag: "off" });
        await gotoLanding(sell);
        await staticHeader(sell.page, true);
        await sell.attempt("install-copy", async () => {
          const pane = sell.page.locator("#channels > div").first();
          const copy = sell.page.locator("#install").getByRole("button", { name: "Copy install command" });
          await pane.scrollIntoViewIfNeeded();
          if (!sell.vp.mobile) {
            await copy.hover();
            await sell.snap(31, "install-copy-hover", pane);
          }
          await copy.click();
          await sell.page.waitForTimeout(120);
          await sell.snap(32, "install-copied", pane);
          await sell.page.waitForTimeout(1800);
          await sell.page.keyboard.press("Tab");
          await copy.focus();
          await sell.snap(34, "install-copy-focus", pane);
        });
        await sell.ctx.close();
      }
      console.log(`states ${o.tag} errors=${o.errors.length}`);
    }
  }
}

/* ───────────────────────── hero design mode, as the viewport sees it ───────────────────────── */

if (on("designmode")) {
  for (const scheme of SCHEMES) {
    for (const width of [375, 768, 1440]) {
      const o = await open({ scheme, width });
      const { page, snap, attempt } = o;
      await gotoLanding(o);
      await attempt("design-mode-viewport", async () => {
        const hero = section(page, "hero");
        const btn = hero.locator(".bg-card").first().locator("button[aria-pressed]").first();
        await page.evaluate(() => {
          const cal = document.querySelector("main > section:first-of-type .bg-card");
          if (cal) window.scrollTo(0, cal.getBoundingClientRect().top + window.scrollY - 72);
        });
        await btn.click();
        await page.mouse.move(2, 2);
        await page.waitForTimeout(800);
        await snap(66, "hero-design-mode-viewport", page);
        const state = await page.evaluate(() => {
          const b = document.querySelector("main > section:first-of-type .bg-card button[aria-pressed]");
          const r = b.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { pressed: b.getAttribute("aria-pressed"), toggleCovered: top !== b && !b.contains(top), coveredBy: top && top !== b && !b.contains(top) ? `${top.tagName.toLowerCase()}.${String(top.className).slice(0, 60)}` : null };
        });
        metrics[`design-mode ${o.tag}`] = { ...state, overflow: await overflowInfo(page), consoleErrors: [...new Set(o.errors)] };
      });
      await o.ctx.close();
      console.log(`designmode ${o.tag}`);
    }
  }
}

/* ───────────────────────── theme picker: every theme ───────────────────────── */

if (on("themes")) {
  for (const [scheme, width, pick] of [["light", 1440, null], ["dark", 375, [1, 7, 14, 18]], ["dark", 1440, [0, 2, 12]]]) {
    const o = await open({ scheme, width });
    const { page, snap, attempt } = o;
    await gotoLanding(o);
    await staticHeader(page, true);
    const themes = section(page, "themes");
    await attempt("themes-each", async () => {
      const chips = themes.locator("button[aria-pressed]");
      const n = await chips.count();
      for (let i = 0; i < n; i++) {
        if (pick && !pick.includes(i)) continue;
        const chip = chips.nth(i);
        const name = (await chip.textContent()).trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        await chip.click();
        await page.mouse.move(2, 2);
        await page.waitForTimeout(450);
        await snap(44, `themes-theme-${String(i).padStart(2, "0")}-${name}`, themes.locator("> div > div").nth(1));
      }
    });
    metrics[`themes ${o.tag}`] = { consoleErrors: [...new Set(o.errors)], overflow: await overflowInfo(page) };
    await o.ctx.close();
    console.log(`themes ${o.tag}`);
  }
}

/* ───────────────────────── hover / focus on CTAs, nav and links ───────────────────────── */

if (on("focus")) {
  for (const scheme of SCHEMES) {
    const o = await open({ scheme, width: 1440 });
    const { page, snap, attempt } = o;
    await gotoLanding(o);
    const hero = section(page, "hero");
    const ctaRow = hero.locator(".grid.divide-y").first();
    const primary = ctaRow.locator("a[data-slot=button]").first();
    const outline = hero.getByRole("link", { name: "Try the live demo" });
    const inline = hero.locator("p a").first();
    await attempt("cta", async () => {
      await snap(45, "cta-rest", ctaRow);
      await primary.hover();
      await snap(46, "cta-primary-hover", ctaRow);
      await outline.hover();
      await snap(47, "cta-outline-hover", ctaRow);
      await inline.hover();
      await snap(48, "cta-inline-link-hover", ctaRow);
      await page.mouse.move(2, 400);
      await page.keyboard.press("Tab");
      await primary.focus();
      await snap(49, "cta-primary-focus", ctaRow);
      await outline.focus();
      await snap(50, "cta-outline-focus", ctaRow);
      await inline.focus();
      await snap(51, "cta-inline-link-focus", ctaRow);
      await page.evaluate(() => document.activeElement.blur());
    });
    await attempt("nav", async () => {
      const clip = { clip: { x: 0, y: 0, width: 1440, height: 90 } };
      const nav = page.locator("body > div > header nav");
      await nav.getByRole("link", { name: "Docs" }).hover();
      await snap(52, "nav-ghost-hover", page, clip);
      await nav.locator("a[data-slot=button]").last().hover();
      await snap(53, "nav-primary-hover", page, clip);
      await nav.getByRole("button").hover();
      await snap(54, "nav-scheme-toggle-hover", page, clip);
      await page.mouse.move(2, 400);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.keyboard.press("Tab");
      await page.locator("body > div > header a").first().focus();
      await snap(55, "nav-wordmark-focus", page, clip);
      await nav.getByRole("link", { name: "Docs" }).focus();
      await snap(56, "nav-ghost-focus", page, clip);
      await nav.getByRole("button").focus();
      await snap(57, "nav-scheme-toggle-focus", page, clip);
      await page.evaluate(() => document.activeElement.blur());
    });
    await attempt("footer", async () => {
      const footer = page.locator("body > div > footer");
      await footer.scrollIntoViewIfNeeded();
      await footer.getByRole("link", { name: "Docs" }).hover();
      await snap(58, "footer-link-hover", footer);
      await page.keyboard.press("Tab");
      await footer.getByRole("link", { name: "Demo" }).focus();
      await snap(59, "footer-link-focus", footer);
      await footer.getByRole("link", { name: "Source license" }).focus();
      await snap(60, "footer-legal-focus", footer);
    });
    await attempt("outro+scale", async () => {
      const outro = section(page, "outro");
      await outro.scrollIntoViewIfNeeded();
      await outro.getByRole("link", { name: "Try the live demo" }).hover();
      await snap(61, "outro-cta-hover", outro.locator(".mt-8"));
      const scale = section(page, "scale");
      await scale.scrollIntoViewIfNeeded();
      await scale.getByRole("link").hover();
      await snap(62, "scale-cta-hover", scale.locator(".grid").last());
    });
    if (flagCookie.off) {
      const sell = await open({ scheme, width: 1440, flag: "off" });
      await gotoLanding(sell);
      await sell.attempt("tier", async () => {
        const tier = sell.page.locator("#install [data-slot=card]");
        await tier.scrollIntoViewIfNeeded();
        await tier.getByRole("link").last().hover();
        await sell.snap(63, "tier-source-cta-hover", tier);
        await sell.page.keyboard.press("Tab");
        await tier.getByRole("link").last().focus();
        await sell.snap(64, "tier-source-cta-focus", tier);
        await tier.getByRole("link").first().focus();
        await sell.snap(65, "tier-free-cta-focus", tier);
      });
      await sell.ctx.close();
    }
    await o.ctx.close();
    console.log(`focus ${o.tag}`);
  }
}

/* ───────────────────────── chrome on the other marketing pages ───────────────────────── */

if (on("chrome")) {
  const pages = [["waitlist", "/waitlist"], ["tools", "/tools"], ["compare", "/compare"]];
  for (const scheme of SCHEMES) {
    for (const width of WIDTHS) {
      const o = await open({ scheme, width });
      const { page, snap } = o;
      for (const [name, url] of pages) {
        const res = await go(page, `${BASE}${url}`).catch(() => null);
        await settle(page, 400);
        const has = await page.evaluate(() => ({
          header: Boolean(document.querySelector("body > div > header.sticky, header.sticky")),
          footer: Boolean(document.querySelector("footer")),
          visibleNav: [...document.querySelectorAll("header.sticky nav > *")]
            .filter((el) => getComputedStyle(el).display !== "none")
            .map((el) => (el.getAttribute("aria-label") ?? el.textContent.trim()) + (el.getAttribute("aria-current") ? " [current]" : "")),
          footerNav: [...document.querySelectorAll("footer nav a")].map((el) => el.textContent.trim() + (el.getAttribute("aria-current") ? " [current]" : "")),
        }));
        await snap(70, `chrome-header-${name}`, page, { clip: { x: 0, y: 0, width, height: 140 } });
        const footer = page.locator("footer").last();
        if (await footer.count()) {
          await footer.scrollIntoViewIfNeeded().catch(() => {});
          await snap(71, `chrome-footer-${name}`, footer);
        }
        if (name === "waitlist") {
          await page.evaluate(() => window.scrollTo(0, 0));
          const menu = page.getByRole("button", { name: "Menu" });
          if (await menu.isVisible().catch(() => false)) {
            await menu.click();
            await page.waitForTimeout(350);
            await snap(72, "chrome-menu-open", page, { clip: { x: 0, y: 0, width, height: 340 } });
            await page.keyboard.press("Escape");
            await page.waitForTimeout(200);
          }
          if (!o.vp.mobile) {
            await page.keyboard.press("Tab");
            await snap(73, "chrome-skip-link-focus", page, { clip: { x: 0, y: 0, width, height: 140 } });
            await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
          }
        }
        metrics[`chrome ${name} ${o.tag}`] = {
          status: res?.status() ?? null,
          ...has,
          overflow: await overflowInfo(page),
          containers: await page.evaluate(() => {
            const left = (el) => {
              if (!el) return null;
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return { contentLeft: Math.round(r.left + parseFloat(cs.paddingLeft)), maxWidth: cs.maxWidth };
            };
            return {
              header: left(document.querySelector("header.sticky > div")),
              main: left(document.querySelector("main [class*='max-w-']")),
              mainClass: document.querySelector("main [class*='max-w-']")?.className.slice(0, 80) ?? null,
              footer: left(document.querySelector("footer > div")),
            };
          }),
        };
      }
      await o.ctx.close();
      console.log(`chrome ${o.tag}`);
    }
  }
}

/* ───────────────────────── 404 ───────────────────────── */

if (on("notfound")) {
  for (const scheme of SCHEMES) {
    for (const width of WIDTHS) {
      const o = await open({ scheme, width });
      const { page, snap } = o;
      const res = await go(page, `${BASE}/this-page-is-not-on-the-calendar`);
      await settle(page, 400);
      await snap(75, "404", page, { fullPage: true });
      if (width === 1440 || width === 375) {
        await page.keyboard.press("Tab");
        await page.getByRole("link", { name: "Back to today" }).focus();
        await snap(76, "404-cta-focus", page);
      }
      metrics[`404 ${o.tag}`] = {
        status: res?.status() ?? null,
        overflow: await overflowInfo(page),
        consoleErrors: [...new Set(o.errors)].filter((e) => !/404/.test(e)),
        hasSiteHeader: await page.evaluate(() => Boolean(document.querySelector("header.sticky"))),
        hasFooter: await page.evaluate(() => Boolean(document.querySelector("footer"))),
        hasSchemeToggle: await page.evaluate(() => Boolean(document.querySelector("button[aria-label^='Switch to']"))),
        title: await page.title(),
      };
      if (width === 1440) {
        const before = o.errors.length;
        await go(page, `${BASE}/compare/not-a-library`).catch(() => null);
        await settle(page, 1200);
        await snap(77, "404-from-notfound-call", page, { fullPage: true });
        metrics[`404 ${o.tag}`].notFoundCallErrors = [...new Set(o.errors.slice(before))].filter((e) => !/status of 404/.test(e));
      }
      await o.ctx.close();
      console.log(`404 ${o.tag}`);
    }
  }
}

/* ───────────────────────── no JavaScript: what the server HTML alone paints ───────────────────────── */

if (on("nojs")) {
  for (const [width, motion] of [[1440, true], [375, true], [1440, false]]) {
    const o = await open({ scheme: "light", width, js: false, motion });
    const { page, snap } = o;
    await go(page, `${BASE}/`);
    await page.waitForTimeout(1500);
    await snap(80, motion ? "nojs-motion-on-full" : "nojs-reduced-motion-full", page, { fullPage: true });
    if (motion) await snap(81, "nojs-hero-frame-placeholder", section(page, "hero"));
    await o.ctx.close();
    console.log(`nojs ${o.tag} motion=${motion}`);
  }
}

/* ───────────────────────── motion on: CLS, long tasks, reveal ───────────────────────── */

if (on("motion")) {
  for (const width of [375, 1440]) {
    const o = await open({ scheme: "light", width, motion: true });
    const { page, snap } = o;
    await page.addInitScript(() => {
      window.__cls = [];
      window.__long = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.hadRecentInput) continue;
          window.__cls.push({
            value: Math.round(e.value * 10000) / 10000,
            t: Math.round(e.startTime),
            sources: (e.sources ?? []).slice(0, 3).map((s) => {
              const n = s.node;
              return n && n.nodeType === 1 ? `${n.tagName.toLowerCase()}.${String(n.className).slice(0, 60)}` : String(n?.nodeName);
            }),
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__long.push({ t: Math.round(e.startTime), d: Math.round(e.duration) });
      }).observe({ type: "longtask", buffered: true });
      window.__lcp = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          window.__lcp.push({ t: Math.round(e.startTime), el: e.element ? `${e.element.tagName.toLowerCase()}.${String(e.element.className).slice(0, 40)}` : null });
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    const requests = [];
    page.on("requestfinished", async (r) => {
      if (r.resourceType() !== "script" && r.resourceType() !== "font") return;
      const sizes = await r.sizes().catch(() => null);
      requests.push({ type: r.resourceType(), url: r.url().split("/").pop().slice(0, 70), bytes: sizes?.responseBodySize ?? 0 });
    });
    await go(page, `${BASE}/`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(120);
    await snap(82, "motion-first-120ms", page);
    await page.waitForLoadState("load");
    await page.waitForSelector("main > section:first-of-type [data-cal-event]", { timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await snap(83, "motion-settled-above-fold", page);
    const dimmed = () => [...document.querySelectorAll(".landing-reveal")].filter((el) => Number(getComputedStyle(el).opacity) < 1).length;
    const beforeScroll = await page.evaluate(`({ cls: window.__cls, hiddenReveals: (${dimmed})(), reveals: document.querySelectorAll(".landing-reveal").length })`);
    const lcp = await page.evaluate(() => ({
      fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1),
      lcp: window.__lcp.at(-1) ?? null,
    }));
    // a fast jump, the way an anchor link or End key arrives
    await page.evaluate(() => document.getElementById("install").scrollIntoView());
    await page.waitForTimeout(60);
    await snap(84, "motion-anchor-jump-60ms", page);
    await page.waitForTimeout(1200);
    await snap(85, "motion-anchor-jump-settled", page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 240) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 90));
      }
    });
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => ({
      cls: window.__cls,
      long: window.__long,
      hiddenReveals: [...document.querySelectorAll(".landing-reveal")].filter((el) => Number(getComputedStyle(el).opacity) < 1).length,
      typewriterRunning: document.querySelector("input[aria-label='Quick add an event']")?.value ?? null,
    }));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await snap(86, "motion-on-full-after-scroll", page, { fullPage: true });
    const sum = (a) => Math.round(a.reduce((s, e) => s + e.value, 0) * 10000) / 10000;
    const scripts = requests.filter((r) => r.type === "script");
    metrics[`motion ${o.tag}`] = {
      fcpMs: lcp.fcp,
      lcpMs: lcp.lcp?.t ?? null,
      lcpElement: lcp.lcp?.el ?? null,
      clsBeforeScroll: sum(beforeScroll.cls),
      clsTotal: sum(after.cls),
      shifts: after.cls.filter((e) => e.value >= 0.001).slice(0, 12),
      revealsHiddenBeforeScroll: `${beforeScroll.hiddenReveals}/${beforeScroll.reveals}`,
      revealsHiddenAfterScroll: after.hiddenReveals,
      longTasks: { count: after.long.length, totalMs: after.long.reduce((s, e) => s + e.d, 0), worstMs: Math.max(0, ...after.long.map((e) => e.d)) },
      typewriterValueAfterScroll: after.typewriterRunning,
      devScripts: { count: scripts.length, bytes: scripts.reduce((s, r) => s + r.bytes, 0), kloq: scripts.filter((r) => /kloq/.test(r.url)).map((r) => `${r.url} ${r.bytes}`) },
      fonts: requests.filter((r) => r.type === "font").map((r) => `${r.url} ${r.bytes}`),
      consoleErrors: [...new Set(o.errors)],
    };
    await o.ctx.close();
    console.log(`motion ${o.tag} cls=${metrics[`motion ${o.tag}`].clsTotal}`);
  }

  // landing-rise on the other marketing heroes: LCP should land with FCP
  {
    const o = await open({ scheme: "light", width: 1440, motion: true });
    await o.page.addInitScript(() => {
      window.__lcp = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__lcp.push({ t: Math.round(e.startTime), el: e.element ? e.element.tagName.toLowerCase() : null });
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    const rise = {};
    for (const url of ["/", "/compare", "/tools", "/waitlist"]) {
      await go(o.page, `${BASE}${url}`);
      await o.page.waitForTimeout(1500);
      rise[url] = await o.page.evaluate(() => ({
        fcpMs: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1),
        lcpMs: window.__lcp.at(-1)?.t ?? null,
        lcpElement: window.__lcp.at(-1)?.el ?? null,
      }));
    }
    metrics["landing-rise lcp (dev server)"] = rise;
    await o.ctx.close();
  }

  // initial HTML: which scripts the document itself asks for
  const html = await (await fetch(`${BASE}/`, { headers: flagCookie.on ? { cookie: `vercel-flag-overrides=${flagCookie.on}` } : {} })).text();
  const srcs = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => decodeURIComponent(m[1].split("/").pop()));
  metrics["initial-html"] = {
    bytes: html.length,
    scriptTags: srcs.length,
    kloqScriptTags: srcs.filter((s) => /packages_kloq|hero-calendar/.test(s)),
    baseUiScriptTags: srcs.filter((s) => /base-ui/.test(s)),
  };
}

/* ───────────────────────── reveal: with motion allowed, nothing fully in view may be dimmed or shifted ───────────────────────── */

if (on("reveal")) {
  const discover = async (index, prefix) => {
    const o = await open({ scheme: "light", width: 1440 });
    await go(o.page, `${BASE}${index}`).catch(() => null);
    const hrefs = await o.page.locator(`main a[href^='${prefix}/']`).evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href").split("#")[0]))]);
    await o.ctx.close();
    return hrefs.sort();
  };
  const pages = [
    ["/", "on"], ["/waitlist", "on"], ["/tools", "on"], ...(await discover("/tools", "/tools")).map((u) => [u, "on"]),
    ["/compare", "on"], ...(await discover("/compare", "/compare")).map((u) => [u, "on"]),
    ...(flagCookie.off ? [["/pricing", "off"]] : []),
  ];
  const summary = { pages: pages.map(([u]) => u), checked: 0, violations: 0 };
  for (const width of [375, 768, 1440]) {
    for (const flag of ["on", "off"]) {
      const urls = pages.filter(([, f]) => f === flag).map(([u]) => u);
      if (!urls.length) continue;
      const o = await open({ scheme: "light", width, motion: true, flag });
      for (const url of urls) {
        const res = await go(o.page, `${BASE}${url}`).catch(() => null);
        await o.page.waitForTimeout(1300);
        const result = await o.page.evaluate(async () => {
          const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const scrollerOf = (el) => {
            for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
              const cs = getComputedStyle(p);
              if (/(auto|scroll|hidden)/.test(cs.overflowY + cs.overflowX)) return `${p.tagName.toLowerCase()}.${String(p.className).slice(0, 50)}`;
            }
            return "root";
          };
          const els = [...document.querySelectorAll(".landing-reveal")];
          const bad = new Map();
          const settled = new Set();
          for (let y = 0; y <= document.documentElement.scrollHeight; y += 200) {
            window.scrollTo(0, y);
            await frame();
            els.forEach((el, i) => {
              const r = el.getBoundingClientRect();
              if (r.height === 0) return;
              const fully = r.top >= 0 && r.bottom <= innerHeight;
              const deep = r.bottom > 0 && r.top <= innerHeight - 190;
              if (!fully && !deep) return;
              settled.add(i);
              const cs = getComputedStyle(el);
              const shifted = cs.translate !== "none" && !/^0px( 0px)?$/.test(cs.translate);
              if ((Number(cs.opacity) < 0.999 || shifted) && !bad.has(i))
                bad.set(i, { index: i, opacity: cs.opacity, translate: cs.translate, scrollY: Math.round(window.scrollY), top: Math.round(r.top), height: Math.round(r.height), scroller: scrollerOf(el), cls: String(el.className).slice(0, 60) });
            });
          }
          window.scrollTo(0, 0);
          return { reveals: els.length, settledChecked: settled.size, violations: [...bad.values()] };
        });
        metrics[`reveal ${url} light-${width}`] = { status: res?.status() ?? null, ...result };
        summary.checked += result.settledChecked;
        summary.violations += result.violations.length;
        if (result.violations.length) {
          failures.push(`reveal ${url} light-${width}: ${result.violations.length} block(s) dimmed or shifted while in view`);
          const el = o.page.locator(".landing-reveal").nth(result.violations[0].index);
          await el.scrollIntoViewIfNeeded().catch(() => {});
          await o.snap(87, `reveal-violation-${url.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home"}`, o.page);
        }
      }
      await o.ctx.close();
    }
    console.log(`reveal light-${width}`);
  }
  metrics["reveal summary"] = summary;
  console.log(`reveal: ${summary.checked} blocks checked on ${summary.pages.length} pages, ${summary.violations} violations`);
}

/* ───────────────────────── behaviour probes (no screenshots) ───────────────────────── */

if (on("probes")) {
  const o = await open({ scheme: "light", width: 1440 });
  const { page } = o;
  await go(page, `${BASE}/`);
  const input = page.locator("input[aria-label='Quick add an event']");
  await input.waitFor({ timeout: 60_000 });
  const values = [];
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(900);
    values.push(await input.inputValue());
  }
  // first Tab on a fresh load: is there a skip link, and where does focus land?
  const fresh = await o.ctx.newPage();
  await go(fresh, `${BASE}/`);
  await fresh.waitForTimeout(800);
  await fresh.keyboard.press("Tab");
  const firstTabStop = await fresh.evaluate(() => {
    const a = document.activeElement;
    return a ? `${a.tagName.toLowerCase()} href=${a.getAttribute("href")} text="${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 30)}"` : null;
  });
  await fresh.close();
  const tabs = page.getByRole("tablist", { name: "Install channel" }).getByRole("tab");
  await tabs.nth(0).focus();
  await page.keyboard.press("ArrowRight");
  const surfaces = await page.evaluate(() => {
    const layers = (s) => s.split(/,(?![^(]*\))/).map((x) => x.trim()).filter((x) => !/^rgba\(0, 0, 0, 0\) 0px 0px 0px 0px$/.test(x)).join(" | ") || "none";
    const q = (sel, label) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { label, radius: cs.borderTopLeftRadius, shadow: layers(cs.boxShadow) };
    };
    const tab = document.querySelector("#install [role=tab]");
    return {
      surfaces: [
        q("[data-spring-card]", "spring card"),
        q("main > section:nth-of-type(3) .rounded-2xl", "quick-add surface"),
        q("main > section:nth-of-type(4) [data-slot=frame]", "keyboard"),
        q("main > section:nth-of-type(6) [data-slot=frame-panel]", "specimen calendar"),
        q("#install [data-slot=card]", "tier cards"),
        q("#install [data-slot=code-panes]", "install code"),
        q("#channels [data-slot=frame-panel]", "sample calendar"),
        q("#install [role=tablist]", "install tablist"),
        q("main > section:nth-of-type(8) .rounded-xl", "outro fragment"),
      ].filter(Boolean),
      handRolledFocusOutline: tab ? `${getComputedStyle(tab).outlineColor} ${getComputedStyle(tab).outlineWidth}` : null,
    };
  });
  metrics.probes = {
    firstTabStop,
    headerNavLabel: await page.evaluate(() => document.querySelector("body > div > header nav")?.getAttribute("aria-label") ?? null),
    ariaCurrentLinks: await page.evaluate(() => document.querySelectorAll("header [aria-current], footer [aria-current]").length),
    typewriterUnderReducedMotion: { reducedMotion: await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), valuesOver3600ms: values, stillTyping: new Set(values).size > 1 },
    liveRegionOnPreview: await page.evaluate(() => document.getElementById("kloq-quick-add-preview")?.getAttribute("aria-live") ?? null),
    installTablist: {
      focusedAfterArrowRight: await page.evaluate(() => document.activeElement?.textContent?.trim() ?? null),
      tabindex: await tabs.evaluateAll((els) => els.map((e) => e.getAttribute("tabindex"))),
      ariaControls: await tabs.evaluateAll((els) => els.map((e) => e.getAttribute("aria-controls"))),
      tabpanels: await page.locator("#install [role=tabpanel]").count(),
    },
    ...surfaces,
  };
  await o.ctx.close();
  console.log("probes");
}

/* ───────────────────────── reference: the docs' code block, for comparison with the install panel ───────────────────────── */

if (on("ref")) {
  for (const scheme of SCHEMES) {
    const o = await open({ scheme, width: 1440 });
    const { page, snap } = o;
    await go(page, `${BASE}/docs/installation`);
    await settle(page, 600);
    const block = page.locator("figure.docs-code").first();
    if (await block.count()) {
      await block.scrollIntoViewIfNeeded();
      await snap(90, "ref-docs-code-block", block);
      await block.hover();
      await snap(91, "ref-docs-code-block-hover", block);
      metrics[`ref docs-code ${o.tag}`] = await block.evaluate((el) => {
        const cs = getComputedStyle(el);
        const pre = getComputedStyle(el.querySelector("pre"));
        const btn = el.querySelector("button");
        return { radius: cs.borderTopLeftRadius, shadow: cs.boxShadow.slice(0, 100), bg: cs.backgroundColor, fontSize: pre.fontSize, lineHeight: pre.lineHeight, copyButton: btn ? `${btn.className.slice(0, 120)}` : null, copyH: btn ? Math.round(btn.getBoundingClientRect().height) : null };
      });
    } else failures.push(`ref docs code block not found--${o.tag}`);
    await o.ctx.close();
    console.log(`ref ${o.tag}`);
  }
}

await browser.close();
metrics.failures = failures;
metrics.shotsThisRun = shots;
fs.writeFileSync(metricsPath, JSON.stringify(metrics, null, 2));
console.log(`\n${shots} screenshots → ${path.relative(ROOT, OUT)}`);
if (failures.length) console.log(`failures:\n  ${failures.join("\n  ")}`);
