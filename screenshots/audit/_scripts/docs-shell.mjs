// Audit capture for area `docs-shell`. Re-runnable: ROUND=2 node screenshots/audit/_scripts/docs-shell.mjs
// Optional: ONLY=pages|matrix|states|motion to run one phase, PAGES=api,theming to re-shoot named pages
// (phases 1, 2 and the motion pages), STEP=38 to re-run one numbered state, BASE to point at another origin.
// Phases 1–3 run with reduced motion and frozen transitions so shots compare between rounds; the
// motion phase re-shoots pages and states with motion allowed (`…-motion.png`).
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.BASE ?? "http://localhost:3217";
const ROUND = process.env.ROUND ?? "1";
const ONLY = process.env.ONLY;
const PAGE_FILTER = process.env.PAGES?.split(",");
const wanted = (name) => !PAGE_FILTER || PAGE_FILTER.includes(name);
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/docs-shell`);
fs.mkdirSync(OUT, { recursive: true });

// meta.json order, top-level pages only (examples belong to another area)
const PAGES = [
  ["home", "/docs"],
  ["installation", "/docs/installation"],
  ["quick-start", "/docs/quick-start"],
  ["playground", "/docs/playground"],
  ["registry", "/docs/registry"],
  ["events", "/docs/events"],
  ["controlled-state", "/docs/controlled-state"],
  ["persistence", "/docs/persistence"],
  ["optimistic-sync", "/docs/optimistic-sync"],
  ["views", "/docs/views"],
  ["timeline", "/docs/timeline"],
  ["resources", "/docs/resources"],
  ["constraints", "/docs/constraints"],
  ["theming", "/docs/theming"],
  ["slots", "/docs/slots"],
  ["chrome", "/docs/chrome"],
  ["settings", "/docs/settings"],
  ["command-palette", "/docs/command-palette"],
  ["keyboard", "/docs/keyboard"],
  ["quick-add", "/docs/quick-add"],
  ["quick-add-input", "/docs/quick-add-input"],
  ["design-mode", "/docs/design-mode"],
  ["time-zones", "/docs/time-zones"],
  ["recurrence", "/docs/recurrence"],
  ["ics", "/docs/ics"],
  ["api", "/docs/api"],
].map(([name, url], i) => ({ n: String(i + 1).padStart(2, "0"), name, url }));

// home + prose-heavy + table/props-heavy + demo-heavy
const MATRIX = ["home", "theming", "api", "playground"];
const HEIGHTS = { 320: 693, 375: 812, 768: 1024, 1024: 768, 1440: 900 };

const report = { round: Number(ROUND), base: BASE, pages: {}, states: {}, failures: [], shots: 0 };
const browser = await chromium.launch();

async function open(scheme, width, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: HEIGHTS[width] ?? 900 },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    reducedMotion: opts.motion ? "no-preference" : "reduce",
    hasTouch: opts.touch ?? false,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
      localStorage.removeItem("kloq-theme");
    } catch {}
  }, scheme);
  const page = await ctx.newPage();
  page.__motion = !!opts.motion;
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  return { ctx, page, errors, requests };
}

async function go(page, url) {
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // <EarlySearch> deletes this global from an effect — the cheapest "React has hydrated" signal the shell offers.
  // Without it a click can land before the handlers exist (the dev server is shared and slow).
  await page.waitForFunction(() => !("__kloqDocsSearchArm" in window), null, { timeout: 20_000 }).catch(() => {});
  if (page.__motion) {
    // let entrance animations and scroll-driven reveals run to rest
    await page.waitForTimeout(1500);
    return;
  }
  // freeze transitions/animations so shots are comparable between rounds
  await page.addStyleTag({
    content: `*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;caret-color:transparent!important}`,
  });
  await page.waitForTimeout(500);
}

async function shot(page, name, opts = {}) {
  const file = path.join(OUT, `${name}.png`);
  try {
    if (opts.locator) await opts.locator.screenshot({ path: file, timeout: 15_000 });
    else await page.screenshot({ path: file, fullPage: !!opts.fullPage, clip: opts.clip, timeout: 60_000 });
    report.shots += 1;
  } catch (e) {
    report.failures.push({ shot: name, error: String(e).slice(0, 200) });
  }
}

const STEP = process.env.STEP;

async function step(name, fn) {
  // STEP=38 re-runs one numbered state (states and motion phases) without the rest
  if (STEP && /^\d\d /.test(name) && !name.startsWith(`${STEP} `)) return;
  try {
    await fn();
  } catch (e) {
    report.failures.push({ step: name, error: String(e).slice(0, 300) });
    console.log(`  ! ${name}: ${String(e).split("\n")[0].slice(0, 160)}`);
  }
}

/** Layout facts that are findings in themselves. */
function measure(page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const vw = de.clientWidth;
    const desc = (el) => {
      const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 4).join(".") : "";
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${cls ? `.${cls}` : ""}`;
    };
    const article = document.querySelector("#nd-page") ?? document.body;
    const scrollers = [];
    const clipped = [];
    for (const el of article.querySelectorAll("*")) {
      if (el.closest("[data-kloq-root]:not(body)")) continue; // the calendar engine is out of scope
      if (el.scrollWidth <= el.clientWidth + 1) continue;
      const ox = getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") scrollers.push({ el: desc(el), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
      else if ((ox === "hidden" || ox === "clip") && !el.classList.contains("truncate") && getComputedStyle(el).textOverflow !== "ellipsis")
        clipped.push({ el: desc(el), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
    }
    const offscreen = [];
    for (const el of article.querySelectorAll("*")) {
      if (el.closest("[data-kloq-root]:not(body)")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) continue;
      let p = el.parentElement;
      let contained = false;
      while (p && p !== document.body) {
        const ox = getComputedStyle(p).overflowX;
        if (ox !== "visible") {
          contained = true;
          break;
        }
        p = p.parentElement;
      }
      if (!contained) offscreen.push({ el: desc(el), right: Math.round(r.right) });
    }
    const headings = [...article.querySelectorAll("h1,h2,h3,h4,h5,h6")]
      .filter((h) => !h.closest("[data-kloq-root]:not(body)"))
      .map((h) => ({ level: Number(h.tagName[1]), text: (h.textContent ?? "").trim().slice(0, 50), size: getComputedStyle(h).fontSize }));
    const skipped = [];
    for (let i = 1; i < headings.length; i++)
      if (headings[i].level - headings[i - 1].level > 1) skipped.push(`${headings[i - 1].level}->${headings[i].level} "${headings[i].text}"`);
    const small = [];
    const unnamed = [];
    for (const el of document.querySelectorAll("a[href],button,[role=button],[role=tab],input,select,textarea,[tabindex='0']")) {
      if (el.closest("[data-kloq-root]:not(body)")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      const inline = cs.display === "inline";
      if (!inline && (r.width < 24 || r.height < 24)) small.push({ el: desc(el), w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent ?? "").trim().slice(0, 30) });
      const name = (el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent ?? "").trim();
      if (!name && !el.getAttribute("aria-labelledby") && el.tagName !== "INPUT") unnamed.push(desc(el));
    }
    return {
      viewport: vw,
      scrollWidth: de.scrollWidth,
      overflow: de.scrollWidth > de.clientWidth,
      height: de.scrollHeight,
      offscreen: offscreen.slice(0, 12),
      scrollers,
      clipped: clipped.slice(0, 12),
      headings: headings.map((h) => `h${h.level}:${h.size}`),
      skippedLevels: skipped,
      smallTargets: small.slice(0, 40),
      unnamed: [...new Set(unnamed)].slice(0, 20),
      kloqInstances: document.querySelectorAll("[data-kloq-root]:not(body):not([data-kloq-portal])").length,
      domNodes: document.querySelectorAll("*").length,
      codeBlocks: document.querySelectorAll("figure.docs-code").length,
      tables: document.querySelectorAll(".docs-table:not(.docs-typetable)").length,
    };
  });
}

/* ---------- phase 1: every page, full length — 1440 light, 1440 dark, 375 and 320 light ----------
   (the motion phase runs the same loop with motion allowed, at 1440 and 375) */
async function pages(combos, motion = false) {
  for (const [scheme, width] of combos) {
    const { ctx, page, errors, requests } = await open(scheme, width, { motion });
    for (const p of PAGES.filter((x) => wanted(x.name))) {
      await step(`page ${p.name} ${scheme}-${width}${motion ? "-motion" : ""}`, async () => {
        errors.length = 0;
        requests.length = 0;
        const t0 = Date.now();
        await go(page, p.url);
        const m = await measure(page);
        const key = `${scheme}-${width}${motion ? "-motion" : ""}`;
        (report.pages[p.name] ??= {})[key] = {
          ...m,
          ms: Date.now() - t0,
          errors: [...new Set(errors)],
          searchFetchedOnLoad: requests.some((u) => u.includes("/api/search")),
        };
        await shot(page, `${p.n}-${p.name}-full--${key}`, { fullPage: true });
        console.log(`${p.n} ${p.name.padEnd(18)} ${key.padEnd(17)} overflow=${m.overflow} offscreen=${m.offscreen.length} clipped=${m.clipped.length} errors=${errors.length}`);
      });
    }
    await ctx.close();
  }
}
if (!ONLY || ONLY === "pages")
  await pages([
    ["light", 1440],
    ["dark", 1440],
    ["light", 375],
    ["light", 320],
  ]);

/* ---------- phase 2: home + 3 representative pages at 375/768/1024/1440, both schemes ---------- */
if (!ONLY || ONLY === "matrix") {
  for (const scheme of ["light", "dark"]) {
    for (const width of [320, 375, 768, 1024, 1440]) {
      const done = (s, w) => (s === "light" && (w === 1440 || w === 375 || w === 320)) || (s === "dark" && w === 1440);
      if (done(scheme, width) && !ONLY) continue; // already captured by phase 1 under the same name
      const { ctx, page, errors } = await open(scheme, width);
      for (const name of MATRIX.filter(wanted)) {
        const p = PAGES.find((x) => x.name === name);
        await step(`matrix ${name} ${scheme}-${width}`, async () => {
          errors.length = 0;
          await go(page, p.url);
          const m = await measure(page);
          (report.pages[p.name] ??= {})[`${scheme}-${width}`] = { ...m, errors: [...new Set(errors)] };
          await shot(page, `${p.n}-${p.name}-full--${scheme}-${width}`, { fullPage: true });
          console.log(`${p.n} ${p.name.padEnd(18)} ${scheme}-${width} overflow=${m.overflow} offscreen=${m.offscreen.length}`);
        });
      }
      await ctx.close();
    }
  }
}

/* ---------- phase 3: states ---------- */
async function states(scheme, width, motion = false) {
  const tag = `${scheme}-${width}${motion ? "-motion" : ""}`;
  const mobile = width < 768;
  const { ctx, page, errors, requests } = await open(scheme, width, { motion });
  const S = (report.states[tag] = {});

  // 30 top bar + viewport crops of the shell
  await step(`30 shell ${tag}`, async () => {
    await go(page, "/docs/events");
    await shot(page, `30-shell-viewport--${tag}`);
    await shot(page, `30-topbar--${tag}`, { locator: page.locator("header").first() });
  });

  // 31 mobile sidebar drawer / desktop sidebar collapsed + peek
  if (mobile) {
    await step(`31 sidebar drawer ${tag}`, async () => {
      await page.locator("header button[aria-controls='nd-sidebar-mobile']").click();
      await page.waitForTimeout(500);
      await shot(page, `31-sidebar-drawer-open--${tag}`);
      const facts = () =>
        page.evaluate(() => {
          const a = document.querySelector("#nd-sidebar-mobile");
          const ae = document.activeElement;
          return {
            state: a ? "open" : "closed",
            role: a?.getAttribute("role"),
            ariaModal: a?.getAttribute("aria-modal"),
            labelled: !!(a?.getAttribute("aria-labelledby") || a?.getAttribute("aria-label")),
            focusInDrawer: !!ae?.closest("#nd-sidebar-mobile"),
            active: `${ae?.tagName} ${ae?.getAttribute("aria-label") ?? (ae?.textContent ?? "").trim().slice(0, 24)}`,
            closeButtonLabel: a?.querySelector("button[aria-label*='lose']")?.getAttribute("aria-label"),
          };
        });
      S.drawer = await facts();
      for (let i = 0; i < 50; i++) await page.keyboard.press("Tab");
      S.drawerAfter50Tabs = await facts();
      await page.mouse.move(300, 400);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(200);
      S.drawerPageScrollY = await page.evaluate(() => window.scrollY);
      await page.evaluate(() => {
        for (const el of document.querySelectorAll("#nd-sidebar-mobile *")) if (el.scrollHeight > el.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
      });
      await page.waitForTimeout(200);
      await shot(page, `31-sidebar-drawer-bottom--${tag}`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      S.drawerAfterEscape = (await facts()).state;
      if (S.drawerAfterEscape === "open") await page.locator("#nd-sidebar-mobile button[aria-label*='lose']").click();
      await page.waitForTimeout(300);
    });
    await step(`32 toc popover ${tag}`, async () => {
      const trigger = page.locator("[data-toc-popover] button").first();
      S.tocPopoverTrigger = await trigger.count();
      if (await trigger.count()) {
        await trigger.click();
        await page.waitForTimeout(400);
        await shot(page, `32-toc-popover-open--${tag}`);
        S.tocPopoverFdClasses = await page.evaluate(() => {
          const fd = new Set();
          for (const el of document.querySelectorAll("[data-toc-popover], [data-toc-popover] *"))
            for (const c of String(el.getAttribute("class") ?? "").split(/\s+/)) if (/(^|:)(bg|text|border|ring)-fd-/.test(c)) fd.add(c);
          return [...fd];
        });
        await trigger.click();
        await page.waitForTimeout(300);
      }
    });
  } else {
    await step(`31 sidebar ${tag}`, async () => {
      await shot(page, `31-sidebar--${tag}`, { locator: page.locator("#nd-sidebar") });
      const item = page.locator('#nd-sidebar a[href="/docs/persistence"]');
      await item.hover();
      await shot(page, `31-sidebar-item-hover--${tag}`, { clip: { x: 0, y: 56, width: 280, height: 520 } });
      await page.locator("#nd-sidebar button").last().click();
      await page.waitForTimeout(500);
      await shot(page, `31-sidebar-collapsed--${tag}`);
      await page.mouse.move(4, 400);
      await page.waitForTimeout(500);
      await shot(page, `31-sidebar-collapsed-peek--${tag}`);
      await page.mouse.move(700, 400);
      await page.locator("[data-sidebar-panel] button").click();
      await page.waitForTimeout(300);
    });
    await step(`32 toc active ${tag}`, async () => {
      await go(page, "/docs/theming");
      S.hasToc = (await page.locator("#nd-toc").count()) > 0 && (await page.locator("#nd-toc").isVisible());
      const hs = page.locator("#nd-page h2[id]");
      const n = await hs.count();
      if (n > 2) {
        await hs.nth(Math.floor(n / 2)).scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, 240);
        await page.waitForTimeout(600);
      }
      await shot(page, `32-toc-active--${tag}`);
      S.tocActive = await page.locator("#nd-toc a[data-active=true]").count();
      await page.locator("#nd-page h2[id]").nth(1).hover();
      await shot(page, `32-heading-hover-anchor--${tag}`, { locator: page.locator("#nd-page h2[id]").nth(1) });
    });
  }

  // 33 search dialog
  await step(`33 search ${tag}`, async () => {
    await go(page, "/docs/events");
    requests.length = 0;
    S.searchRequestsBeforeOpen = requests.filter((u) => u.includes("/api/search")).length;
    await page.locator(mobile ? "[data-search]" : "[data-search-full]").first().click();
    await page.waitForSelector("[role=dialog] input:not([aria-hidden])", { timeout: 15_000 });
    await page.waitForTimeout(700);
    await shot(page, `33-search-empty--${tag}`);
    S.searchDialogClasses = await page.evaluate(() => {
      const d = document.querySelector("[role=dialog]");
      const all = d ? [d, ...d.querySelectorAll("*")] : [];
      const fd = new Set();
      for (const el of all) for (const c of String(el.getAttribute("class") ?? "").split(/\s+/)) if (c.includes("fd-")) fd.add(c);
      return [...fd].slice(0, 60);
    });
    await page.locator("[role=dialog] input:not([aria-hidden])").fill("drag");
    await page.waitForTimeout(2500);
    await shot(page, `33-search-results--${tag}`);
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(200);
    await shot(page, `33-search-results-active--${tag}`);
    S.searchRequests = requests.filter((u) => u.includes("/api/search")).length;
    await page.locator("[role=dialog] input:not([aria-hidden])").fill("zzqqxxyy");
    await page.waitForTimeout(2500);
    await shot(page, `33-search-no-results--${tag}`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  });

  // 34 code block: rest, hover, copied, focus; titled block; long line
  await step(`34 code ${tag}`, async () => {
    await go(page, "/docs/theming");
    const plain = page.locator("figure.docs-code:not(:has(figcaption))").first();
    if (await plain.count()) {
      await plain.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 2);
      await shot(page, `34-code-plain-rest--${tag}`, { locator: plain });
      await plain.hover();
      await page.waitForTimeout(200);
      await shot(page, `34-code-plain-hover--${tag}`, { locator: plain });
      await plain.locator("button").first().click({ force: true });
      await page.waitForTimeout(250);
      await shot(page, `34-code-plain-copied--${tag}`, { locator: plain });
    }
    S.codePlain = await plain.count();
    // every colour shiki paints in this scheme, against the block's own background
    S.codeContrast = await page.evaluate(() => {
      const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const toRgb = (v) => {
        const c = document.createElement("canvas").getContext("2d");
        c.fillStyle = v;
        c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const lum = (v) => {
        const [r, g, b] = toRgb(v).map((x) => lin(x / 255));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
      };
      const out = {};
      for (const fig of document.querySelectorAll("figure.docs-code")) {
        const bg = getComputedStyle(fig).backgroundColor;
        for (const span of fig.querySelectorAll("pre span")) {
          if (span.children.length) continue;
          const fg = getComputedStyle(span).color;
          out[fg] ??= { ratio: ratio(fg, bg), bg, sample: (span.textContent ?? "").trim().slice(0, 24) };
        }
      }
      const body = getComputedStyle(document.body);
      const muted = getComputedStyle(document.querySelector("#nd-page header p")).color;
      return { tokens: out, mutedOnBackground: ratio(muted, body.backgroundColor) };
    });
    await go(page, "/docs/installation");
    const titled = page.locator("figure.docs-code:has(figcaption)").first();
    if (await titled.count()) {
      await titled.scrollIntoViewIfNeeded();
      await shot(page, `34-code-titled-rest--${tag}`, { locator: titled });
      await titled.locator("button").first().hover();
      await shot(page, `34-code-titled-copy-hover--${tag}`, { locator: titled });
      await titled.locator("button").first().click();
      await page.waitForTimeout(250);
      await shot(page, `34-code-titled-copied--${tag}`, { locator: titled });
      await page.waitForTimeout(1700);
      await titled.locator("[data-slot=scroll-area-viewport], [role=region]").first().focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await shot(page, `34-code-region-focus--${tag}`, { locator: titled });
    }
    S.codeTitled = await titled.count();
    S.code = await page.evaluate(() => {
      const pre = document.querySelector("figure.docs-code pre");
      const span = document.querySelector("figure.docs-code pre span[style]");
      const fig = document.querySelector("figure.docs-code");
      const cs = pre ? getComputedStyle(pre) : null;
      return {
        fontSize: cs?.fontSize,
        lineHeight: cs?.lineHeight,
        figureBg: fig ? getComputedStyle(fig).backgroundColor : null,
        firstTokenColor: span ? getComputedStyle(span).color : null,
        firstTokenStyle: span?.getAttribute("style"),
        runtimeHighlighted: !!document.querySelector("figure.docs-code pre.shiki, figure.docs-code code .line"),
      };
    });
  });

  // 35 prose rhythm crop + inline code, kbd, lists, table
  await step(`35 prose ${tag}`, async () => {
    await go(page, "/docs/keyboard");
    await shot(page, `35-prose-keyboard-viewport--${tag}`);
    const table = page.locator(".docs-table:not(.docs-typetable)").first();
    if (await table.count()) {
      await table.scrollIntoViewIfNeeded();
      await shot(page, `35-table-keyboard--${tag}`, { locator: table });
      S.tableScroll = await table.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    }
    S.prose = await page.evaluate(() => {
      const q = (sel) => document.querySelector(`#nd-page .prose ${sel}`);
      const st = (el, props) => (el ? Object.fromEntries(props.map((p) => [p, getComputedStyle(el)[p]])) : null);
      return {
        p: st(q(":scope > p"), ["fontSize", "lineHeight", "marginTop", "marginBottom", "color"]),
        h2: st(q("h2"), ["fontSize", "lineHeight", "marginTop", "marginBottom", "fontWeight", "fontFamily"]),
        h3: st(q("h3"), ["fontSize", "lineHeight", "marginTop", "marginBottom", "fontWeight"]),
        li: st(q("li"), ["fontSize", "lineHeight", "marginTop", "marginBottom"]),
        inlineCode: st(q("p code"), ["fontSize", "backgroundColor", "color", "borderRadius", "fontFamily"]),
        kbd: st(q("kbd"), ["fontSize", "height", "backgroundColor", "color", "borderRadius", "fontFamily"]),
        td: st(q("td"), ["fontSize", "lineHeight", "paddingTop", "paddingBottom", "color"]),
        th: st(q("th"), ["fontSize", "fontFamily", "color"]),
        h1: st(document.querySelector("#nd-page header h1"), ["fontSize", "lineHeight", "letterSpacing", "fontFamily"]),
        lead: st(document.querySelector("#nd-page header h1 + p"), ["fontSize", "lineHeight", "color"]),
      };
    });
  });

  // 36 callout variants
  await step(`36 callouts ${tag}`, async () => {
    await go(page, "/docs/time-zones");
    const cs = page.locator(".docs-callout");
    const n = await cs.count();
    for (let i = 0; i < n; i++) {
      const type = await cs.nth(i).getAttribute("data-callout");
      await cs.nth(i).scrollIntoViewIfNeeded();
      await shot(page, `36-callout-${type}--${tag}`, { locator: cs.nth(i) });
    }
    S.callouts = n;
  });

  // 37 type table
  await step(`37 type table ${tag}`, async () => {
    await go(page, "/docs/settings");
    const tt = page.locator(".docs-typetable").first();
    await tt.scrollIntoViewIfNeeded();
    await shot(page, `37-type-table--${tag}`, { locator: tt });
    S.typeTableExpandable = await page.locator(".docs-typetable button, .docs-typetable [aria-expanded], .docs-typetable summary").count();
    await go(page, "/docs/api");
    await shot(page, `37-props-reference-viewport--${tag}`);
    const wide = page.locator(".docs-table:not(.docs-typetable)").first();
    if (await wide.count()) {
      await wide.scrollIntoViewIfNeeded();
      await shot(page, `37-api-table--${tag}`, { locator: wide });
    }
  });

  // 38 playground: rest, controls changed, select open, reset focus
  await step(`38 playground ${tag}`, async () => {
    await go(page, "/docs/playground");
    const pg = page.locator("[data-playground]").first();
    await pg.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await shot(page, `38-playground-rest--${tag}`, { locator: pg });
    const knobs = pg.locator("[data-playground-knobs]");
    // the catalog knobs only: the first row is the pane's own `responsive` switch
    const sw = knobs.locator("label").filter({ hasNotText: "playground setting" }).locator("[role=switch]");
    S.playgroundSwitches = await sw.count();
    if (await sw.count()) await sw.first().click();
    if ((await sw.count()) > 1) await sw.nth(1).click();
    const slider = knobs.locator("[role=slider], input[type=range]").first();
    if (await slider.count()) {
      await slider.focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    }
    await page.waitForTimeout(500);
    await shot(page, `38-playground-changed--${tag}`, { locator: pg });
    const select = knobs.locator("[role=combobox], button[aria-haspopup]").first();
    S.playgroundSelects = await select.count();
    if (await select.count()) {
      await select.scrollIntoViewIfNeeded();
      await select.click();
      await page.waitForTimeout(400);
      await shot(page, `38-playground-select-open--${tag}`);
      const opts = page.locator("[role=option]");
      if ((await opts.count()) > 1) await opts.nth(1).click();
      else await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    }
    await pg.scrollIntoViewIfNeeded();
    const snippet = pg.locator("figure.docs-code").last();
    if (await snippet.count()) {
      await snippet.scrollIntoViewIfNeeded();
      await shot(page, `38-playground-snippet-changed--${tag}`, { locator: snippet });
    }
    const reset = knobs.locator("button", { hasText: "Reset" });
    await reset.scrollIntoViewIfNeeded();
    await reset.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    S.resetFocus = await page.evaluate(() => {
      const el = document.activeElement;
      const cs = getComputedStyle(el);
      return { text: el.textContent?.trim(), outline: `${cs.outlineStyle} ${cs.outlineWidth}`, boxShadow: cs.boxShadow };
    });
    await shot(page, `38-playground-reset-focus--${tag}`, { locator: knobs.locator("> div").first() });
  });

  // 39 demos embedded in prose pages
  await step(`39 demos ${tag}`, async () => {
    await go(page, "/docs/quick-start");
    const demo = page.locator("[data-doc-demo]").first();
    if (await demo.count()) {
      await demo.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await shot(page, `39-doc-demo-quick-start--${tag}`, { locator: demo });
    }
    await go(page, "/docs/quick-add-input");
    const chips = page.locator("button", { hasText: "standup tomorrow" }).first();
    if (await chips.count()) {
      await chips.scrollIntoViewIfNeeded();
      await chips.click();
      await page.waitForTimeout(400);
      await shot(page, `39-quick-add-input-demo--${tag}`);
      await chips.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      S.phraseChipFocus = await page.evaluate(() => {
        const cs = getComputedStyle(document.activeElement);
        return { text: document.activeElement.textContent?.trim().slice(0, 30), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, boxShadow: cs.boxShadow };
      });
    }
    await go(page, "/docs/timeline");
    const tabs = page.locator("#nd-page [role=tablist]").first();
    S.exampleTabs = await tabs.count();
    if (await tabs.count()) {
      await tabs.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await shot(page, `39-example-tabs-preview--${tag}`);
      const t = tabs.locator("[role=tab]");
      if ((await t.count()) > 1) {
        await t.nth(1).click();
        await page.waitForTimeout(600);
        await shot(page, `39-example-tabs-switched--${tag}`);
      }
    }
  });

  // 40 prev/next footer
  await step(`40 footer ${tag}`, async () => {
    await go(page, "/docs/events");
    const footer = page.locator("#nd-page footer").first();
    await footer.scrollIntoViewIfNeeded();
    await shot(page, `40-footer-prev-next--${tag}`, { locator: footer });
    await footer.locator("a").last().hover();
    await shot(page, `40-footer-next-hover--${tag}`, { locator: footer });
    await go(page, "/docs/installation");
    await page.locator("#nd-page footer").first().scrollIntoViewIfNeeded();
    await shot(page, `40-footer-second-page--${tag}`, { locator: page.locator("#nd-page footer").first() });
    await go(page, "/docs/api");
    await page.locator("#nd-page footer").first().scrollIntoViewIfNeeded();
    await shot(page, `40-footer-last-page--${tag}`, { locator: page.locator("#nd-page footer").first() });
  });

  // 41 404 inside docs
  await step(`41 404 ${tag}`, async () => {
    errors.length = 0;
    const res = await page.goto(`${BASE}/docs/this-page-does-not-exist`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForTimeout(1200);
    S.notFoundStatus = res?.status();
    S.notFoundHasDocsShell = (await page.locator("#nd-sidebar, #nd-docs-layout").count()) > 0;
    await shot(page, `41-docs-404--${tag}`);
  });

  // 42 home: hero + command line copy states
  await step(`42 home ${tag}`, async () => {
    await go(page, "/docs");
    await shot(page, `42-home-hero-viewport--${tag}`);
    const cmd = page.locator("#nd-page ol li pre").first();
    if (await cmd.count()) {
      await cmd.scrollIntoViewIfNeeded();
      const row = cmd.locator("xpath=..");
      await shot(page, `42-home-command-line-rest--${tag}`, { locator: row });
      await row.locator("button").click();
      await page.waitForTimeout(200);
      await shot(page, `42-home-command-line-copied--${tag}`, { locator: row });
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      S.commandLineCopyFocus = await page.evaluate(() => {
        const cs = getComputedStyle(document.activeElement);
        return { label: document.activeElement.getAttribute("aria-label"), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, boxShadow: cs.boxShadow };
      });
      await shot(page, `42-home-command-line-focus--${tag}`, { locator: row });
    }
    const map = page.locator("#nd-page section").nth(2);
    if (await map.count()) {
      await map.scrollIntoViewIfNeeded();
      await shot(page, `42-home-map--${tag}`, { locator: map });
    }
  });

  // 43 keyboard walk: every tab stop on a content page, with its computed focus indicator
  if (!mobile) {
    await step(`43 focus walk ${tag}`, async () => {
      await go(page, "/docs/installation");
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.click(700, 5);
      const stops = [];
      const wanted = { "search-pill": false, "sidebar-item": false, "toc-item": false, "prose-link": false, "footer-link": false, "heading-anchor": false, "topbar-nav": false, wordmark: false, "copy-button": false };
      for (let i = 0; i < 110; i++) {
        await page.keyboard.press("Tab");
        const info = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const kind = el.matches("[data-search-full]")
            ? "search-pill"
            : el.closest("#nd-sidebar")
              ? el.tagName === "A"
                ? "sidebar-item"
                : "sidebar-button"
              : el.closest("#nd-toc")
                ? "toc-item"
                : el.closest("#nd-page footer")
                  ? "footer-link"
                  : el.matches("a[data-card]")
                    ? "heading-anchor"
                    : el.closest("figure.docs-code") && el.tagName === "BUTTON"
                      ? "copy-button"
                      : el.closest("figure.docs-code")
                        ? "code-region"
                        : el.closest("#nd-page .prose") && el.tagName === "A"
                          ? "prose-link"
                          : el.closest("header") && el.querySelector("svg[viewBox]") && !el.textContent?.trim()
                            ? "topbar-icon"
                            : el.closest("header") && el.tagName === "A" && !el.textContent?.trim()
                              ? "wordmark"
                              : el.closest("header")
                                ? "topbar-nav"
                                : "other";
          const ring = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 ? "outline" : cs.boxShadow !== "none" ? "shadow" : "NONE";
          return { kind, tag: el.tagName, text: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 32), ring, outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, boxShadow: cs.boxShadow.slice(0, 90), w: Math.round(r.width), h: Math.round(r.height) };
        });
        if (!info) break;
        stops.push(info);
        if (info.kind in wanted && !wanted[info.kind]) {
          wanted[info.kind] = true;
          await page.waitForTimeout(80);
          const box = await page.evaluate(() => {
            const r = document.activeElement.getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height };
          });
          const clip = {
            x: Math.max(0, Math.floor(box.x - 60)),
            y: Math.max(0, Math.floor(box.y - 40)),
            width: Math.min(width - Math.max(0, Math.floor(box.x - 60)), Math.ceil(box.w + 120)),
            height: Math.min(HEIGHTS[width] - Math.max(0, Math.floor(box.y - 40)), Math.ceil(box.h + 80)),
          };
          if (clip.width > 0 && clip.height > 0) await shot(page, `43-focus-${info.kind}--${tag}`, { clip });
        }
      }
      S.focusStops = stops.length;
      S.focusByKind = {};
      for (const s of stops) ((S.focusByKind[s.kind] ??= { count: 0, rings: {}, sample: s.outline }).count += 1), (S.focusByKind[s.kind].rings[s.ring] = (S.focusByKind[s.kind].rings[s.ring] ?? 0) + 1);
      S.focusNone = stops.filter((s) => s.ring === "NONE").slice(0, 25);
      S.firstStops = stops.slice(0, 8).map((s) => `${s.kind}:${s.text}`);
      S.skipLink = stops[0]?.text?.toLowerCase().includes("skip") ?? false;
    });
  }

  if (!STEP || errors.length) S.errors = [...new Set(errors)].slice(0, 10);
  await ctx.close();

  // 44 what the server sends, before any JS: the first paint a slow device sits on
  if (!motion && scheme === "light" && (width === 375 || width === 1440)) {
    await step(`44 ssr ${tag}`, async () => {
      const raw = await browser.newContext({ viewport: { width, height: HEIGHTS[width] }, javaScriptEnabled: false, colorScheme: scheme });
      const p = await raw.newPage();
      for (const [name, url] of [["home", "/docs"], ["playground", "/docs/playground"], ["installation", "/docs/installation"]]) {
        await p.goto(BASE + url, { waitUntil: "load", timeout: 90_000 });
        await p.waitForTimeout(400);
        const file = path.join(OUT, `44-ssr-no-js-${name}--${tag}.png`);
        await p.screenshot({ path: file });
        report.shots += 1;
        (S.ssr ??= {})[name] = await p.evaluate(() => ({
          calendarColumnsInHtml: document.querySelectorAll("[data-cal-canvas]").length,
          dayHeaders: document.querySelectorAll("[data-cal-day-header]").length,
          codeHighlighted: document.querySelectorAll("figure.docs-code pre span[style]").length,
          htmlKB: Math.round(document.documentElement.outerHTML.length / 1024),
        }));
      }
      await raw.close();
    });
  }
}

if (!ONLY || ONLY === "states") {
  for (const [scheme, width] of [
    ["light", 1440],
    ["dark", 1440],
    ["light", 375],
    ["dark", 375],
    ["light", 320],
    ["light", 768],
    ["light", 1024],
  ]) {
    console.log(`states ${scheme}-${width}`);
    await states(scheme, width);
  }
}

/* ---------- phase 4: motion allowed — every page and every state at 1440 and 375 ---------- */
if (!ONLY || ONLY === "motion") {
  if (!STEP)
    await pages(
      [
        ["light", 1440],
        ["light", 375],
      ],
      true,
    );
  if (!PAGE_FILTER)
    for (const width of [1440, 375]) {
      console.log(`states light-${width}-motion`);
      await states("light", width, true);
    }
}

await browser.close();

// one metrics.json for the round: a single-phase run (ONLY=…) merges into what earlier phases wrote
const metricsFile = path.join(OUT, "metrics.json");
let merged = report;
if (ONLY && fs.existsSync(metricsFile)) {
  const prev = JSON.parse(fs.readFileSync(metricsFile, "utf8"));
  const pages = { ...prev.pages };
  for (const [name, byKey] of Object.entries(report.pages)) pages[name] = { ...pages[name], ...byKey };
  const states = { ...prev.states };
  for (const [tag, record] of Object.entries(report.states)) states[tag] = { ...states[tag], ...record };
  // a re-run replaces the failures of the steps it ran again; the rest stand
  const rerun = (f) => {
    const name = String(f.step ?? f.shot ?? "");
    const motion = name.includes("-motion");
    if (ONLY === "motion") return motion && (STEP ? name.startsWith(`${STEP} `) : PAGE_FILTER ? PAGE_FILTER.some((p) => name.startsWith(`page ${p} `)) : true);
    if (motion) return false;
    if (ONLY === "states") return /^\d\d /.test(name) && (!STEP || name.startsWith(`${STEP} `));
    return /^(page|matrix) /.test(name) && (!PAGE_FILTER || PAGE_FILTER.some((p) => name.startsWith(`page ${p} `) || name.startsWith(`matrix ${p} `)));
  };
  merged = { ...prev, pages, states, failures: [...(prev.failures ?? []).filter((f) => !rerun(f)), ...report.failures] };
}
merged.shots = fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).length;
fs.writeFileSync(metricsFile, JSON.stringify(merged, null, 2));
console.log(`\n${report.shots} shots this run (${merged.shots} in ${path.relative(ROOT, OUT)}); ${report.failures.length} failures; metrics → ${path.relative(ROOT, metricsFile)}`);
