// Round-2 independent re-audit probe for docs-examples.
//
//   MODE=sweep|gallery|cards|interact|toolbars|keys|shift|sources|fonts|trap node screenshots/audit/_scripts/verify-docs-examples.mjs
//   optional: ONLY=slug,slug  WIDTHS=320,375,768,1440  SCHEMES=light,dark  REDUCED=1 (interact only)
//   Motion is ALLOWED by default (no reducedMotion on the context); REDUCED=1 emulates prefers-reduced-motion.
//   Each mode merges its results into verify-metrics-<mode>.json.
//
// Writes verify-* files only, under screenshots/audit/round-2/docs-examples/.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-2/docs-examples");
const MODE = process.env.MODE ?? "sweep";
const ONLY = process.env.ONLY?.split(",");
const WIDTHS = (process.env.WIDTHS ?? "320,375,768,1024,1440").split(",").map(Number);
const SCHEMES = (process.env.SCHEMES ?? "light").split(",");
const HEIGHTS = { 320: 720, 375: 812, 768: 1024, 1024: 800, 1440: 900 };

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
  const file = path.join(OUT, `verify-metrics-${MODE}.json`);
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
    ...extra,
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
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
  // the server HTML already holds a calendar; wait until React owns it, or clicks land on dead markup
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

/** Geometry census of one example frame, run in the page. */
const census = (sel) => {
  const frame = document.querySelector(sel);
  if (!frame) return null;
  const fr = frame.getBoundingClientRect();
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const name = (el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 48);
  const tagOf = (el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-slot") ? `[${el.getAttribute("data-slot")}]` : ""}`;
  // the rectangle an element is actually visible through: intersect every clipping ancestor up to the frame
  const clipRect = (el) => {
    let l = -1e9,
      t = -1e9,
      r = 1e9,
      b = 1e9;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      const cx = s.overflowX !== "visible";
      const cy = s.overflowY !== "visible";
      if (cx || cy) {
        const pr = p.getBoundingClientRect();
        if (cx) {
          l = Math.max(l, pr.left);
          r = Math.min(r, pr.right);
        }
        if (cy) {
          t = Math.max(t, pr.top);
          b = Math.min(b, pr.bottom);
        }
      }
      if (p === frame) break;
    }
    return { l, t, r, b };
  };
  // scrollers the user can pan are not clipping (the calendar body, timeline, code)
  const scrollable = (el) => {
    for (let p = el.parentElement; p && p !== frame; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
      if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return true;
    }
    return false;
  };
  const controlSel =
    "button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=switch],[role=checkbox],[role=slider],[role=combobox],[role=tab],[role=radio]";
  const controls = [...frame.querySelectorAll(controlSel)].filter(vis);
  const outside = (el) => el.closest("[data-cal-scroll],[data-cal-canvas],[data-slot=timeline]");
  const clippedControls = [];
  const small = [];
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    const c = clipRect(el);
    const cutX = Math.max(c.l - r.left, r.right - c.r, 0);
    const pastFrame = Math.max(fr.left - r.left, r.right - fr.right, 0);
    if ((cutX > 1 && !scrollable(el)) || pastFrame > 1)
      clippedControls.push({ el: tagOf(el), name: name(el), cutX: Math.round(cutX), pastFrame: Math.round(pastFrame), inCal: !!outside(el) });
    if (!outside(el) && (r.width < 24 || r.height < 24) && el.tagName !== "INPUT")
      small.push({ el: tagOf(el), name: name(el), w: Math.round(r.width), h: Math.round(r.height) });
  }
  // any visible leaf that crosses the frame edge
  const pastEdge = [...frame.querySelectorAll("*")]
    .filter((el) => vis(el) && !scrollable(el))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.right > fr.right + 1 || r.left < fr.left - 1;
    })
    .slice(0, 10)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { el: tagOf(el), text: name(el), by: Math.round(Math.max(r.right - fr.right, fr.left - r.left)) };
    });
  // text cut by its own box (ellipsis / hidden), outside pannable scrollers
  const truncated = [...frame.querySelectorAll("*")]
    .filter((el) => vis(el) && el.childElementCount === 0 && (el.textContent ?? "").trim().length > 0)
    .filter((el) => {
      const s = getComputedStyle(el);
      return el.scrollWidth > el.clientWidth + 1 && (s.overflowX !== "visible" || s.textOverflow === "ellipsis");
    })
    .map((el) => ({
      text: name(el),
      shown: el.clientWidth,
      needs: el.scrollWidth,
      inEvent: !!el.closest("[data-cal-event]"),
      inCal: !!el.closest("[data-kloq-root]") && !!outside(el),
    }));
  // event blocks: how much of the title is legible
  const blocks = [...frame.querySelectorAll("[data-cal-event]")].filter(vis).map((el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), label: (el.getAttribute("aria-label") ?? "").slice(0, 30) };
  });
  // day header cells vs body columns (EX-20 header/column mismatch)
  const heads = [...frame.querySelectorAll("[data-cal-day-header] > *, [data-cal-day-header]")].filter(vis).map((el) => {
    const r = el.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.width)];
  });
  const bars = [...frame.querySelectorAll(":scope [data-kloq-root] > *")].slice(0, 0);
  const cs = getComputedStyle(frame);
  return {
    frame: { x: Math.round(fr.left), w: Math.round(fr.width), h: Math.round(fr.height) },
    controls: controls.length,
    clippedControls,
    pastEdge,
    small,
    truncated: truncated.filter((t) => !t.inEvent).slice(0, 14),
    truncatedEvents: truncated.filter((t) => t.inEvent).length,
    blocks: {
      n: blocks.length,
      minW: blocks.length ? Math.min(...blocks.map((b) => b.w)) : null,
      medianW: blocks.length ? blocks.map((b) => b.w).sort((a, b) => a - b)[Math.floor(blocks.length / 2)] : null,
    },
    heads: heads.slice(0, 10),
    doc: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
    // the scrollable grid each calendar is left with, and the box its <Kloq> was given
    grids: [...frame.querySelectorAll("[data-cal-scroll]")].map((g) => Math.round(g.getBoundingClientRect().height)),
    kloqBoxes: [...frame.querySelectorAll("[data-kloq-root]")].map((g) => Math.round(g.getBoundingClientRect().height)),
    radius: cs.borderTopLeftRadius,
    bars: bars.length,
  };
};

/** The frame header and each Bar: box metrics that should be identical across the 17. */
const chrome = (sel) => {
  const frame = document.querySelector(sel);
  if (!frame) return null;
  const px = (v) => Math.round(parseFloat(v) * 10) / 10;
  const head = frame.querySelector(":scope > div > div, :scope > div");
  const header = frame.querySelector("[role=tablist]")?.closest("div.flex.flex-wrap");
  const hr = header?.getBoundingClientRect();
  const restart = frame.querySelector('button[aria-label="Restart preview"]');
  const rr = restart?.getBoundingClientRect();
  const tabs = [...frame.querySelectorAll("[role=tab]")].map((t) => {
    const r = t.getBoundingClientRect();
    return { t: t.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), fs: getComputedStyle(t).fontSize, ff: getComputedStyle(t).fontFamily.split(",")[0] };
  });
  const resetButtons = [...frame.querySelectorAll("button")]
    .filter((b) => /reset|restart/i.test((b.getAttribute("aria-label") ?? "") + b.textContent))
    .map((b) => ({ name: (b.getAttribute("aria-label") ?? b.textContent).trim(), text: b.textContent.trim(), y: Math.round(b.getBoundingClientRect().top - frame.getBoundingClientRect().top) }));
  const bars = [...frame.querySelectorAll("div")]
    .filter((d) => /\bpy-2\.5\b/.test(d.className) && /\bfont-mono\b/.test(d.className) && /\bflex-wrap\b/.test(d.className) && /\bshrink-0\b/.test(d.className))
    .map((d) => {
      const s = getComputedStyle(d);
      const r = d.getBoundingClientRect();
      return {
        h: Math.round(r.height),
        py: `${px(s.paddingTop)}/${px(s.paddingBottom)}`,
        px: `${px(s.paddingLeft)}/${px(s.paddingRight)}`,
        fs: s.fontSize,
        border: `${s.borderTopWidth}/${s.borderBottomWidth}`,
        role: d.getAttribute("role"),
        text: d.textContent.trim().replace(/\s+/g, " ").slice(0, 50),
      };
    });
  const toolbar = [...frame.querySelectorAll("[data-kloq-root] header")].map((d) => {
    const s = getComputedStyle(d);
    const r = d.getBoundingClientRect();
    return { h: Math.round(r.height), py: `${px(s.paddingTop)}/${px(s.paddingBottom)}`, px: `${px(s.paddingLeft)}/${px(s.paddingRight)}` };
  });
  const buttons = [...frame.querySelectorAll("button,[role=radio],[role=combobox]")]
    .filter((b) => !b.closest("[data-cal-scroll],[data-cal-canvas],[data-slot=timeline],[role=tablist]") && b.getBoundingClientRect().width > 0)
    .map((b) => {
      const s = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      return {
        name: (b.getAttribute("aria-label") ?? b.textContent).trim().slice(0, 28),
        slot: b.getAttribute("data-slot"),
        h: Math.round(r.height),
        w: Math.round(r.width),
        fs: s.fontSize,
        ff: s.fontFamily.split(",")[0].replace(/"/g, "").slice(0, 18),
        rad: s.borderTopLeftRadius,
        inKloq: !!b.closest("[data-kloq-root]"),
      };
    });
  const labels = [...frame.querySelectorAll("label,[data-slot=label]")].map((l) => {
    const s = getComputedStyle(l);
    return { t: l.textContent.trim().slice(0, 24), fs: s.fontSize, ff: s.fontFamily.split(",")[0].replace(/"/g, "").slice(0, 18), fw: s.fontWeight, color: s.color };
  });
  const navGlyphs = [...frame.querySelectorAll('button[aria-label="Previous"],button[aria-label="Next"],button[aria-label^="Previous"],button[aria-label^="Next"]')].map((b) => ({
    name: b.getAttribute("aria-label"),
    svg: b.querySelector("svg")?.getAttribute("class")?.split(" ").find((c) => c.startsWith("lucide-")) ?? (b.querySelector("svg") ? "svg" : b.textContent.trim()),
    w: Math.round(b.getBoundingClientRect().width),
    h: Math.round(b.getBoundingClientRect().height),
  }));
  const footer = [...frame.querySelectorAll("p")].find((p) => p.textContent.trim().startsWith("uses"));
  return {
    header: hr ? { h: Math.round(hr.height), y: Math.round(hr.top - frame.getBoundingClientRect().top) } : null,
    restart: rr ? { w: Math.round(rr.width), h: Math.round(rr.height) } : null,
    tabs,
    resetButtons,
    bars,
    toolbar,
    buttons,
    labels,
    navGlyphs,
    usesFooter: footer ? { h: Math.round(footer.getBoundingClientRect().height), afterPanel: true } : null,
    _head: !!head,
  };
};

// ───────────────────────────────────────────────────────────────── sweep
async function sweep(browser) {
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
        await page.waitForTimeout(900);
        const sel = `[data-example="${slug}"]`;
        const c = await page.evaluate(census, sel);
        const ch = await page.evaluate(chrome, sel);
        record(`${slug}|${scheme}|${w}`, { mounted, ...c, chrome: ch, errors: [...new Set(errors)] });
        await shoot(page, page.locator(sel), `verify-${num(slug)}-${slug}-default--${scheme}-${w}`, w);
        flush();
      }
      // the two inline demos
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
        await page.waitForTimeout(1200);
        await page.evaluate((q) => document.querySelector(q)?.setAttribute("data-verify-frame", ""), fsel);
        const c = await page.evaluate(census, "[data-verify-frame]");
        record(`${name}|${scheme}|${w}`, { ...c, errors: [...new Set(errors)] });
        await shoot(page, frame, `verify-${n}-${name}-default--${scheme}-${w}`, w);
        flush();
      }
      await ctx.close();
    }
}

// ───────────────────────────────────────────────────────────────── gallery
async function gallery(browser) {
  for (const scheme of ["light", "dark"])
    for (const w of [375, 768, 1440]) {
      const ctx = await context(browser, scheme, w);
      const page = await ctx.newPage();
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
      await open(page, "/docs/examples", scheme);
      const urlBefore = page.url();
      const live = () =>
        page.evaluate(() => ({
          roots: document.querySelectorAll("main [data-kloq-root], article [data-kloq-root]").length,
          allRoots: document.querySelectorAll("[data-kloq-root]").length,
          canvases: document.querySelectorAll("[data-cal-canvas],[data-cal-scroll],[data-slot=timeline],[data-cal-event]").length,
          inert: document.querySelectorAll("main [inert]").length,
        }));
      const atTop = await live();
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      let peak = atTop;
      for (let y = 0; y < height; y += (HEIGHTS[w] ?? 900) * 0.7) {
        await page.evaluate((to) => window.scrollTo(0, to), y);
        await page.waitForTimeout(300);
        const now = await live();
        if (now.canvases > peak.canvases || now.roots > peak.roots) peak = now;
      }
      await page.waitForTimeout(800);
      const urlAfter = page.url();
      const storage = await page.evaluate(() => ({ session: Object.keys(sessionStorage), local: Object.keys(localStorage) }));
      await page.evaluate(() => window.scrollTo(0, 0));
      const cards = await page.evaluate(() => {
        const out = [];
        for (const a of document.querySelectorAll("li a[href^='/docs/examples/']")) {
          const li = a.closest("li");
          const thumb = li.querySelector(".h-44");
          const r = li.getBoundingClientRect();
          const tr = thumb?.getBoundingClientRect();
          // anything drawn in the thumb that crosses its right or bottom edge is cut by overflow-hidden
          const cut = thumb
            ? [...thumb.querySelectorAll("*")].filter((el) => {
                const e = el.getBoundingClientRect();
                return e.width > 0 && (e.right > tr.right + 1 || e.bottom > tr.bottom + 1);
              }).length
            : null;
          const texts = thumb ? [...thumb.querySelectorAll("*")].filter((el) => el.childElementCount === 0 && el.textContent.trim()).map((el) => ({ t: el.textContent.trim().slice(0, 30), cut: el.scrollWidth > el.clientWidth + 1 })) : [];
          out.push({
            slug: a.getAttribute("href").split("/").pop(),
            x: Math.round(r.left),
            y: Math.round(r.top + scrollY),
            w: Math.round(r.width),
            h: Math.round(r.height),
            thumb: tr ? { w: Math.round(tr.width), h: Math.round(tr.height) } : null,
            nodes: thumb ? thumb.querySelectorAll("*").length : 0,
            sig: thumb ? thumb.innerHTML.length + ":" + thumb.innerHTML.replace(/[^a-z]/g, "").slice(0, 4000).split("").reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) : null,
            cut,
            texts: texts.slice(0, 8),
            chips: li.querySelectorAll("[class*=font-mono]").length,
          });
        }
        return out;
      });
      await page.screenshot({ path: path.join(OUT, `verify-01-gallery-full--${scheme}-${w}.png`), fullPage: true });
      // keyboard: Tab to the first card link
      let focus = null;
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab");
        const hit = await page.evaluate(() => {
          const a = document.activeElement;
          if (!a?.matches?.("li a[href^='/docs/examples/']")) return null;
          const card = a.closest("li").firstElementChild;
          const s = getComputedStyle(card);
          return { href: a.getAttribute("href"), ring: s.boxShadow.slice(0, 120), outline: `${getComputedStyle(a).outlineStyle} ${getComputedStyle(a).outlineWidth}`, tabs: 0 };
        });
        if (hit) {
          focus = { ...hit, tabs: i + 1 };
          break;
        }
      }
      if (focus) {
        const card = page.locator(`li:has(a[href="${focus.href}"])`).first();
        await card.screenshot({ path: path.join(OUT, `verify-01-gallery-card-kbd-focus--${scheme}-${w}.png`) }).catch(() => {});
      }
      record(`gallery|${scheme}|${w}`, {
        urlBefore,
        urlAfter,
        urlMutated: urlBefore !== urlAfter,
        atTop,
        peak,
        storage,
        cards: cards.length,
        uniqueThumbs: new Set(cards.map((c) => c.sig)).size,
        cardRows: cards.map((c) => `${c.slug}:${c.x},${c.y} ${c.w}x${c.h} thumb ${c.thumb?.w}x${c.thumb?.h} nodes ${c.nodes} cut ${c.cut}`),
        thumbTextCut: cards.flatMap((c) => c.texts.filter((t) => t.cut).map((t) => `${c.slug}: ${t.t}`)),
        focus,
        doc: await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })),
        errors: [...new Set(errors)],
      });
      flush();
      await ctx.close();
    }
}

// ───────────────────────────────────────────────────────────────── interact
const focusInfo = () => {
  const a = document.activeElement;
  if (!a || a === document.body) return { tag: "body", name: "", inDialog: false, inFrame: false };
  const s = getComputedStyle(a);
  return {
    tag: a.tagName.toLowerCase(),
    slot: a.getAttribute("data-slot"),
    name: (a.getAttribute("aria-label") ?? a.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50),
    inDialog: !!a.closest("[role=dialog]"),
    inFrame: !!a.closest("[data-example]"),
    ring: s.boxShadow === "none" ? "none" : s.boxShadow.slice(0, 80),
    outline: `${s.outlineStyle} ${s.outlineWidth}`,
  };
};

async function freeSlot(page, sel) {
  return page.evaluate((s) => {
    const f = document.querySelector(s);
    const canvas = f.querySelector("[data-cal-canvas]");
    const scroll = f.querySelector("[data-cal-scroll]").getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    const blocked = [...f.querySelectorAll("[data-cal-blocked],[data-kloq-unavailable]")].map((b) => b.getBoundingClientRect());
    for (let col = 2; col >= 0; col--) {
      const x = c.left + (c.width / 3) * (col + 0.5);
      for (let y = Math.max(c.top, scroll.top) + 30; y < Math.min(c.bottom, scroll.bottom) - 60; y += 12) {
        const hit = blocked.some((b) => x >= b.left && x <= b.right && y + 44 >= b.top && y - 6 <= b.bottom);
        if (!hit) return { x, y };
      }
    }
    return null;
  }, sel);
}

const center = async (frame) => {
  await frame.evaluate((el) => el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight - 140 ? "start" : "center" }));
  await frame.evaluate((el) => {
    if (el.getBoundingClientRect().top < 80) scrollBy(0, el.getBoundingClientRect().top - 80);
  });
  await frame.page().waitForTimeout(150);
};

const SCENARIOS = {
  "booking-page": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const pt = await freeSlot(page, sel);
    await page.mouse.click(pt.x, pt.y);
    await frame.locator("input[name=name]").waitFor({ timeout: 5000 });
    out.afterPick = await page.evaluate((s) => {
      const f = document.querySelector(s);
      const cal = f.querySelector("[data-kloq-root]").getBoundingClientRect();
      const scroll = f.querySelector("[data-cal-scroll]").getBoundingClientRect();
      const aside = f.querySelector("aside").getBoundingClientRect();
      return { frameH: Math.round(f.getBoundingClientRect().height), calH: Math.round(cal.height), gridH: Math.round(scroll.height), asideH: Math.round(aside.height), asideW: Math.round(aside.width) };
    }, sel);
    await snap("slot-picked");
    // empty submit
    await frame.getByRole("button", { name: "Confirm" }).click();
    await page.waitForTimeout(400);
    out.emptySubmit = await page.evaluate((s) => {
      const f = document.querySelector(s);
      const name = f.querySelector("input[name=name]");
      const email = f.querySelector("input[name=email]");
      const vis = (el) => el && el.getBoundingClientRect().height > 0;
      return {
        formStillThere: !!name,
        nameMissing: name?.validity.valueMissing,
        focused: document.activeElement?.getAttribute("name"),
        ariaInvalid: [name?.getAttribute("aria-invalid"), email?.getAttribute("aria-invalid")],
        fieldInvalid: [...f.querySelectorAll("[data-slot=field]")].map((x) => x.hasAttribute("data-invalid")),
        errorNodes: [...f.querySelectorAll("[data-slot=field-error],[role=alert]")].filter(vis).map((e) => e.textContent.trim()),
        describedBy: [name?.getAttribute("aria-describedby"), email?.getAttribute("aria-describedby")],
        nameBorder: getComputedStyle(name.parentElement).borderColor,
        labelsFor: [...f.querySelectorAll("form label")].map((l) => ({ t: l.textContent, for: l.htmlFor, matches: !!l.htmlFor && !!document.getElementById(l.htmlFor) })),
        confirmed: /confirmed/.test(f.querySelector("aside").textContent),
      };
    }, sel);
    await snap("empty-submit");
    // invalid email
    await frame.locator("input[name=name]").fill("Ada Lovelace");
    await frame.locator("input[name=email]").fill("not-an-email");
    await frame.getByRole("button", { name: "Confirm" }).click();
    await page.waitForTimeout(400);
    out.badEmail = await page.evaluate((s) => {
      const f = document.querySelector(s);
      const email = f.querySelector("input[name=email]");
      return {
        formStillThere: !!email,
        typeMismatch: email?.validity.typeMismatch,
        ariaInvalid: email?.getAttribute("aria-invalid"),
        errorNodes: [...f.querySelectorAll("[data-slot=field-error],[role=alert]")].map((e) => e.textContent.trim()),
        emailBorder: email ? getComputedStyle(email.parentElement).borderColor : null,
        values: [f.querySelector("input[name=name]")?.value, email?.value],
      };
    }, sel);
    await snap("bad-email");
    // cancel with an invalid form must still cancel
    await frame.getByRole("button", { name: "Cancel" }).click();
    await page.waitForTimeout(300);
    out.cancelWorks = (await frame.locator("input[name=name]").count()) === 0;
    const pt2 = await freeSlot(page, sel);
    await page.mouse.click(pt2.x, pt2.y);
    await frame.locator("input[name=name]").waitFor({ timeout: 5000 });
    await frame.locator("input[name=name]").fill("Ada Lovelace");
    await frame.locator("input[name=email]").fill("ada@example.com");
    await frame.locator("input[name=email]").press("Enter");
    await page.waitForTimeout(500);
    out.confirmedByEnter = /confirmed/.test(await frame.locator("aside").innerText());
    out.asideText = (await frame.locator("aside").innerText()).replace(/\n+/g, " | ");
    await snap("confirmed");
  },

  "conference-agenda": async ({ page, frame, sel, out, snap, w }) => {
    await center(frame);
    const first = frame.locator("[data-cal-event]").first();
    const before = await page.evaluate(() => ({ y: scrollY, cw: document.documentElement.clientWidth }));
    await first.click();
    await page.waitForTimeout(600);
    const dialog = page.locator("[role=dialog]");
    out.open = await page.evaluate(() => {
      const d = document.querySelector("[role=dialog]");
      if (!d) return null;
      const r = d.getBoundingClientRect();
      const b = document.querySelector("[data-slot=sheet-backdrop]");
      return {
        modal: d.getAttribute("aria-modal"),
        labelled: !!d.getAttribute("aria-labelledby") && !!document.getElementById(d.getAttribute("aria-labelledby")),
        described: !!d.getAttribute("aria-describedby"),
        title: document.getElementById(d.getAttribute("aria-labelledby") ?? "")?.textContent,
        rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        vw: innerWidth,
        backdrop: b ? getComputedStyle(b).backgroundColor : null,
        insideFrame: !!d.closest("[data-example]"),
        portalParent: d.parentElement?.parentElement?.parentElement?.tagName,
        htmlOverflow: getComputedStyle(document.documentElement).overflow,
        bodyOverflow: getComputedStyle(document.body).overflow,
        inertSiblings: [...document.body.children].filter((c) => c.hasAttribute("inert") || c.getAttribute("aria-hidden") === "true").length,
        y: scrollY,
        cw: document.documentElement.clientWidth,
      };
    });
    out.before = before;
    out.focusOnOpen = await page.evaluate(focusInfo);
    await page.screenshot({ path: path.join(OUT, `verify-06-conference-agenda-sheet-page--light-${w}.png`) });
    const trail = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      trail.push(await page.evaluate(focusInfo));
    }
    out.tabTrail = trail.map((t) => `${t.inDialog ? "in" : "OUT"}:${t.tag}:${t.name.slice(0, 20)}`);
    // can the page behind scroll while the sheet is open?
    await page.mouse.move(40, 300);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(300);
    out.scrolledBehind = (await page.evaluate(() => scrollY)) - out.open.y;
    await page.keyboard.press("Escape");
    const gone = [];
    for (const ms of [30, 120, 300]) {
      await page.waitForTimeout(ms === 30 ? 30 : ms - gone.length * 0);
      gone.push([ms, await dialog.count()]);
    }
    out.exit = gone;
    await page.waitForTimeout(300);
    out.focusAfterEscape = await page.evaluate(focusInfo);
    out.scrollAfterClose = await page.evaluate(() => scrollY);
    // keyboard open
    await first.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    out.keyboardOpens = (await dialog.count()) > 0;
    if (out.keyboardOpens) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      out.focusAfterKeyboardClose = await page.evaluate(focusInfo);
    }
    // timetable
    await frame.getByRole("radio", { name: "Timetable" }).click();
    await page.waitForTimeout(700);
    await snap("timetable");
    const block = frame.locator("[data-cal-canvas] [data-cal-event]").first();
    await block.click();
    await page.waitForTimeout(600);
    out.timetableSheet = (await dialog.count()) > 0;
    out.selectedWhileOpen = await page.evaluate((s) => {
      const d = document.querySelector("[role=dialog]")?.getBoundingClientRect();
      return [...document.querySelectorAll(`${s} [data-cal-event]`)]
        .filter((e) => e.hasAttribute("data-selected") || e.getAttribute("aria-pressed") === "true")
        .map((e) => {
          const r = e.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { z: getComputedStyle(e).zIndex, overlapsSheet: d ? r.right > d.left && r.left < d.right : false, topmostIsBlock: !!top?.closest("[data-cal-event]"), topmost: top?.getAttribute("data-slot") ?? top?.tagName };
        });
    }, sel);
    await page.screenshot({ path: path.join(OUT, `verify-06-conference-agenda-timetable-sheet-page--light-${w}.png`) });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    out.selectedAfterClose = await page.evaluate((s) => [...document.querySelectorAll(`${s} [data-cal-event]`)].filter((e) => e.hasAttribute("data-selected")).length, sel);
    await snap("timetable-after-close");
  },

  "custom-event-block": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    await page.waitForTimeout(400);
    out.blocks = await page.evaluate((s) => {
      return [...document.querySelectorAll(`${s} [data-cal-event]`)].map((b) => {
        const title = b.querySelector("span.truncate");
        const time = b.querySelector("[data-slot=event-time]");
        const r = b.getBoundingClientRect();
        const tr = title?.getBoundingClientRect();
        return {
          label: b.getAttribute("aria-label").slice(0, 26),
          w: Math.round(r.width),
          h: Math.round(r.height),
          compact: r.height < 42,
          titleShown: title ? Math.round(tr.width) : 0,
          titleNeeds: title ? title.scrollWidth : 0,
          timeVisible: time ? getComputedStyle(time).display !== "none" && time.getBoundingClientRect().width > 0 : false,
          timeCut: time ? time.scrollWidth > time.clientWidth + 1 : false,
        };
      });
    }, sel);
    out.animations = await page.evaluate((s) => document.getAnimations().filter((a) => a.effect?.target?.closest?.(s)).map((a) => `${a.animationName ?? a.constructor.name}:${a.playState}:${a.effect.target.tagName.toLowerCase()}.${String(a.effect.target.className?.baseVal ?? a.effect.target.className).slice(0, 40)}`), sel);
    out.reducedMotion = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
    await snap("blocks");
  },

  "ics-import-export": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const h0 = (await frame.boundingBox()).height;
    await frame.getByRole("button", { name: "Import sample feed" }).click();
    await page.waitForTimeout(700);
    out.import = await page.evaluate((s) => {
      const f = document.querySelector(s);
      const status = f.querySelector("div.font-mono[role=status]");
      const tick = [...status.querySelectorAll("span")].find((x) => x.textContent.trim() === "✓");
      const pane = f.querySelector("[data-code-pane]");
      const pr = pane?.getBoundingClientRect();
      const fr = f.getBoundingClientRect();
      const copy = pane?.querySelector("button");
      return {
        status: status.textContent.replace(/\s+/g, " ").trim().slice(0, 400),
        tickColor: tick ? getComputedStyle(tick).color : null,
        pane: pr ? { w: Math.round(pr.width), h: Math.round(pr.height), pastFrame: Math.round(pr.right - fr.right) } : null,
        paneBg: pane ? getComputedStyle(pane).backgroundColor : null,
        copyButton: copy ? { name: copy.getAttribute("aria-label"), w: Math.round(copy.getBoundingClientRect().width), color: getComputedStyle(copy).color } : null,
        events: f.querySelectorAll("[data-cal-event]").length,
        fileInputs: [...f.querySelectorAll("input[type=file]")].map((i) => ({ display: getComputedStyle(i).display, parentDisplay: getComputedStyle(i.parentElement).display, tabbable: i.tabIndex, aria: i.getAttribute("aria-label") })),
      };
    }, sel);
    out.frameGrowth = [Math.round(h0), Math.round((await frame.boundingBox()).height)];
    await snap("imported");
    // importing again is a no-op
    await frame.getByRole("button", { name: "Import sample feed" }).click();
    await page.waitForTimeout(400);
    out.reimport = (await frame.locator("div.font-mono[role=status]").innerText()).replace(/\s+/g, " ").slice(0, 160);
    const dl = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await frame.getByRole("button", { name: "Export visible week" }).click();
    const download = await dl;
    await page.waitForTimeout(400);
    out.export = { downloaded: download?.suggestedFilename() ?? null, status: (await frame.locator("div.font-mono[role=status]").innerText()).replace(/\s+/g, " ").slice(0, 160) };
    await snap("exported");
  },

  "server-sync": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const drag = async (dy) => {
      const target = frame.locator("[data-cal-canvas] [data-cal-event][aria-label^='Deep work']").first();
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy / 2, { steps: 5 });
      await page.mouse.move(x, y + dy, { steps: 5 });
      await page.mouse.up();
    };
    const state = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const st = f.querySelector("span[role=status]");
        const log = f.querySelector("div.font-mono[role=log]");
        const rej = [...log.querySelectorAll("span")].find((x) => /rejected/.test(x.textContent));
        return {
          status: st.textContent.trim(),
          dot: getComputedStyle(st.querySelector("span")).backgroundColor,
          syncing: f.querySelectorAll("[data-syncing]").length,
          log: [...log.querySelectorAll("p")].map((p) => p.textContent.replace(/\s+/g, " ").trim()),
          logH: Math.round(log.getBoundingClientRect().height),
          rejectedColor: rej ? getComputedStyle(rej).color : null,
        };
      }, sel);
    out.idle = await state();
    await drag(64);
    const seen = [];
    let shot = false;
    for (let i = 0; i < 30; i++) {
      const st = await state();
      const key = `${st.status}|${st.syncing}`;
      if (seen.at(-1)?.key !== key) seen.push({ t: i * 60, key, dot: st.dot });
      if (!shot && /syncing/.test(st.status)) {
        shot = true;
        out.pending = st;
        await snap("pending");
      }
      await page.waitForTimeout(60);
    }
    out.pendingTimeline = seen;
    await page.waitForTimeout(600);
    out.committed = await state();
    await frame.getByRole("switch").click();
    await page.waitForTimeout(200);
    await drag(-64);
    await page.waitForTimeout(1500);
    out.rejected = await state();
    await snap("rejected");
    // keyboard on the slider
    const slider = frame.locator("input[type=range]").first();
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    out.sliderKeyboard = await frame.locator("[data-slot=slider-value], output").first().innerText().catch(() => null);
    out.labels = await page.evaluate((s) => {
      const f = document.querySelector(s);
      const sw = f.querySelector("[role=switch]");
      const sl = f.querySelector("input[type=range]");
      return { switchName: sw.getAttribute("aria-label") ?? sw.closest("label")?.textContent.trim() ?? document.getElementById(sw.getAttribute("aria-labelledby") ?? "")?.textContent, sliderLabelledBy: sl?.getAttribute("aria-labelledby"), sliderLabel: document.getElementById(sl?.getAttribute("aria-labelledby") ?? "")?.textContent ?? sl?.getAttribute("aria-label") };
    }, sel);
  },

  "custom-persistence": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const keys = () => page.evaluate(() => Object.keys(sessionStorage).sort());
    out.keysBefore = await keys();
    const target = frame.locator("[data-cal-canvas] [data-cal-event][aria-label^='Deep work']").first();
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 30, { steps: 5 });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 64, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    out.keysAfterDrag = await keys();
    out.barText = (await frame.locator("div.font-mono.flex-wrap").first().innerText()).replace(/\s+/g, " ");
    await frame.getByRole("radio", { name: "globex" }).click();
    await page.waitForTimeout(700);
    out.barTextGlobex = (await frame.locator("div.font-mono.flex-wrap").first().innerText()).replace(/\s+/g, " ");
    await snap("globex");
    await frame.getByRole("radio", { name: "acme" }).click();
    await page.waitForTimeout(500);
    await frame.getByRole("button", { name: "Clear this tenant" }).click();
    await page.waitForTimeout(500);
    out.keysAfterClear = await keys();
    out.saveIndicator = await page.evaluate((s) => /saved|saving/i.test(document.querySelector(s).textContent), sel);
  },

  "url-state": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const read = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const bar = [...f.querySelectorAll("div.font-mono")].find((d) => /view=/.test(d.textContent));
        const span = bar?.querySelector("span");
        return { url: location.pathname + location.search, readout: span?.textContent, lines: span ? Math.round(span.getBoundingClientRect().height / parseFloat(getComputedStyle(span).lineHeight)) : null, cut: span ? span.scrollWidth > span.clientWidth + 1 : null, len: history.length };
      }, sel);
    out.initial = await read();
    await frame.locator("[data-kloq-root] header button[aria-label*='Next' i], [data-kloq-root] header button[aria-label*='next' i]").first().click();
    await page.waitForTimeout(500);
    out.afterNext = await read();
    await snap("after-next");
    await page.goBack();
    await page.waitForTimeout(600);
    out.afterBack = await read();
    await frame.getByRole("button", { name: /Copy link/ }).click();
    await page.waitForTimeout(300);
    out.copied = { clip: await page.evaluate(() => navigator.clipboard.readText()).catch((e) => String(e)), href: await page.evaluate(() => location.href), label: await frame.locator("button", { hasText: /Cop/ }).first().innerText() };
    await snap("copied");
  },

  "commands-and-keys": async ({ page, frame, sel, out, snap, w }) => {
    await center(frame);
    out.hintVisible = await page.evaluate((s) => {
      const f = document.querySelector(s);
      const st = f.querySelector("span[role=status]");
      const r = st.getBoundingClientRect();
      return { text: st.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), cut: st.scrollWidth > st.clientWidth + 1 };
    }, sel);
    // a pointer press inside the calendar scopes the keys to it
    const title = frame.locator("[data-cal-scroll]").first();
    const sb = await title.boundingBox();
    const tb = { x: sb.x + 12 - sb.width / 2, y: sb.y + 30 - sb.height / 2, width: sb.width, height: sb.height };
    await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2);
    out.clickedOn = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return `${e?.tagName.toLowerCase()}.${String(e?.className).slice(0, 50)} inKloq=${!!e?.closest("[data-example] [data-kloq-root]")}`; }, [sb.x + 12, sb.y + 30]);
    await page.keyboard.press("Meta+k");
    await page.waitForTimeout(600);
    let palette = await page.locator("[role=dialog]").count();
    if (!palette) {
      await page.keyboard.press("Control+k");
      await page.waitForTimeout(600);
      palette = await page.locator("[role=dialog]").count();
      out.neededCtrl = true;
    }
    out.paletteOpened = palette > 0;
    if (palette) {
      await page.keyboard.type("focus");
      await page.waitForTimeout(400);
      out.paletteOptions = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] [role=option]")].map((o) => o.textContent.trim().slice(0, 40)).slice(0, 8));
      out.paletteIsKloq = await page.evaluate(() => !!document.querySelector("[role=dialog]")?.closest("[data-kloq-portal], [data-kloq-root]:not(body)") || /focus block/i.test(document.querySelector("[role=dialog]")?.textContent ?? ""));
      await page.screenshot({ path: path.join(OUT, `verify-17-commands-and-keys-palette-page--light-${w}.png`) });
      await page.keyboard.press("Enter");
      await page.waitForTimeout(700);
      out.statusAfterCommand = await frame.locator("span[role=status]").first().innerText();
      await snap("command-ran");
    }
    // the checkbox by keyboard
    const cb = frame.locator("[role=checkbox]").first();
    await cb.focus();
    await page.keyboard.press("Space");
    out.checkbox = { checked: await cb.getAttribute("aria-checked"), name: await page.evaluate((s) => document.querySelector(`${s} [role=checkbox]`).closest("label")?.textContent.trim(), sel) };
    const bind = frame.getByRole("button", { name: "Bindings" });
    await bind.click();
    await page.waitForTimeout(300);
    out.bindings = await page.evaluate((s) => {
      const f = document.querySelector(s);
      const kbds = [...f.querySelectorAll("kbd")];
      return { expanded: f.querySelector("button[aria-expanded]")?.getAttribute("aria-expanded"), kbdColors: [...new Set(kbds.map((k) => getComputedStyle(k).color))], kbdFonts: [...new Set(kbds.map((k) => getComputedStyle(k).fontFamily.split(",")[0]))], brightLabels: [...f.querySelectorAll("span.text-foreground")].map((x) => x.textContent.trim().slice(0, 24)) };
    }, sel);
    await snap("bindings-open");
    // `?` opens the shortcut sheet; its customise button opens the bindings row
    await bind.click();
    await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2);
    await page.keyboard.press("Shift+?");
    await page.waitForTimeout(600);
    out.sheet = await page.evaluate(() => {
      const d = document.querySelector("[role=dialog]");
      return d ? { title: d.textContent.trim().slice(0, 40), customize: [...d.querySelectorAll("button")].map((b) => b.textContent.trim()).filter((t) => /custom/i.test(t)) } : null;
    });
    if (out.sheet) await page.screenshot({ path: path.join(OUT, `verify-17-commands-and-keys-sheet-page--light-${w}.png`) });
  },

  "quick-add-planner": async ({ page, frame, sel, out, snap }) => {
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
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.font = `${is.fontWeight} ${is.fontSize} ${is.fontFamily}`;
        ctx.letterSpacing = is.letterSpacing;
        let offset = 0;
        const spans = [...mirror.querySelectorAll("span")].map((sp) => {
          const expected = ir.left + parseFloat(is.paddingLeft) + ctx.measureText(input.value.slice(0, offset)).width - input.scrollLeft;
          const r = sp.getBoundingClientRect();
          const row = { text: sp.textContent.slice(0, 18), marked: sp.className.includes("underline"), left: Math.round(r.left * 10) / 10, expected: Math.round(expected * 10) / 10, visible: r.right > mr.left && r.left < mr.right };
          offset += sp.textContent.length;
          return row;
        });
        return {
          input: { font: `${is.fontSize} ${is.fontFamily.split(",")[0]}`, ls: is.letterSpacing, pl: is.paddingLeft, lh: is.lineHeight, h: Math.round(ir.height), left: Math.round(ir.left * 10) / 10, top: Math.round(ir.top * 10) / 10, w: Math.round(ir.width), scrollLeft: input.scrollLeft, scrollWidth: input.scrollWidth },
          mirror: { font: `${ms.fontSize} ${ms.fontFamily.split(",")[0]}`, ls: ms.letterSpacing, pl: ms.paddingLeft, lh: ms.lineHeight, h: Math.round(mr.height), left: Math.round(mr.left * 10) / 10, top: Math.round(mr.top * 10) / 10, w: Math.round(mr.width), scrollLeft: mirror.scrollLeft, scrollWidth: mirror.scrollWidth },
          marked: spans.filter((x) => x.marked),
        };
      }, sel);
    await input.click();
    await page.keyboard.type("gym tomorrow 7am for 45 mins", { delay: 5 });
    await page.waitForTimeout(250);
    out.short = await measure();
    out.readout = (await frame.locator("div.font-mono.flex-wrap").first().innerText()).replace(/\s+/g, " ");
    await snap("typed");
    await input.fill("");
    await page.keyboard.type("quarterly planning review with the whole platform team tomorrow from 2pm to 3:30pm at the office with sam@acme.com", { delay: 2 });
    await page.waitForTimeout(250);
    out.longAtEnd = await measure();
    await snap("long-at-end");
    await input.focus();
    await page.keyboard.press("Meta+ArrowLeft");
    await page.waitForTimeout(250);
    out.longAtHome = await measure();
    // a wheel pan over the field, no key involved
    const ib = await input.boundingBox();
    await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2);
    await page.mouse.wheel(180, 0);
    await page.waitForTimeout(250);
    out.afterWheel = await measure();
    await snap("long-at-home");
    // a programmatic value (phrase chip) while scrolled: nothing fires scroll / keyup / select
    await input.fill("");
    await page.waitForTimeout(150);
    out.afterClear = await measure();
    const chip = frame.locator("div.font-mono.flex-wrap button").first();
    out.chips = await frame.locator("div.font-mono.flex-wrap button").allInnerTexts();
    await chip.click();
    await page.waitForTimeout(250);
    out.afterChip = await measure();
    await snap("after-chip");
    // mouse wheel / drag-select scroll without a key
    await input.fill("quarterly planning review with the whole platform team tomorrow from 2pm to 3:30pm at the office");
    await page.waitForTimeout(200);
    out.afterFill = await measure();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    out.added = await page.evaluate((s) => {
      const st = document.querySelector(`${s} span[role=status]`);
      const tick = st?.querySelector("span");
      return st ? { text: st.textContent.trim(), tickColor: tick ? getComputedStyle(tick).color : null } : null;
    }, sel);
    await snap("added");
  },

  "linked-calendars": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const read = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const roots = [...f.querySelectorAll("[data-kloq-root]")];
        return {
          shared: f.querySelector("div.font-mono.flex-wrap")?.textContent.replace(/\s+/g, " ").trim(),
          panes: roots.map((r) => {
            const b = r.getBoundingClientRect();
            const head = r.querySelector("header");
            return { w: Math.round(b.width), h: Math.round(b.height), title: head?.textContent.replace(/\s+/g, " ").trim().slice(0, 40), titleCut: [...(head?.querySelectorAll("span") ?? [])].some((x) => x.scrollWidth > x.clientWidth + 1) };
          }),
        };
      }, sel);
    out.initial = await read();
    // a date number three cells after today
    const cell = frame.locator("[data-kloq-root]").first().locator("button", { hasText: /^1?\d$|^2\d$/ }).nth(16);
    await cell.click().catch(async () => {
      await frame.locator("[data-kloq-root]").first().locator("button").filter({ hasText: /^\d+$/ }).nth(10).click();
    });
    await page.waitForTimeout(600);
    out.afterClick = await read();
    await snap("day-picked");
  },

  "multi-timezone": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const read = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const labels = [...f.querySelectorAll("label")].map((l) => {
          const r = l.getBoundingClientRect();
          const st = getComputedStyle(l);
          return { t: l.textContent.trim().slice(0, 20), h: Math.round(r.height), lines: Math.round(r.height / parseFloat(st.lineHeight)), fs: st.fontSize };
        });
        const scroll = f.querySelector("[data-cal-scroll]");
        const canvas = f.querySelector("[data-cal-canvas]");
        return { labels, gutterW: scroll && canvas ? Math.round(canvas.getBoundingClientRect().left - scroll.getBoundingClientRect().left) : null, canvasW: canvas ? Math.round(canvas.getBoundingClientRect().width) : null, toolbar: f.querySelector("[data-kloq-root] header")?.textContent.replace(/\s+/g, " ").trim().slice(-50) };
      }, sel);
    out.initial = await read();
    await frame.locator("[role=checkbox]").nth(1).click();
    await page.waitForTimeout(400);
    out.afterUncheck = await read();
    await frame.locator("[role=combobox]").first().click();
    await page.waitForTimeout(400);
    out.selectOpen = await page.locator("[role=listbox] [role=option]").allInnerTexts();
    await snap("select-open");
    await page.locator("[role=option]", { hasText: "Tokyo" }).first().click().catch(() => {});
    await page.waitForTimeout(500);
    out.afterTokyo = await read();
    await snap("tokyo");
  },

  "team-schedule": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const read = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const fr = f.getBoundingClientRect();
        return {
          bar: f.querySelector("div.font-mono.flex-wrap")?.textContent.replace(/\s+/g, " ").trim(),
          events: f.querySelectorAll("[data-cal-event]").length,
          rows: [...f.querySelectorAll("[role=checkbox]")].map((c) => {
            const row = c.closest("label, li, div");
            const r = row.getBoundingClientRect();
            return { t: row.textContent.trim().slice(0, 22), right: Math.round(fr.right - r.right), h: Math.round(r.height) };
          }),
          headings: [...f.querySelectorAll("div.border-b.px-4.py-3 *")].filter((e) => e.childElementCount === 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 30)),
        };
      }, sel);
    out.initial = await read();
    await frame.locator("[role=checkbox]").first().click();
    await page.waitForTimeout(500);
    out.afterToggle = await read();
    await snap("calendar-hidden");
  },

  "recurring-events": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const read = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const fr = f.getBoundingClientRect();
        const bars = [...f.querySelectorAll("div.font-mono.flex-wrap")];
        const seg = f.querySelector("[role=radiogroup]");
        const sr = seg?.getBoundingClientRect();
        return {
          readout: bars[1]?.textContent.replace(/\s+/g, " ").trim(),
          readoutH: bars[1] ? Math.round(bars[1].getBoundingClientRect().height) : null,
          segW: sr ? Math.round(sr.width) : null,
          segPastFrame: sr ? Math.round(sr.right - fr.right) : null,
          radios: [...f.querySelectorAll("[role=radio]")].map((r) => `${r.textContent.trim()}:${r.getAttribute("aria-checked")}:${Math.round(r.getBoundingClientRect().width)}`),
          builder: bars[0] ? [...bars[0].children].slice(1).map((c) => ({ w: Math.round(c.getBoundingClientRect().width), right: Math.round(fr.right - c.getBoundingClientRect().right) })) : null,
          gridH: Math.round(f.querySelector("[data-cal-scroll]")?.getBoundingClientRect().height ?? 0),
        };
      }, sel);
    out.initial = await read();
    await frame.locator("[role=radio]").nth(1).click();
    await page.waitForTimeout(400);
    out.second = await read();
    await frame.locator("[role=radio]").nth(2).click();
    await page.waitForTimeout(400);
    out.third = await read();
    await snap("third-series");
  },

  "app-shell": async ({ page, frame, sel, out, snap }) => {
    await center(frame);
    const read = () =>
      page.evaluate((s) => {
        const f = document.querySelector(s);
        const side = [...f.querySelectorAll("aside button")].map((b) => {
          const st = getComputedStyle(b);
          return { t: b.textContent.trim(), bg: st.backgroundColor, current: b.getAttribute("aria-current"), pressed: b.getAttribute("data-pressed"), ariaPressed: b.getAttribute("aria-pressed") };
        });
        return {
          side,
          asideVisible: getComputedStyle(f.querySelector("aside")).display !== "none",
          radios: [...f.querySelectorAll("[role=radio]")].map((r) => `${r.textContent.trim()}:${r.getAttribute("aria-checked")}:${r.hasAttribute("disabled") || r.getAttribute("aria-disabled") === "true" ? "disabled" : "on"}`),
          title: f.querySelector("[data-kloq-root] header p")?.textContent,
          headerH: Math.round(f.querySelector("[data-kloq-root] header").getBoundingClientRect().height),
          canvasW: Math.round(f.querySelector("[data-cal-canvas]")?.getBoundingClientRect().width ?? 0),
        };
      }, sel);
    out.initial = await read();
    const month = frame.getByRole("radio", { name: "Month" });
    if (await month.isEnabled().catch(() => false)) {
      await month.click();
      await page.waitForTimeout(700);
      out.month = await read();
      await snap("month");
    }
  },
};

async function interact(browser) {
  const widths = (process.env.WIDTHS ?? "375,1440").split(",").map(Number);
  for (const w of widths) {
    for (const slug of Object.keys(SCENARIOS)) {
      if (!wants(slug)) continue;
      const ctx = await context(browser, "light", w, { acceptDownloads: true, ...(process.env.REDUCED ? { reducedMotion: "reduce" } : {}) });
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
      const out = {};
      try {
        await open(page, `/docs/examples/${slug}`, "light");
        await waitMounted(page, slug);
        await page.waitForTimeout(700);
        const sel = `[data-example="${slug}"]`;
        const frame = page.locator(sel);
        const snap = (state) => shoot(page, frame, `verify-${num(slug)}-${slug}-${state}--light-${w}`, w).catch(() => {});
        await SCENARIOS[slug]({ page, frame, sel, out, snap, w });
      } catch (e) {
        out.FAILED = String(e.message).split("\n").slice(0, 3).join(" | ").slice(0, 400);
      }
      out.errors = [...new Set(errors)];
      record(`${slug}|${w}${process.env.REDUCED ? "|reduced" : ""}`, out);
      flush();
      await ctx.close();
    }
  }
}

// ───────────────────────────────────────────────────────────────── keys
// Tab through each frame with the real keyboard and compare every stop's paint with its unfocused paint.
async function keys(browser) {
  const widths = (process.env.WIDTHS ?? "1440").split(",").map(Number);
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
        // unfocused paint of every focusable and its two nearest ancestors
        await page.evaluate((s) => {
          const f = document.querySelector(s);
          const paint = (el) => {
            const c = getComputedStyle(el);
            return `${c.boxShadow}|${c.outlineStyle}|${c.outlineWidth}|${c.borderColor}|${c.backgroundColor}`;
          };
          window.__paint = paint;
          window.__before = new Map();
          for (const el of f.querySelectorAll("a[href],button,input,select,textarea,[tabindex],[role=radio],[role=checkbox],[role=switch],[role=tab],[role=combobox],[role=slider]")) {
            const chain = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
            window.__before.set(el, chain.map(paint));
          }
        }, sel);
        // start the sequence just before the frame
        await page.evaluate((s) => {
          const f = document.querySelector(s);
          const marker = document.createElement("span");
          marker.tabIndex = -1;
          marker.id = "__start";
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
            return {
              el: `${a.tagName.toLowerCase()}${a.getAttribute("data-slot") ? `[${a.getAttribute("data-slot")}]` : ""}${a.getAttribute("role") ? `(${a.getAttribute("role")})` : ""}`,
              name: (a.getAttribute("aria-label") ?? a.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 36),
              inCal: !!a.closest("[data-cal-scroll],[data-cal-canvas],[data-slot=timeline]"),
              inKloq: !!a.closest(`${s} [data-kloq-root]`),
              size: `${Math.round(r.width)}x${Math.round(r.height)}`,
              visibleInFrame: r.width > 0 && r.right <= fr.right + 1 && r.left >= fr.left - 1,
              matchesFV: a.matches(":focus-visible"),
              indicator: outlined ? `outline ${c.outlineWidth}` : c.boxShadow !== "none" && (!was || was[0].split("|")[0] !== c.boxShadow) ? "ring" : changed ? "ancestor/paint" : "NONE",
            };
          }, sel);
          if (!stop) break;
          out.stops.push(stop);
        }
        out.count = out.stops.length;
        out.noIndicator = out.stops.filter((x) => x.indicator === "NONE");
        out.offscreen = out.stops.filter((x) => !x.visibleInFrame && !x.inCal);
      } catch (e) {
        out.FAILED = String(e.message).split("\n")[0].slice(0, 300);
      }
      record(`${slug}|${w}`, out);
      flush();
      await ctx.close();
    }
}

// ───────────────────────────────────────────────────────────────── shift
async function shift(browser) {
  const widths = (process.env.WIDTHS ?? "1440,375").split(",").map(Number);
  for (const w of widths) {
    const ctx = await context(browser, "light", w);
    await ctx.addInitScript(() => {
      window.__cls = [];
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries())
            if (!e.hadRecentInput)
              window.__cls.push({ v: e.value, t: Math.round(e.startTime), src: (e.sources ?? []).slice(0, 3).map((s) => `${s.node?.nodeName?.toLowerCase() ?? "?"}${s.node?.getAttribute?.("data-example") ? "[example]" : ""}.${String(s.node?.className ?? "").slice(0, 40)} ${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)} y${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)}`) });
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}
    });
    const page = await ctx.newPage();
    for (const slug of EXAMPLES) {
      if (!wants(slug)) continue;
      const out = {};
      try {
        // (a) hard load
        await open(page, `/docs/examples/${slug}`, "light");
        await waitMounted(page, slug);
        await page.waitForTimeout(1500);
        const sel = `[data-example="${slug}"]`;
        out.hard = await page.evaluate((s) => {
          const f = document.querySelector(s);
          const panel = f.querySelector("[role=tabpanel]");
          return { cls: Math.round(window.__cls.reduce((a, e) => a + e.v, 0) * 1000) / 1000, shifts: window.__cls.filter((e) => e.v > 0.005).slice(0, 5), frameH: Math.round(f.getBoundingClientRect().height), panelH: Math.round(panel.getBoundingClientRect().height) };
        }, sel);
        // (c) source tab
        const frame = page.locator(sel);
        await frame.scrollIntoViewIfNeeded();
        const tabs = await frame.locator("[role=tab]").allInnerTexts();
        const hs = {};
        const y0 = await page.evaluate(() => scrollY);
        for (const t of tabs) {
          await frame.getByRole("tab", { name: t, exact: true }).click();
          await page.waitForTimeout(250);
          hs[t] = Math.round((await frame.boundingBox()).height);
        }
        await frame.getByRole("tab", { name: "Preview", exact: true }).click();
        out.tabHeights = hs;
        out.scrollJump = (await page.evaluate(() => scrollY)) - y0;
        // (b) client navigation from the gallery: the lazy chunk is not loaded, so the Suspense fallback shows
        await open(page, "/docs/examples", "light");
        await page.evaluate(() => (window.__cls.length = 0));
        const link = page.locator(`li a[href="/docs/examples/${slug}"]`).first();
        await link.scrollIntoViewIfNeeded();
        await page.evaluate((s) => {
          window.__h = [];
          const t0 = performance.now();
          const tick = () => {
            const f = document.querySelector(s);
            if (f) {
              const h = Math.round(f.getBoundingClientRect().height);
              const loading = !!f.querySelector(".min-h-136.place-items-center");
              const last = window.__h.at(-1);
              if (!last || last.h !== h || last.loading !== loading) window.__h.push({ t: Math.round(performance.now() - t0), h, loading });
            }
            if (performance.now() - t0 < 9000) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }, sel);
        await link.click();
        await page.waitForURL(`**/docs/examples/${slug}*`, { timeout: 30_000 });
        await waitMounted(page, slug);
        await page.waitForTimeout(1800);
        out.clientNav = await page.evaluate(() => ({ heights: window.__h, cls: Math.round(window.__cls.reduce((a, e) => a + e.v, 0) * 1000) / 1000 }));
      } catch (e) {
        out.FAILED = String(e.message).split("\n")[0].slice(0, 300);
      }
      record(`${slug}|${w}`, out);
      flush();
    }
    await ctx.close();
  }
}

// ───────────────────────────────────────────────────────────────── sources
async function sources(browser) {
  const ctx = await context(browser, "light", 1440);
  const page = await ctx.newPage();
  const dir = path.join(ROOT, "src/components/docs/examples");
  const squash = (t) => t.replace(/\s+/g, "");
  for (const slug of EXAMPLES) {
    if (!wants(slug)) continue;
    const out = {};
    try {
      await open(page, `/docs/examples/${slug}`, "light");
      const frame = page.locator(`[data-example="${slug}"]`);
      const tabs = (await frame.locator("[role=tab]").allInnerTexts()).filter((t) => t !== "Preview");
      out.tabs = tabs;
      for (const t of tabs) {
        await frame.getByRole("tab", { name: t, exact: true }).click();
        await page.waitForTimeout(200);
        const shown = await frame.locator("[role=tabpanel]:not([hidden]) pre").first().innerText();
        const file = t === "parts.tsx" ? path.join(dir, "parts.tsx") : path.join(dir, slug, t);
        const disk = fs.readFileSync(file, "utf8");
        const copy = await frame.locator("[role=tabpanel]:not([hidden]) button").count();
        out[t] = { matchesDisk: squash(shown) === squash(disk), shownLen: squash(shown).length, diskLen: squash(disk).length, copyButtons: copy };
      }
      const diskFiles = fs.readdirSync(path.join(dir, slug));
      out.diskFiles = diskFiles;
      out.importsParts = /from "\.\.\/parts"/.test(fs.readFileSync(path.join(dir, slug, "index.tsx"), "utf8"));
    } catch (e) {
      out.FAILED = String(e.message).split("\n")[0].slice(0, 300);
    }
    record(slug, out);
    flush();
  }
  await ctx.close();
}

// ───────────────────────────────────────────────────────────────── fonts
// What the Bar's `**:data-slot:font-sans` reset does to each slot inside it, and the type mix a bar ends up with.
async function fonts(browser) {
  const widths = (process.env.WIDTHS ?? "1440,375").split(",").map(Number);
  for (const w of widths) {
    const ctx = await context(browser, "light", w);
    const page = await ctx.newPage();
    for (const slug of EXAMPLES) {
      if (!wants(slug)) continue;
      await open(page, `/docs/examples/${slug}`, "light");
      await waitMounted(page, slug);
      await page.waitForTimeout(500);
      const out = await page.evaluate((s) => {
        const f = document.querySelector(s);
        const fam = (el) => getComputedStyle(el).fontFamily.split(",")[0].replace(/"/g, "");
        const bars = [...f.querySelectorAll("div")].filter((d) => /\*\*:data-slot:font-sans/.test(d.className));
        const fought = [];
        const mix = [];
        for (const bar of bars) {
          for (const el of bar.querySelectorAll("[data-slot]")) if (/\bfont-mono\b/.test(String(el.className)) && !/Mono/.test(fam(el))) fought.push({ slot: el.getAttribute("data-slot"), text: el.textContent.trim().slice(0, 20), computed: fam(el) });
          const leaves = [...bar.querySelectorAll("*")].filter((el) => el.childElementCount === 0 && el.textContent.trim() && el.getBoundingClientRect().width > 0);
          const kinds = new Set(leaves.map((el) => `${fam(el)} ${getComputedStyle(el).fontSize}/${getComputedStyle(el).fontWeight}`));
          mix.push([...kinds]);
        }
        return { bars: bars.length, fought, mix };
      }, `[data-example="${slug}"]`);
      record(`${slug}|${w}`, out);
      flush();
    }
    await ctx.close();
  }
}

// ───────────────────────────────────────────────────────────────── cards
// Readable crops of the gallery: one image per group, per scheme and width.
async function cards(browser) {
  const combos = (process.env.COMBOS ?? "light-1440,dark-1440,dark-375,light-768").split(",");
  for (const combo of combos) {
    const [scheme, ws] = combo.split("-");
    const w = Number(ws);
    const ctx = await context(browser, scheme, w, { deviceScaleFactor: w < 500 ? 2 : 1 });
    const page = await ctx.newPage();
    await open(page, "/docs/examples", scheme);
    const groups = page.locator("section[aria-labelledby^='examples-'] ul");
    const n = await groups.count();
    for (let i = 0; i < n; i++) {
      const g = groups.nth(i);
      const box = await g.boundingBox();
      await page.setViewportSize({ width: w, height: Math.min(Math.ceil(box.height) + 200, 6000) });
      await g.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await g.screenshot({ path: path.join(OUT, `verify-01-gallery-group-${i + 1}--${scheme}-${w}.png`) });
    }
    await ctx.close();
  }
}

// ───────────────────────────────────────────────────────────────── toolbars
// Kloq.Toolbar rows that hold the stock nav plus the example's own readout: do the two collide or starve each other?
async function toolbars(browser) {
  const widths = (process.env.WIDTHS ?? "375,414,768,1024").split(",").map(Number);
  const measure = (s) => {
    const f = document.querySelector(s);
    return [...f.querySelectorAll("[data-kloq-root] header")].map((h) => {
      const hr = h.getBoundingClientRect();
      const leaves = [...h.querySelectorAll("*")].filter((el) => el.childElementCount === 0 && (el.textContent ?? "").trim() && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden");
      const cut = leaves.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible").map((el) => `${el.textContent.trim().slice(0, 24)} ${el.clientWidth}/${el.scrollWidth}`);
      // text drawn underneath a sibling control
      const controls = [...h.querySelectorAll("button,[role=combobox]")].map((c) => c.getBoundingClientRect());
      const under = leaves
        .filter((el) => !el.closest("button,[role=combobox]"))
        .map((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          const t = r.getBoundingClientRect();
          const hit = controls.find((c) => t.left < c.right - 1 && t.right > c.left + 1 && t.top < c.bottom - 1 && t.bottom > c.top + 1);
          return hit ? `${el.textContent.trim().slice(0, 28)} overlaps a control by ${Math.round(Math.min(t.right, hit.right) - Math.max(t.left, hit.left))}px` : null;
        })
        .filter(Boolean);
      return { h: Math.round(hr.height), w: Math.round(hr.width), cut, under };
    });
  };
  for (const w of widths) {
    const ctx = await context(browser, "light", w);
    const page = await ctx.newPage();
    for (const slug of ["multi-timezone", "custom-event-block", "room-booking", "booking-page", "linked-calendars", "app-shell"]) {
      if (!wants(slug)) continue;
      const out = {};
      try {
        await open(page, `/docs/examples/${slug}`, "light");
        out.hydrated = await waitMounted(page, slug);
        await page.waitForTimeout(1200);
        const sel = `[data-example="${slug}"]`;
        const frame = page.locator(sel);
        await center(frame);
        out.initial = await page.evaluate(measure, sel);
        if (slug === "multi-timezone") {
          await frame.locator("[role=checkbox]").nth(1).click();
          await page.waitForTimeout(1200);
          out.twoColumns = await page.evaluate(measure, sel);
          await shoot(page, frame, `verify-14-multi-timezone-two-columns--light-${w}`, w);
          await frame.locator("[role=checkbox]").nth(1).click();
          await page.waitForTimeout(1200);
          out.backToThree = await page.evaluate(measure, sel);
          await shoot(page, frame, `verify-14-multi-timezone-three-again--light-${w}`, w);
        }
        if (slug === "custom-event-block") await shoot(page, frame, `verify-13-custom-event-block-toolbar--light-${w}`, w);
      } catch (e) {
        out.FAILED = String(e.message).split("\n")[0].slice(0, 300);
      }
      record(`${slug}|${w}`, out);
      flush();
    }
    await ctx.close();
  }
}

// ───────────────────────────────────────────────────────────────── trap
// Does the conference details sheet hold keyboard focus? Key presses at human speed (250ms) and rapid (20ms):
// Base UI's focus guards redirect asynchronously, so only the slow run says anything about the trap.
async function trap(browser) {
  const info = () => {
    const a = document.activeElement;
    const d = document.querySelector("[role=dialog]");
    return `${d && d.contains(a) ? "IN" : "OUT"} ${a?.tagName.toLowerCase()}${a?.hasAttribute?.("data-base-ui-focus-guard") ? "[guard]" : ""} "${(a?.getAttribute("aria-label") ?? a?.textContent ?? "").trim().slice(0, 24)}"`;
  };
  for (const [w, delay] of [[1440, 250], [1440, 20], [375, 250]]) {
    const ctx = await context(browser, "light", w);
    const page = await ctx.newPage();
    await open(page, "/docs/examples/conference-agenda", "light");
    await waitMounted(page, "conference-agenda");
    await page.waitForTimeout(800);
    const frame = page.locator('[data-example="conference-agenda"]');
    await frame.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await frame.locator("[data-cal-event]").first().click();
    await page.waitForTimeout(700);
    const out = { siblings: await page.evaluate(() => [...document.body.children].filter((c) => c.tagName !== "SCRIPT").map((c) => `${c.tagName.toLowerCase()}${c.getAttribute("aria-hidden") ? "[aria-hidden]" : ""}${c.hasAttribute("data-base-ui-inert") ? "[inert]" : ""}`)), onOpen: await page.evaluate(info), tab: [], shiftTab: [] };
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(delay);
      out.tab.push(await page.evaluate(info));
    }
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Shift+Tab");
      await page.waitForTimeout(delay);
      out.shiftTab.push(await page.evaluate(info));
    }
    out.escaped = [...out.tab, ...out.shiftTab].filter((t) => t.startsWith("OUT")).length;
    record(`conference-agenda|${w}|${delay}ms`, out);
    flush();
    await ctx.close();
  }
}

const modes = { sweep, gallery, interact, keys, shift, sources, fonts, cards, toolbars, trap };
export { modes, context, open, waitMounted, shoot, census, chrome, record, flush, results, OUT, num, WIDTHS, SCHEMES, HEIGHTS, BASE, wants };

if (modes[MODE]) {
  const browser = await chromium.launch();
  try {
    await modes[MODE](browser);
  } finally {
    flush();
    await browser.close().catch(() => {});
  }
}
