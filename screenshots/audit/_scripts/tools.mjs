// Audit capture for the free tools (/tools + the five tool pages).
//
//   ROUND=1 node screenshots/audit/_scripts/tools.mjs
//   → screenshots/audit/round-$ROUND/tools/NN-surface-state--<scheme>-<width>.png
//   → screenshots/audit/round-$ROUND/tools/_report.json   (overflow, console, inventory, contrast, probes)
//
// Optional: ONLY=<regex on shot name>, SCHEMES=light,dark, WIDTHS=375,1440, POOL=3, PROBES=0 | PROBES=only (re-run probes into the existing report) | PROBES=findings (only the per-finding and Reveal probes)

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROUND = process.env.ROUND ?? "1";
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/tools`);
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const POOL = Number(process.env.POOL ?? 3);
const PROBES = process.env.PROBES !== "0";

// A fixed clock so dates, the "now" column and the zone offsets are the same every round.
const FIXED_NOW = "2026-10-12T10:30:00+01:00";
const TZ = "Europe/London";

const ALL_VIEWPORTS = [
  { w: 320, h: 640, dpr: 2, touch: true },
  { w: 375, h: 812, dpr: 2, touch: true },
  { w: 768, h: 1024, dpr: 1 },
  { w: 1024, h: 768, dpr: 1, defaultsOnly: true },
  { w: 1440, h: 900, dpr: 1 },
];
const SCHEMES = (process.env.SCHEMES ?? "light,dark").split(",");
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(",").map(Number) : null;
const VIEWPORTS = ALL_VIEWPORTS.filter((v) => !WIDTHS || WIDTHS.includes(v.w));

fs.mkdirSync(OUT, { recursive: true });

const report = { round: Number(ROUND), base: BASE, fixedNow: FIXED_NOW, pages: {}, probes: {}, shots: 0, failures: [] };
const pageKey = (surface, scheme, w) => `${surface}--${scheme}-${w}`;

/* ---------- in-page helpers ---------- */

const CHROME_CSS = `
  nextjs-portal { display: none !important; }
  html.audit-crop header.sticky { position: static !important; }
`;

const STILL_CSS = `
  .landing-rise { animation: none !important; }
  .landing-reveal { opacity: 1 !important; translate: none !important; transition: none !important; }
  html { scroll-behavior: auto !important; }
  nextjs-portal { display: none !important; }
  /* element crops: the sticky header would sit on top of whatever was scrolled under it */
  html.audit-crop header.sticky { position: static !important; }
`;

function overflowInfo() {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const offenders = [];
  if (de.scrollWidth > vw + 1) {
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) continue;
      // ignore content that sits inside its own horizontal scroller
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") { clipped = true; break; }
      }
      if (clipped) continue;
      offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(r.right)}`);
      if (offenders.length >= 6) break;
    }
  }
  return { scrollWidth: de.scrollWidth, clientWidth: vw, overflow: de.scrollWidth > vw + 1, offenders };
}

// Anything whose content is wider than its box while overflow-x hides it: the page-level scrollWidth
// check cannot see this, because a clipping ancestor swallows it. Ellipsis text and sr-only nodes are intended.
function hiddenOverflow() {
  const out = [];
  for (const el of document.querySelectorAll("main *")) {
    if (el.scrollWidth <= el.clientWidth + 1 || el.clientWidth < 8) continue;
    const cs = getComputedStyle(el);
    if (cs.overflowX !== "hidden" && cs.overflowX !== "clip") continue;
    // a text field scrolls its own value under the caret
    if (cs.textOverflow === "ellipsis" || el.tagName === "INPUT") continue;
    out.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(" ").slice(0, 4).join(".")} +${el.scrollWidth - el.clientWidth}px`);
    if (out.length >= 8) break;
  }
  return out;
}

function inventory(root) {
  const els = [...root.querySelectorAll("button, input, select, textarea, a[href], [tabindex]")].filter((el) => el.getAttribute("aria-hidden") !== "true");
  const rows = els.map((el) => {
    const r = (el.closest("[data-slot=slider-thumb]") ?? el).getBoundingClientRect();
    const cs = getComputedStyle(el);
    const text = el.textContent.trim();
    const named = !!(
      el.getAttribute("aria-label") ||
      el.getAttribute("aria-labelledby") ||
      (el.labels && el.labels.length) ||
      (el.tagName !== "INPUT" && text)
    );
    return {
      tag: el.getAttribute("role") === "gridcell" ? "gridcell" : el.tagName.toLowerCase(),
      type: el.getAttribute("type"),
      slot: el.getAttribute("data-slot") ?? el.closest("[data-slot]")?.getAttribute("data-slot") ?? null,
      name: (el.getAttribute("aria-label") || (el.labels && el.labels[0]?.textContent) || text || el.getAttribute("placeholder") || "").slice(0, 40),
      named,
      w: Math.round(r.width),
      h: Math.round(r.height),
      font: cs.fontSize,
      radius: cs.borderRadius,
      opacity: cs.opacity,
      tabbable: el.tabIndex >= 0 && !el.disabled,
    };
  });
  const groups = {};
  for (const r of rows) {
    const k = `${r.tag}${r.type ? `[${r.type}]` : ""}${r.slot ? `<${r.slot}>` : "<hand-rolled>"}`;
    const g = (groups[k] ??= { count: 0, minH: Infinity, maxH: 0, minW: Infinity, fonts: new Set(), radii: new Set() });
    g.count++;
    g.minH = Math.min(g.minH, r.h);
    g.maxH = Math.max(g.maxH, r.h);
    g.minW = Math.min(g.minW, r.w);
    g.fonts.add(r.font);
    g.radii.add(r.radius);
  }
  for (const g of Object.values(groups)) { g.fonts = [...g.fonts]; g.radii = [...g.radii]; }
  return {
    groups,
    tabStops: rows.filter((r) => r.tabbable).length,
    unnamed: rows.filter((r) => !r.named).map((r) => `${r.tag}[${r.type ?? ""}] ${r.name}`),
    under24: rows.filter((r) => r.h < 24 || r.w < 24).length,
    under44: rows.filter((r) => r.h < 44).length,
    invisible: rows.filter((r) => r.opacity === "0").map((r) => r.name),
  };
}

// WCAG contrast for every text-bearing leaf inside `root`; reports the ones under AA.
function lowContrast(root) {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const px = () => [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  const out = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue.trim()) continue;
    const el = t.parentElement;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const chain = [];
    for (let n = el; n; n = n.parentElement) chain.unshift(n);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 1, 1);
    let alpha = 1;
    for (const n of chain) {
      const ncs = getComputedStyle(n);
      alpha *= Number(ncs.opacity);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ncs.backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
    }
    if (alpha === 0) continue;
    const bg = px();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = cs.color;
    ctx.fillRect(0, 0, 1, 1);
    const fg = px();
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      const cls = String(el.className).split(/\s+/).filter((k) => /^(text-|dark:text-|opacity|placeholder|bg-|dark:bg-)/.test(k)).join(" ");
      const key = `${el.tagName.toLowerCase()} | ${cls} | ${size}px`;
      const prev = out.get(key);
      if (!prev || ratio < prev.ratio) out.set(key, { ratio: Math.round(ratio * 100) / 100, sample: t.nodeValue.trim().slice(0, 32), fg: fg.join(","), bg: bg.join(","), n: (prev?.n ?? 0) + 1 });
      else prev.n++;
    }
  }
  return [...out.entries()].map(([k, v]) => ({ el: k, ...v }));
}

/* ---------- node helpers ---------- */

async function hydrated(page) {
  await page.waitForFunction(
    () => {
      const el = document.querySelector("main h1");
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber"));
    },
    null,
    { timeout: 60_000 },
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}

// the dev server is shared; a slow compile should cost a retry, not the run
async function goto(page, url) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await page.goto(`${BASE}${url}`, { waitUntil: "load", timeout: 60_000 });
    } catch (e) {
      if (attempt >= 2) throw e;
      await page.waitForTimeout(5_000);
    }
  }
}

async function open(page, url, { still = true } = {}) {
  await goto(page, url);
  await page.addStyleTag({ content: still ? STILL_CSS : CHROME_CSS });
  await hydrated(page);
}

const toolRoot = (page) => page.locator("main [data-tool-card]").first();

// puts the page in keyboard modality so a programmatic focus() shows :focus-visible
async function kbFocus(page, loc) {
  await page.keyboard.press("Tab");
  await loc.focus();
  await page.waitForTimeout(150);
}

const readClipboard = (page) =>
  page.evaluate(() => Promise.race([navigator.clipboard.readText(), new Promise((done) => setTimeout(() => done("(clipboard read timed out)"), 3000))]));

// replaces a field's text the way a person does: select it, then type
async function retype(page, loc, text) {
  await loc.click();
  await page.keyboard.press("ControlOrMeta+A");
  if (text === "") await page.keyboard.press("Backspace");
  else await page.keyboard.type(text);
}

async function unhover(page) {
  await page.mouse.move(1, 1);
  await page.waitForTimeout(120);
}

/* ---------- surfaces ---------- */

const SURFACES = [
  {
    id: "index",
    path: "/tools",
    async run(t) {
      const { page } = t;
      await t.shot("01", "index-default", { full: true });
      if (t.defaultsOnly) return;
      const grid = page.locator("main > section:nth-of-type(2) ul").first();
      const card = grid.locator("a").nth(1);
      await card.hover();
      await page.waitForTimeout(250);
      await t.shot("02", "index-card-hover", { el: grid });
      await unhover(page);
      await kbFocus(page, card);
      await t.shot("03", "index-card-focus", { el: grid });
      await t.shot("04", "index-hero", {});
    },
  },
  {
    id: "quickadd",
    path: "/tools/quick-add",
    async run(t) {
      const { page } = t;
      const tool = toolRoot(page);
      const input = tool.getByLabel("Type a sentence");
      const first = tool.locator(":scope > *").first();
      await page.waitForFunction(() => !document.querySelector("main dl")?.textContent.includes("…"), null, { timeout: 30_000 });
      await t.shot("10", "quickadd-default", { full: true });
      await t.collect(tool);
      await t.shot("11", "quickadd-tool-default", { el: tool });
      if (t.defaultsOnly) return;
      await input.fill("");
      await t.shot("12", "quickadd-empty", { el: tool });
      await input.fill("asdf qwerty zxcv");
      await t.shot("13", "quickadd-unrecognised", { el: tool });
      await input.fill("quarterly planning with sam@acme.com and jo@team.dev next Thursday 3-4pm in the Blue Room for 90 minutes");
      await t.shot("14", "quickadd-long-all-tokens", { el: tool });
      await t.contrast(tool, "all-tokens");
      await tool.getByRole("button", { name: /^standup every weekday/ }).click();
      await unhover(page);
      await t.shot("15", "quickadd-example-clicked", { el: tool });
      await input.fill("flight to Lisbon on 14 Nov all day");
      await t.shot("16", "quickadd-partial-allday", { el: tool });
      await kbFocus(page, input);
      await t.shot("17", "quickadd-input-focus", { el: first });
      await kbFocus(page, tool.getByRole("button").first());
      await t.shot("18", "quickadd-chip-focus", { el: first });
      await tool.getByRole("button").nth(2).hover();
      await page.waitForTimeout(200);
      await t.shot("19", "quickadd-chip-hover", { el: first });
      await unhover(page);
    },
  },
  {
    id: "builder",
    path: "/tools/rrule-builder",
    async run(t) {
      const { page } = t;
      const tool = toolRoot(page);
      const radio = (name) => tool.getByRole("radio", { name, exact: true });
      const day = (name) => tool.getByRole("button", { name, exact: true });
      const pick = async (label, option) => {
        await tool.getByRole("combobox", { name: label }).click();
        await page.getByRole("option", { name: option, exact: true }).click();
        await page.waitForTimeout(200);
      };
      await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
      await t.shot("20", "builder-default", { full: true });
      await t.collect(tool);
      await t.shot("21", "builder-weekly-default", { el: tool });
      if (t.defaultsOnly) return;
      await radio("Day").click();
      await t.shot("22", "builder-daily", { el: tool });
      await radio("Month").click();
      await t.shot("23", "builder-monthly-day-of-month", { el: tool });
      await radio("Weekday").click();
      await pick("Which", "Last");
      await pick("Weekday", "Friday");
      await t.shot("24", "builder-monthly-nth-weekday", { el: tool });
      await radio("Year").click();
      await t.shot("25", "builder-yearly", { el: tool });
      await pick("Month", "February");
      await retype(page, tool.getByLabel("Day", { exact: true }), "31");
      await page.keyboard.press("Tab");
      await t.shot("26", "builder-yearly-no-occurrences", { el: tool });
      await radio("Week").click();
      await radio("After N").click();
      await t.shot("27", "builder-ends-count", { el: tool });
      await radio("On date").click();
      await t.shot("28", "builder-ends-until", { el: tool });
      await radio("Never").click();
      for (const d of ["Monday", "Wednesday", "Friday"]) await day(d).click();
      await unhover(page);
      await t.shot("29", "builder-weekly-no-days", { el: tool });
      for (const d of ["Tuesday", "Thursday"]) await day(d).click();
      const interval = tool.getByLabel(/^Every N/);
      await retype(page, interval, "2");
      await kbFocus(page, interval);
      await t.shot("30", "builder-interval-focus", { el: tool });
      await tool.getByRole("button", { name: "Copy rule" }).click();
      await page.waitForTimeout(200);
      await t.shot("31", "builder-copied", { el: tool });
      await page.waitForTimeout(1700);
      await kbFocus(page, radio("Month"));
      await t.shot("32", "builder-chip-focus", { el: tool });
      await tool.getByRole("button", { name: "Daily", exact: true }).hover();
      await page.waitForTimeout(200);
      await t.shot("33", "builder-preset-hover", { el: tool });
      await tool.getByRole("button", { name: /^Monthly on the/ }).click();
      await unhover(page);
      await t.shot("34", "builder-preset-loaded", { el: tool });
    },
  },
  {
    id: "explainer",
    path: "/tools/rrule",
    async run(t) {
      const { page } = t;
      const tool = toolRoot(page);
      const input = tool.getByLabel("An RFC 5545 recurrence rule");
      await page.waitForFunction(() => document.querySelectorAll("main ol li").length > 0, null, { timeout: 30_000 });
      await t.shot("40", "explainer-default", { full: true });
      await t.collect(tool);
      await t.shot("41", "explainer-tool-default", { el: tool });
      if (t.defaultsOnly) return;
      await input.fill("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR;COUNT=10");
      await t.shot("42", "explainer-valid-pasted", { el: tool });
      await input.fill("FREQ=SOMETIMES;BYDAY=XX");
      await t.shot("43", "explainer-malformed", { el: tool });
      await t.contrast(tool, "malformed");
      await input.fill("");
      await t.shot("44", "explainer-empty", { el: tool });
      await input.fill("FREQ=YEARLY;INTERVAL=2;BYMONTH=1,2,3,4,5,6,7,8,9,10,11,12;BYMONTHDAY=1,15,28;BYDAY=MO,TU,WE,TH,FR;UNTIL=20301231T235959Z");
      await t.shot("45", "explainer-long-rule", { el: tool });
      await input.fill("FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30");
      await t.shot("46", "explainer-valid-no-occurrences", { el: tool });
      await kbFocus(page, input);
      await t.shot("47", "explainer-input-focus", { el: tool.locator(":scope > *").first() });
      // a fragment-only goto is a same-document navigation; leave first so the page really loads with the hash
      await page.goto("about:blank");
      await open(page, "/tools/rrule#" + encodeURIComponent("FREQ=DAILY;INTERVAL=3;COUNT=5"));
      await page.waitForFunction(() => document.querySelectorAll("main ol li").length === 5, null, { timeout: 30_000 });
      await t.shot("48", "explainer-from-hash", { el: toolRoot(page) });
    },
  },
  {
    id: "spring",
    path: "/tools/spring-easing",
    async run(t) {
      const { page } = t;
      const tool = toolRoot(page);
      const range = (i) => tool.locator('input[type="range"]').nth(i);
      // Home / End put a slider at its min / max
      const slide = async (i, key) => {
        await range(i).focus();
        await page.keyboard.press(key);
      };
      const blur = () => page.evaluate(() => document.activeElement?.blur());
      await page.waitForTimeout(700); // the mount animation runs and returns (fill: none)
      await t.shot("50", "spring-default", { full: true });
      await t.collect(tool);
      await t.shot("51", "spring-tool-default", { el: tool });
      if (t.defaultsOnly) return;
      await tool.getByRole("button", { name: "Loose" }).click();
      await unhover(page);
      await page.waitForTimeout(700);
      await t.shot("52", "spring-preset-loose", { el: tool });
      await slide(0, "End");
      await slide(1, "Home");
      await slide(2, "End");
      await slide(3, "End");
      await blur();
      await page.waitForTimeout(1700);
      await t.shot("53", "spring-sliders-extreme", { el: tool });
      await slide(0, "Home");
      await slide(1, "End");
      await slide(2, "Home");
      await slide(3, "Home");
      await blur();
      await page.waitForTimeout(500);
      await t.shot("54", "spring-overdamped-min", { el: tool });
      await open(page, "/tools/spring-easing");
      await tool.getByRole("button", { name: "Resize" }).click();
      await unhover(page);
      await page.waitForTimeout(700);
      await tool.getByRole("button", { name: "Replay" }).click();
      // freeze the WAAPI run part-way so "playing" is the same frame every round
      await page.evaluate(() => {
        for (const a of document.getAnimations()) {
          if (a.effect?.target?.className?.includes?.("bg-brand")) { a.pause(); a.currentTime = 110; }
        }
      });
      await unhover(page);
      await t.shot("55", "spring-playing", { el: tool });
      await page.evaluate(() => document.getAnimations().forEach((a) => a.effect?.target?.className?.includes?.("bg-brand") && a.cancel()));
      await tool.getByRole("button", { name: "Copy easing" }).click();
      await page.waitForTimeout(200);
      await t.shot("56", "spring-copied", { el: tool });
      await page.waitForTimeout(1700);
      await kbFocus(page, range(0));
      for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(600);
      await t.shot("57", "spring-slider-focus", { el: tool });
      await kbFocus(page, tool.getByRole("button", { name: "Keyboard" }));
      await t.shot("58", "spring-preset-focus", { el: tool });
    },
  },
  {
    id: "tz",
    path: "/tools/timezones",
    async run(t) {
      const { page } = t;
      const tool = toolRoot(page);
      const cell = (row, col) => tool.getByRole("row").nth(row).getByRole("gridcell").nth(col);
      const picker = tool.getByLabel("Add a time zone");
      // the popup is portalled, so picker states are viewport shots with the input a third of the way down
      const pickerShot = async (nn, state) => {
        await picker.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - window.innerHeight / 3));
        await page.waitForTimeout(250);
        await t.shot(nn, state, {});
      };
      const addZone = async (q) => {
        await picker.fill(q);
        await page.getByRole("option").first().waitFor();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(200);
      };
      const blur = () => page.evaluate(() => document.activeElement?.blur());
      await page.getByText("your day, hour by hour").waitFor({ timeout: 30_000 });
      await page.waitForTimeout(300);
      await t.shot("60", "tz-default", { full: true });
      await t.collect(tool);
      await t.shot("61", "tz-tool-default", { el: tool });
      if (t.defaultsOnly) return;
      await t.contrast(tool, "default");
      await t.shot("62", "tz-map-scrolled-end", { el: tool });
      await cell(1, 4).hover();
      await page.waitForTimeout(250);
      await t.shot("63", "tz-cell-hover", { el: tool });
      await t.contrast(tool, "cell-hover");
      await tool.getByRole("rowheader").nth(2).hover();
      await page.waitForTimeout(250);
      await t.shot("64", "tz-row-hover-remove", { el: tool });
      await unhover(page);
      await picker.click();
      await page.getByRole("option").first().waitFor();
      await pickerShot("65", "tz-picker-open");
      await picker.fill("kath");
      await pickerShot("66", "tz-picker-results");
      await picker.fill("a");
      await pickerShot("67", "tz-picker-results-many");
      await picker.fill("zzzz");
      await pickerShot("68", "tz-picker-no-results");
      await addZone("auck");
      await blur();
      await t.shot("69", "tz-zone-added", { el: tool });
      await tool.getByRole("button", { name: "Remove Berlin" }).click();
      await unhover(page);
      await blur();
      await t.shot("70", "tz-zone-removed", { el: tool });
      for (const q of ["lagos", "kathmandu", "sydney", "tokyo", "honolulu", "kolkata"]) await addZone(q);
      await blur();
      await unhover(page);
      await t.shot("71", "tz-many-zones", { el: tool });
      for (let guard = 0; guard < 20; guard++) {
        const rm = tool.getByRole("button", { name: /^Remove / });
        if ((await rm.count()) === 0) break;
        await rm.first().click();
      }
      await unhover(page);
      await blur();
      await t.shot("72", "tz-single-zone", { el: tool });
      await addZone("new york");
      await kbFocus(page, cell(1, 13));
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(150);
      await t.shot("73", "tz-cell-focus", { el: tool });
      await kbFocus(page, tool.getByRole("button", { name: /^Remove / }).first());
      await t.shot("74", "tz-remove-focus", { el: tool });
    },
  },
  {
    id: "shell",
    path: "/tools/rrule",
    async run(t) {
      const { page } = t;
      if (t.defaultsOnly) return;
      await t.shot("80", "shell-hero", {});
      const origin = page.locator("main > section:nth-of-type(3)");
      await t.shot("81", "shell-where-this-comes-from", { el: origin });
      const others = page.locator("main > section:nth-of-type(4)");
      await others.locator("a").first().hover();
      await page.waitForTimeout(250);
      await t.shot("82", "shell-others-hover", { el: others });
      await unhover(page);
      await kbFocus(page, others.locator("a").nth(1));
      await t.shot("83", "shell-others-focus", { el: others });
      await kbFocus(page, page.locator("main > section").first().getByRole("link", { name: "tools" }));
      await t.shot("84", "shell-breadcrumb-focus", {});
    },
  },
];

/* ---------- runner ---------- */

// `reduced` is the prefers-reduced-motion pass: default states only, no animation overrides injected
async function runCombo(browser, scheme, vp, reduced = false) {
  const tag = `${scheme}-${vp.w}${reduced ? "-reduced" : ""}`;
  const ctx = await browser.newContext({
    reducedMotion: reduced ? "reduce" : "no-preference",
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: vp.dpr,
    hasTouch: !!vp.touch,
    colorScheme: scheme,
    timezoneId: TZ,
    locale: "en-GB",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addInitScript((s) => {
    try { localStorage.setItem("kloq-scheme", s); localStorage.removeItem("kloq-theme"); } catch {}
  }, scheme);

  for (const surface of SURFACES) {
    const page = await ctx.newPage();
    const key = `${surface.id}--${tag}`;
    const rec = (report.pages[key] = { url: surface.path, console: [], pageErrors: [] });
    page.on("console", (m) => { if (m.type() === "error") rec.console.push(m.text().slice(0, 400)); });
    page.on("pageerror", (e) => rec.pageErrors.push(String(e.message).slice(0, 400)));
    await page.clock.setFixedTime(new Date(FIXED_NOW));

    const t = {
      page,
      scheme,
      width: vp.w,
      defaultsOnly: !!vp.defaultsOnly || reduced,
      async shot(nn, state, { full = false, el = null } = {}) {
        const name = `${nn}-${state}--${tag}.png`;
        if (ONLY && !ONLY.test(name)) return;
        const file = path.join(OUT, name);
        await page.evaluate((crop) => document.documentElement.classList.toggle("audit-crop", crop), !!el || full);
        await page.waitForTimeout(240); // let transition-colors finish, or a just-deselected chip is caught mid-fade
        if (el) await el.screenshot({ path: file, animations: "allow" });
        else await page.screenshot({ path: file, fullPage: full });
        report.shots++;
        const clipped = await page.evaluate(hiddenOverflow);
        if (clipped.length) (rec.clipped ??= {})[state] = clipped;
        const wide = await page.evaluate(overflowInfo);
        if (wide.overflow) (rec.overflowAt ??= {})[state] = wide.offenders;
      },
      async collect(tool) {
        rec.inventory = await tool.evaluate(inventory);
        rec.lowContrast = { default: await tool.evaluate(lowContrast) };
      },
      async contrast(tool, label) {
        (rec.lowContrast ??= {})[label] = await tool.evaluate(lowContrast);
      },
    };

    try {
      await open(page, surface.path, { still: !reduced });
      rec.overflow = await page.evaluate(overflowInfo);
      await surface.run(t);
      rec.overflowAfter = await page.evaluate(overflowInfo);
    } catch (e) {
      report.failures.push(`${key}: ${String(e.message).split("\n")[0]}`);
      await page.screenshot({ path: path.join(OUT, `_FAILED-${key}.png`) }).catch(() => {});
    }
    await page.close();
  }
  await ctx.close();
}

/* ---------- probes: hydration, timers, per-interaction work ---------- */

async function probes(browser) {
  // 1. a reader whose day and zone differ from the server's: any text that render computed from `new Date()` mismatches
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "Pacific/Auckland", locale: "en-GB" });
    const out = (report.probes.hydration = {});
    for (const s of SURFACES.filter((x) => x.id !== "shell")) {
      const page = await ctx.newPage();
      const errs = [];
      page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 600)); });
      page.on("pageerror", (e) => errs.push(String(e.message).slice(0, 600)));
      await page.clock.setFixedTime(new Date("2027-02-20T08:00:00Z"));
      await goto(page, s.path);
      await hydrated(page).catch(() => {});
      await page.waitForTimeout(800);
      out[s.id] = errs;
      await page.close();
    }
    await ctx.close();
  }

  // 2. what keeps running while a tool sits idle, and what one interaction costs (dev build: relative, not absolute)
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: TZ, locale: "en-GB" });
    await ctx.addInitScript(() => {
      const w = window;
      w.__audit = { intervals: [], raf: 0, events: [], longtasks: 0 };
      const si = w.setInterval;
      w.setInterval = function (fn, ms, ...rest) { w.__audit.intervals.push(ms); return si.call(w, fn, ms, ...rest); };
      const raf = w.requestAnimationFrame;
      w.requestAnimationFrame = function (cb) { w.__audit.raf++; return raf.call(w, cb); };
      try {
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__audit.events.push({ name: e.name, d: Math.round(e.duration) }); }).observe({ type: "event", durationThreshold: 16, buffered: true });
        new PerformanceObserver((l) => { w.__audit.longtasks += l.getEntries().length; }).observe({ type: "longtask", buffered: true });
      } catch {}
    });
    const out = (report.probes.runtime = {});
    for (const s of SURFACES.filter((x) => x.id !== "shell")) {
      const page = await ctx.newPage();
      await goto(page, s.path);
      await hydrated(page).catch(() => {});
      await page.waitForTimeout(2500);
      const idle0 = await page.evaluate(() => ({ raf: window.__audit.raf, intervals: [...window.__audit.intervals] }));
      await page.waitForTimeout(2000);
      const idle1 = await page.evaluate(() => ({
        raf: window.__audit.raf,
        running: document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.constructor.name),
        domNodes: document.querySelectorAll("main *").length,
        toolNodes: document.querySelector("main > section:nth-of-type(2)")?.querySelectorAll("*").length,
      }));
      const rec = (out[s.id] = { intervalsMs: idle0.intervals, rafIn2sIdle: idle1.raf - idle0.raf, runningAnimations: idle1.running, mainNodes: idle1.domNodes, toolNodes: idle1.toolNodes });

      await page.evaluate(() => { window.__audit.events = []; window.__audit.longtasks = 0; });
      const tool = toolRoot(page);
      if (s.id === "quickadd") {
        await tool.getByLabel("Type a sentence").fill("");
        await tool.getByLabel("Type a sentence").pressSequentially("planning with sam@acme.com next Thursday 3-4pm for 90 minutes", { delay: 25 });
      } else if (s.id === "explainer") {
        await tool.getByLabel("An RFC 5545 recurrence rule").fill("");
        await tool.getByLabel("An RFC 5545 recurrence rule").pressSequentially("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR;COUNT=10", { delay: 25 });
      } else if (s.id === "builder") {
        const n = tool.getByLabel(/^Every N/);
        await n.focus();
        await page.keyboard.press("Backspace");
        rec.intervalAfterBackspace = await n.inputValue();
        await page.keyboard.type("2");
        rec.intervalAfterTyping2 = await n.inputValue();
        for (const f of ["Day", "Month", "Year", "Week"]) await tool.getByRole("radio", { name: f, exact: true }).click();
      } else if (s.id === "spring") {
        const r = tool.locator('input[type="range"]').first();
        await r.focus();
        for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowRight", { delay: 10 });
        rec.sliderNames = await tool.getByRole("slider").evaluateAll((els) =>
          els.map((el) => ({
            name: el.getAttribute("aria-label") ?? (el.getAttribute("aria-labelledby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim(),
            valueText: el.getAttribute("aria-valuetext"),
          })),
        );
      } else if (s.id === "tz") {
        const box = await tool.getByRole("row").nth(1).locator(".grid-cols-24").first().boundingBox();
        for (let i = 0; i < 24; i++) {
          await page.mouse.move(box.x + (box.width / 24) * (i + 0.5), box.y + box.height / 2);
          await page.waitForTimeout(30);
        }
        rec.liveRegions = await tool.evaluate((el) => el.querySelectorAll("[aria-live],[role=status]").length);
        // the same work listAllZones() does on first render (one Intl.DateTimeFormat per zone), in a fresh realm
        rec.zoneListCost = await page.evaluate(() => {
          const ids = Intl.supportedValuesOf("timeZone");
          const t0 = performance.now();
          for (const id of ids) new Intl.DateTimeFormat("en-US", { timeZone: id }).resolvedOptions().timeZone;
          return { zones: ids.length, ms: Math.round((performance.now() - t0) * 10) / 10 };
        });
        rec.cells = await tool.evaluate((el) => {
          const cells = [...el.querySelectorAll("[role=gridcell]")];
          return { cells: cells.length, tabStops: cells.filter((c) => c.tabIndex === 0).length, buttons: el.querySelectorAll("button").length };
        });
      }
      await page.waitForTimeout(400);
      const after = await page.evaluate(() => window.__audit);
      const ds = after.events.map((e) => e.d);
      rec.interaction = { slowEvents: ds.length, maxMs: ds.length ? Math.max(...ds) : 0, longtasks: after.longtasks };
      await page.close();
    }
    await ctx.close();
  }

  // 3. reduced motion: nothing should move on its own
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", timezoneId: TZ });
    const page = await ctx.newPage();
    await goto(page, "/tools/spring-easing");
    await hydrated(page).catch(() => {});
    const onMount = await page.evaluate(() => document.getAnimations().length);
    await toolRoot(page).getByRole("button", { name: "Replay" }).click();
    const onReplay = await page.evaluate(() => document.getAnimations().length);
    report.probes.reducedMotion = { springAnimationsOnMount: onMount, springAnimationsOnReplay: onReplay };
    await ctx.close();
  }
}

// content wider than the tool card that the card's overflow-hidden silently cuts off (no page scrollbar, so
// the scrollWidth check never sees it)
function clippedByRoot(root) {
  const rr = root.getBoundingClientRect();
  const out = [];
  for (const el of root.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.right <= rr.right + 1) continue;
    let scroller = false;
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll") { scroller = true; break; }
    }
    if (scroller) continue;
    out.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(" ").slice(0, 4).join(".")} +${Math.round(r.right - rr.right)}px`);
    if (out.length >= 8) break;
  }
  return out;
}

async function clipProbe(browser) {
  const out = (report.probes.clipped = {});
  for (const w of [320, 375, 768]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 812 }, timezoneId: TZ, locale: "en-GB" });
    for (const s of SURFACES.filter((x) => !["shell", "index"].includes(x.id))) {
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date(FIXED_NOW));
      await open(page, s.path);
      await page.waitForTimeout(600);
      const tool = toolRoot(page);
      const rec = { default: await tool.evaluate(clippedByRoot) };
      if (s.id === "builder") {
        await tool.getByRole("radio", { name: "After N", exact: true }).click();
        rec.endsCount = await tool.evaluate(clippedByRoot);
      }
      if (s.id === "spring") {
        rec.preScroll = await tool.locator("pre").first().evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, tabIndex: el.tabIndex }));
      }
      if (s.id === "tz") {
        rec.mapScroll = await tool.getByRole("grid").evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
        rec.nowInView = await tool.evaluate((el) => {
          const now = el.querySelector("[role=gridcell].inset-ring");
          if (!now) return null;
          const r = now.getBoundingClientRect();
          return r.left >= 0 && r.right <= window.innerWidth;
        });
      }
      rec.hidden = await page.evaluate(hiddenOverflow);
      rec.page = (await page.evaluate(overflowInfo)).overflow;
      out[`${s.id}-${w}`] = rec;
      await page.close();
    }
    await ctx.close();
  }
}

/* ---------- one probe per round-2 finding (TOOL-21, TOOL-37 … TOOL-49) ---------- */

function ellipsised(root) {
  return [...root.querySelectorAll("*")]
    .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
    .map((el) => `${el.textContent.trim().slice(0, 24)} (${el.clientWidth}/${el.scrollWidth})`);
}

async function findingProbes(browser) {
  const out = (report.probes.findings = {});
  const fresh = async (opts, path) => {
    const ctx = await browser.newContext({ timezoneId: TZ, locale: "en-GB", permissions: ["clipboard-read", "clipboard-write"], ...opts });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date(FIXED_NOW));
    await open(page, path);
    await page.evaluate(() => document.documentElement.classList.add("audit-crop"));
    await page.waitForTimeout(500);
    return { ctx, page, tool: toolRoot(page) };
  };
  const wide = { viewport: { width: 1440, height: 900 } };
  const phone = { viewport: { width: 375, height: 812 }, hasTouch: true };

  // TOOL-21: the default view has shared hours wherever the reader is
  out["TOOL-21"] = {};
  for (const zone of ["America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Europe/Berlin", "America/New_York", "UTC", "Europe/London", "Asia/Kathmandu", "Pacific/Auckland"]) {
    const { ctx, page, tool } = await fresh({ ...wide, timezoneId: zone }, "/tools/timezones");
    await page.getByText("your day, hour by hour").waitFor({ timeout: 30_000 });
    out["TOOL-21"][zone] = {
      rows: await tool.getByRole("rowheader").evaluateAll((els) => els.map((el) => el.firstElementChild.textContent)),
      overlap: (await tool.getByRole("status").textContent()).replace(/\s+/g, " ").trim().slice(0, 10),
    };
    await ctx.close();
  }

  // TOOL-37: whole numbers only, and the field shows what the rule uses
  {
    const { ctx, page, tool } = await fresh(wide, "/tools/rrule-builder");
    const rule = () => tool.locator("pre code").first().textContent();
    const n = tool.getByLabel(/^Every N/);
    const rec = (out["TOOL-37"] = {});
    await retype(page, n, "2.5");
    rec.decimalTyped = { field: await n.inputValue(), rule: await rule() };
    await page.keyboard.press("Tab");
    rec.decimalBlurred = { field: await n.inputValue(), rule: await rule() };
    await retype(page, n, "");
    await page.keyboard.press("Tab");
    rec.emptiedBlurred = { field: await n.inputValue(), rule: await rule() };
    await retype(page, n, "500");
    await page.keyboard.press("Tab");
    rec.overMax = { field: await n.inputValue(), rule: await rule() };
    await tool.getByRole("radio", { name: "Month", exact: true }).click();
    const day = tool.getByLabel("Day", { exact: true });
    await retype(page, day, "2.5");
    await page.keyboard.press("Tab");
    rec.dayDecimal = { field: await day.inputValue(), rule: await rule() };
    await tool.getByRole("radio", { name: "After N", exact: true }).click();
    const count = tool.getByLabel("Occurrences");
    await retype(page, count, "2.5");
    await page.keyboard.press("Tab");
    rec.countDecimal = { field: await count.inputValue(), rule: await rule() };
    await retype(page, count, "");
    await page.keyboard.press("Tab");
    rec.countEmptied = { field: await count.inputValue(), rule: await rule() };

    // TOOL-40: singular heading, and an empty state that names its cause
    await retype(page, n, "1");
    await retype(page, count, "1");
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelectorAll("main ol li").length === 1);
    const t40 = (out["TOOL-40"] = {});
    t40.builderCount1 = await tool.locator("h2").nth(0).textContent();
    await tool.getByRole("radio", { name: "On date", exact: true }).click();
    await tool.getByLabel("Last date").fill("2020-01-01");
    t40.untilPast = await tool.locator("section").nth(2).locator("p").textContent();
    // TOOL-41: the button copies what the pane shows
    await tool.getByRole("radio", { name: "Never", exact: true }).click();
    await tool.getByRole("button", { name: "Copy rule" }).click();
    out["TOOL-41"] = { builder: { shown: await rule(), copied: await readClipboard(page) } };
    // TOOL-39 (builder half): the sentence is a status region
    out["TOOL-39"] = { builderStatus: await tool.locator("p[role=status]").textContent() };
    await ctx.close();
  }

  // TOOL-38: long tokens wrap inside the result list
  {
    const { ctx, page, tool } = await fresh(phone, "/tools/quick-add");
    const input = tool.getByLabel("Type a sentence");
    const rec = (out["TOOL-38"] = {});
    for (const [name, text] of [
      ["url", "read https://example.com/a/very/long/path/that/keeps/going/and/going tomorrow 3pm"],
      ["email", "sync with a.very.long.name.with.many.parts@subdomain.example-company.co.uk friday 2pm"],
      ["word", `${"x".repeat(180)} tomorrow`],
    ]) {
      await input.fill(text);
      await page.waitForTimeout(150);
      rec[name] = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
      if (name === "url") await tool.screenshot({ path: path.join(OUT, "probe-38-quickadd-long-url--light-375.png") });
    }
    await ctx.close();
  }

  // TOOL-39 / TOOL-40: the explainer marks an invalid rule, ties the message to it and announces results
  {
    const { ctx, page, tool } = await fresh(wide, "/tools/rrule");
    const input = tool.getByLabel("An RFC 5545 recurrence rule");
    const state = () =>
      input.evaluate((el) => ({
        invalid: el.getAttribute("aria-invalid"),
        describedBy: (el.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim(),
        status: [...document.querySelectorAll("main [role=status]")].map((s) => s.textContent.trim()),
      }));
    const rec = out["TOOL-39"];
    for (const [name, text] of [["valid", "FREQ=DAILY"], ["noFreq", "BYDAY=MO"], ["badFreq", "FREQ=SOMETIMES"], ["badInterval", "FREQ=DAILY;INTERVAL=0"], ["badDay", "FREQ=WEEKLY;BYDAY=ZZ"], ["empty", ""]]) {
      await input.fill(text);
      await page.waitForTimeout(120);
      rec[name] = await state();
      if (name === "badInterval") await tool.screenshot({ path: path.join(OUT, "probe-39-explainer-invalid--light-1440.png") });
    }
    await input.fill("FREQ=DAILY;COUNT=1");
    await page.waitForFunction(() => document.querySelectorAll("main ol li").length === 1);
    out["TOOL-40"].explainerCount1 = await tool.locator("h2").nth(1).textContent();
    await ctx.close();
  }

  // TOOL-41: spring copy; TOOL-42: one casing rule for control labels
  {
    const { ctx, page, tool } = await fresh(wide, "/tools/spring-easing");
    await tool.getByRole("button", { name: "Copy easing" }).click();
    out["TOOL-41"].spring = {
      shown: (await tool.locator("pre code").textContent()).slice(0, 40),
      same: (await tool.locator("pre code").textContent()) === (await readClipboard(page)),
    };
    out["TOOL-42"] = { spring: await tool.getByRole("group", { name: "Presets" }).getByRole("button").allTextContents() };
    await ctx.close();
    const ex = await fresh(wide, "/tools/rrule");
    out["TOOL-42"].explainer = await ex.tool.getByRole("group", { name: "Examples" }).getByRole("button").allTextContents();
    await ex.ctx.close();
    const b = await fresh(wide, "/tools/rrule-builder");
    await b.tool.getByRole("radio", { name: "Month", exact: true }).click();
    await b.tool.getByRole("radio", { name: "Weekday", exact: true }).click();
    await b.tool.getByRole("combobox", { name: "Which" }).click();
    await b.page.getByRole("option").first().waitFor();
    out["TOOL-42"].ordinals = await b.page.getByRole("option").allTextContents();
    await b.page.keyboard.press("Escape");
    await b.tool.getByRole("radio", { name: "On date", exact: true }).click();
    out["TOOL-43"] = { dateFont: await b.tool.getByLabel("Last date").evaluate((el) => getComputedStyle(el).fontFamily.split(",")[0]) };
    await b.ctx.close();
  }

  // TOOL-44: nothing ellipsised in the builder's controls at 320
  for (const w of [320, 375]) {
    const { ctx, page, tool } = await fresh({ viewport: { width: w, height: 812 }, hasTouch: true }, "/tools/rrule-builder");
    const rec = ((out["TOOL-44"] ??= {})[w] = {});
    const controls = tool.locator(":scope > section").first();
    rec.weekly = await controls.evaluate(ellipsised);
    rec.weekdayLabels = await tool.locator("[data-slot=toggle]").evaluateAll((els) => els.map((el) => el.innerText).join(" "));
    await tool.getByRole("radio", { name: "Month", exact: true }).click();
    await tool.getByRole("radio", { name: "Weekday", exact: true }).click();
    await tool.getByRole("radio", { name: "On date", exact: true }).click();
    rec.monthly = await controls.evaluate(ellipsised);
    rec.page = (await page.evaluate(overflowInfo)).overflow;
    if (w === 320) await tool.screenshot({ path: path.join(OUT, "probe-44-builder-controls--light-320.png") });
    await ctx.close();
  }

  // TOOL-45: a finger scrubs the column and each row states its hour; TOOL-49: the bands differ in lightness and shape
  {
    const { ctx, page, tool } = await fresh(phone, "/tools/timezones");
    await page.getByText("your day, hour by hour").waitFor({ timeout: 30_000 });
    const strip = tool.locator("[data-strip]").nth(1);
    const box = await strip.boundingBox();
    const touch = (type, col) =>
      strip.evaluate(
        (el, [type, x, y]) => el.firstElementChild.dispatchEvent(new PointerEvent(type, { pointerType: "touch", clientX: x, clientY: y, bubbles: true, isPrimary: true, pressure: 0.5 })),
        [type, box.x + (box.width / 24) * (col + 0.5), box.y + box.height / 2],
      );
    const read = async () => ({
      heading: await tool.locator("section").nth(1).locator("h2").first().textContent(),
      rowTimes: await tool.getByRole("rowheader").evaluateAll((els) => els.map((el) => el.querySelector(".font-mono.text-xs")?.textContent)),
      ruler: await tool.locator("[aria-hidden] .font-semibold").allTextContents(),
    });
    const rec = (out["TOOL-45"] = { atRest: await read() });
    await touch("pointerdown", 4);
    rec.down4 = await read();
    for (const col of [5, 9, 14]) await touch("pointermove", col);
    rec.dragged14 = await read();
    await touch("pointerup", 14);
    rec.afterLift = await read();
    rec.touchAction = await strip.evaluate((el) => getComputedStyle(el).touchAction);
    await tool.screenshot({ path: path.join(OUT, "probe-45-tz-scrubbed--light-375.png") });
    await ctx.close();
  }
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ ...wide, timezoneId: TZ, colorScheme: scheme });
    await ctx.addInitScript((s) => { try { localStorage.setItem("kloq-scheme", s); } catch {} }, scheme);
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date(FIXED_NOW));
    await open(page, "/tools/timezones");
    await page.getByText("your day, hour by hour").waitFor({ timeout: 30_000 });
    (out["TOOL-49"] ??= {})[scheme] = await toolRoot(page).evaluate((root) => {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const g = c.getContext("2d", { willReadFrequently: true });
      const lum = (color) => {
        g.fillStyle = "#fff"; g.fillRect(0, 0, 1, 1); g.fillStyle = color; g.fillRect(0, 0, 1, 1);
        const [r, gr, b] = [...g.getImageData(0, 0, 1, 1).data].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
      };
      const of = (name) => [...root.querySelectorAll("[role=gridcell]")].find((el) => el.getAttribute("aria-label").includes(name));
      const work = getComputedStyle(of("working hours"));
      const fringe = getComputedStyle(of("awake"));
      const [hi, lo] = [lum(work.backgroundColor), lum(fringe.backgroundColor)].sort((a, b) => b - a);
      return { ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, workTopRule: work.borderTopWidth, fringeTopRule: fringe.borderTopWidth };
    });
    await ctx.close();
  }

  // TOOL-46: the readout names every city in full between 640 and 700
  for (const w of [640, 660, 700, 768]) {
    const { ctx, tool } = await fresh({ viewport: { width: w, height: 900 } }, "/tools/timezones");
    (out["TOOL-46"] ??= {})[w] = await tool.locator("ul").evaluate(ellipsised);
    await ctx.close();
  }

  // TOOL-43, TOOL-40 (picker), TOOL-47, TOOL-48
  {
    const { ctx, page, tool } = await fresh(wide, "/tools/timezones");
    await page.getByText("your day, hour by hour").waitFor({ timeout: 30_000 });
    const picker = tool.getByLabel("Add a time zone");
    out["TOOL-43"].picker = await picker.evaluate((el) => {
      const wrap = el.closest("[data-slot=combobox-input-group]").getBoundingClientRect();
      return { wrapper: Math.round(wrap.width), input: Math.round(el.closest("[data-slot=input-control]").getBoundingClientRect().width) };
    });
    out["TOOL-43"].legendIn = await tool.evaluate((root) => [...root.querySelectorAll(":scope > section")].findIndex((s) => s.textContent.includes("asleep")));
    await picker.fill("berlin");
    await page.getByRole("option").first().waitFor();
    out["TOOL-40"].pickerTakenZone = await page.getByRole("option").evaluateAll((els) => els.map((el) => `${el.textContent.trim()} [disabled=${el.getAttribute("aria-disabled")}]`));
    await picker.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - window.innerHeight / 3));
    await page.screenshot({ path: path.join(OUT, "probe-40-tz-picker-taken-zone--light-1440.png") });
    await picker.fill("");
    await page.keyboard.press("Escape");

    const t48 = (out["TOOL-48"] = {});
    t48.nowCell = await tool.locator("[role=gridcell][aria-current=time]").first().getAttribute("aria-label");
    t48.overlapCell = await tool.locator('[role=gridcell][aria-label*="everyone at work"]').first().getAttribute("aria-label");
    t48.plainCell = await tool.getByRole("row").first().getByRole("gridcell").first().getAttribute("aria-label");
    t48.live = await tool.evaluate((root) => [...root.querySelectorAll("[aria-live],[role=status]")].map((el) => `${el.getAttribute("role") ?? el.getAttribute("aria-live")}: ${el.textContent.trim().slice(0, 60)}`));

    const t47 = (out["TOOL-47"] = {});
    const removes = tool.getByRole("button", { name: /^Remove / });
    const focusName = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
    await page.keyboard.press("Tab");
    await removes.first().focus();
    t47.before = await focusName();
    await page.keyboard.press("Enter");
    t47.afterFirst = await focusName();
    for (let i = 0; i < 6 && (await removes.count()) > 0; i++) await page.keyboard.press("Enter");
    t47.afterLast = await focusName();
    await ctx.close();
  }
}

// With no screenshot CSS in the way: every Reveal that is fully in view has finished (opacity 1),
// with motion allowed and with it reduced.
async function revealProbe(browser) {
  const out = (report.probes.reveal = {});
  for (const reducedMotion of ["no-preference", "reduce"]) {
    for (const w of [375, 1440]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion, timezoneId: TZ });
      for (const s of SURFACES.filter((x) => x.id !== "shell")) {
        const page = await ctx.newPage();
        await goto(page, s.path);
        await hydrated(page).catch(() => {});
        const stuck = [];
        const count = await page.locator(".landing-reveal").count();
        for (let i = 0; i < count; i++) {
          const el = page.locator(".landing-reveal").nth(i);
          await el.evaluate((node) => {
            const r = node.getBoundingClientRect();
            window.scrollTo(0, r.top + window.scrollY - Math.max(80, (window.innerHeight - r.height) / 2));
          });
          await page.waitForTimeout(450);
          const state = await el.evaluate((node) => {
            const r = node.getBoundingClientRect();
            return { opacity: Number(getComputedStyle(node).opacity), inView: r.top >= 0 && r.bottom <= window.innerHeight, text: node.textContent.trim().slice(0, 30) };
          });
          if (state.inView && state.opacity < 1) stuck.push(`${state.text} (${state.opacity})`);
        }
        out[`${s.id}-${reducedMotion}-${w}`] = { reveals: count, stuck };
        await page.close();
      }
      await ctx.close();
    }
  }
}

const browser = await chromium.launch();
const combos = [];
for (const scheme of SCHEMES) for (const vp of VIEWPORTS) combos.push([scheme, vp, false]);
if (!WIDTHS && SCHEMES.includes("light")) for (const vp of VIEWPORTS.filter((v) => v.w === 375 || v.w === 1440)) combos.push(["light", vp, true]);

const started = Date.now();
const probesOnly = process.env.PROBES === "only" || process.env.PROBES === "findings";
let next = probesOnly ? combos.length : 0;
if (probesOnly) Object.assign(report, JSON.parse(fs.readFileSync(path.join(OUT, "_report.json"), "utf8")), { failures: [] });
await Promise.all(
  Array.from({ length: Math.min(POOL, combos.length) }, async () => {
    while (next < combos.length) {
      const [scheme, vp, reduced] = combos[next++];
      await runCombo(browser, scheme, vp, reduced);
      console.log(`done ${scheme} ${vp.w}${reduced ? " reduced" : ""}`);
    }
  }),
);
const writeReport = () => fs.writeFileSync(path.join(OUT, "_report.json"), JSON.stringify(report, null, 2));
writeReport();

// each probe gets a deadline and its own line in the log, and the report is saved after every one
async function step(name, fn, minutes) {
  console.log(`probe ${name} …`);
  let timer;
  try {
    await Promise.race([
      fn(browser),
      new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`timed out after ${minutes} min`)), minutes * 60_000); }),
    ]);
  } catch (e) {
    report.failures.push(`${name}: ${String(e.message).split("\n").slice(0, 2).join(" ")}`);
  }
  clearTimeout(timer);
  writeReport();
  console.log(`probe ${name} done`);
}

if (PROBES && !ONLY) {
  if (process.env.PROBES !== "findings") {
    await step("runtime", probes, 8);
    await step("clip", clipProbe, 5);
  }
  await step("reveal", revealProbe, 8);
  await step("findings", findingProbes, 10);
}
await Promise.race([browser.close(), new Promise((done) => setTimeout(done, 15_000))]);

report.seconds = Math.round((Date.now() - started) / 1000);
report.pngs = fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).length;
fs.writeFileSync(path.join(OUT, "_report.json"), JSON.stringify(report, null, 2));

const overflowing = Object.entries(report.pages).filter(([, r]) => r.overflow?.overflow || r.overflowAfter?.overflow).map(([k]) => k);
const noisy = Object.entries(report.pages).filter(([, r]) => r.console.length || r.pageErrors.length).map(([k, r]) => `${k} (${r.console.length + r.pageErrors.length})`);
console.log(`shots: ${report.shots}  pngs on disk: ${report.pngs}  seconds: ${report.seconds}`);
console.log(`overflow: ${overflowing.join(", ") || "none"}`);
console.log(`console errors: ${noisy.join(", ") || "none"}`);
const clippedPages = Object.entries(report.pages).filter(([, r]) => r.clipped || r.overflowAt).map(([k, r]) => `${k} (${Object.keys({ ...r.clipped, ...r.overflowAt }).join(",")})`);
console.log(`clipped or overflowing in a state: ${clippedPages.join(", ") || "none"}`);
console.log(`failures: ${report.failures.join(" | ") || "none"}`);
process.exit(0);
