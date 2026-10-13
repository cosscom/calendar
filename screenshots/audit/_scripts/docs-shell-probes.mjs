// Targeted measurements for the docs-shell findings (round-2 ids DOC-37, DOC-40 … DOC-53).
//   ROUND=3 node screenshots/audit/_scripts/docs-shell-probes.mjs            → round-3/docs-shell/probes.json
//   ONLY=views,search node …                                                 → run named probes only
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.BASE ?? "http://localhost:3217";
const ROUND = process.env.ROUND ?? "3";
const ONLY = process.env.ONLY?.split(",");
const OUT = path.join(ROOT, `screenshots/audit/round-${ROUND}/docs-shell`);
fs.mkdirSync(OUT, { recursive: true });
const FILE = path.join(OUT, "probes.json");
const out = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};

const browser = await chromium.launch();
const errors = [];

async function open(width, height = 900, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: opts.scheme ?? "light",
    reducedMotion: opts.motion ?? "reduce",
    javaScriptEnabled: opts.js ?? true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
    } catch {}
  }, opts.scheme ?? "light");
  if (opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 200)));
  return { ctx, page };
}
const hydrated = (page) => page.waitForFunction(() => !("__kloqDocsSearchArm" in window), null, { timeout: 60_000 });
async function go(page, url) {
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  await hydrated(page).catch(() => {});
  await page.waitForTimeout(600);
}
async function probe(name, fn) {
  if (ONLY && !ONLY.includes(name)) return;
  try {
    out[name] = await fn();
    console.log(`${name}: ok`);
  } catch (e) {
    out[name] = { error: String(e).slice(0, 300) };
    console.log(`${name}: FAILED ${String(e).split("\n")[0].slice(0, 160)}`);
  }
  fs.writeFileSync(FILE, JSON.stringify(out, null, 2));
}

/** What a live calendar is drawing: day-header cells, the switcher label, header/column alignment. */
const calendarFacts = (root) =>
  root.evaluate((frame) => {
    const cal = frame.querySelector("[data-kloq-root]:not([data-kloq-portal])") ?? frame;
    const cells = [...cal.querySelectorAll("[data-cal-day-header]")].filter((e) => e.getClientRects().length);
    const canvas = cal.querySelector("[data-cal-canvas]");
    const cr = canvas?.getBoundingClientRect();
    const first = cells[0]?.getBoundingClientRect();
    const colW = cr && cells.length ? cr.width / cells.length : null;
    const last = cells.at(-1)?.getBoundingClientRect();
    /* worst distance between a header cell's left edge and its grid column's */
    const drift = cr && colW ? Math.max(...cells.map((c, i) => Math.abs(c.getBoundingClientRect().left - (cr.left + i * colW)))) : null;
    const switcher = [...cal.querySelectorAll("button, [role=combobox]")].map((b) => (b.textContent ?? "").trim()).find((t) => /^(Day|Week|Month|Agenda|Year|Timeline|\d+ days)$/.test(t));
    return {
      boxW: Math.round(cal.getBoundingClientRect().width),
      dayHeaders: cells.length,
      switcher: switcher ?? null,
      headerOffsetPx: cr && first ? Math.round(Math.abs(first.left - cr.left)) : null,
      worstHeaderDriftPx: drift == null ? null : Math.round(drift),
      lastHeaderOverhangPx: cr && last ? Math.max(0, Math.round(last.right - cr.right)) : null,
      colW: colW && Math.round(colW),
    };
  });

// DOC-40 — the playground draws the view its knob names, at every pane width
await probe("views", async () => {
  const res = {};
  for (const [url, widths] of [
    ["/docs/views", [1920, 1440, 1280, 1024, 768, 375, 320]],
    ["/docs/playground", [1440, 1100, 1024, 768, 375, 320]],
  ]) {
    for (const w of widths) {
      const { ctx, page } = await open(w);
      await go(page, url);
      const pg = page.locator("[data-playground]").first();
      await pg.scrollIntoViewIfNeeded();
      await page.waitForSelector("[data-playground] [data-cal-canvas]", { timeout: 60_000 });
      await page.waitForTimeout(500);
      const week = await calendarFacts(pg);
      await pg.getByRole("combobox", { name: "defaultView" }).click();
      await page.getByRole("option", { name: "3-day" }).click();
      await page.waitForTimeout(700);
      const three = await calendarFacts(pg);
      res[`${url}@${w}`] = { knobWeek: week, knob3day: three };
      await ctx.close();
    }
  }
  return res;
});

// DOC-40 / DOC-37 — the docs home calendar: what it draws, and what the slot shows before and without JS
await probe("home", async () => {
  const res = {};
  for (const w of [1440, 1024, 768, 375, 320]) {
    const { ctx, page } = await open(w);
    await go(page, "/docs");
    await page.waitForSelector("#nd-page [data-cal-canvas]", { timeout: 60_000 });
    await page.waitForTimeout(600);
    res[`js@${w}`] = await calendarFacts(page.locator("#nd-page"));
    await ctx.close();
    const raw = await open(w, 900, { js: false });
    await raw.page.goto(BASE + "/docs", { waitUntil: "load", timeout: 120_000 });
    res[`nojs@${w}`] = await raw.page.evaluate(() => {
      const slot = document.querySelector("#nd-page .h-104");
      const visible = slot ? [...slot.querySelectorAll("*")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden") : [];
      const days = visible.filter((e) => !e.children.length && /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test((e.textContent ?? "").trim())).length;
      const label = visible.map((e) => (e.children.length <= 1 ? (e.textContent ?? "").trim() : "")).find((t) => /^(Day|Week|3 days)$/.test(t));
      return { slotH: slot ? Math.round(slot.getBoundingClientRect().height) : null, visibleNodes: visible.length, dayColumns: days, frameLabel: label ?? null };
    });
    await raw.ctx.close();
  }
  return res;
});

// DOC-41 — copying the playground snippet keeps its lines
await probe("snippetCopy", async () => {
  const { ctx, page } = await open(1440);
  await go(page, "/docs/playground");
  const pg = page.locator("[data-playground]").first();
  await pg.getByRole("switch", { name: /showWeekNumbers/ }).click();
  const fig = pg.locator("figure.docs-code");
  await fig.scrollIntoViewIfNeeded();
  await fig.locator("button").click();
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  const rendered = await fig.locator("span.line").count();
  await ctx.close();
  return { clipboard: clip, clipboardLines: clip.split("\n").length, renderedLines: rendered };
});

// DOC-42 — search dialog: focus returns to what opened it, Tab stays inside
await probe("search", async () => {
  const res = {};
  const active = (page) =>
    page.evaluate(() => {
      const el = document.activeElement;
      const name = el.hasAttribute("data-search-full") ? "search pill" : (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 24);
      return el === document.body ? "body" : `${el.tagName.toLowerCase()}:${name}|inDialog=${!!el.closest("[role=dialog]")}`;
    });
  const input = "[role=dialog] input:not([aria-hidden])";
  const tabs = async (page, n = 8) => {
    const seq = [];
    for (let i = 0; i < n; i++) {
      await page.keyboard.press("Tab");
      seq.push(await active(page));
    }
    return { escapes: seq.filter((s) => !s.includes("inDialog=true")).length, seq: seq.slice(0, 4) };
  };
  /* open with `invoke`, Tab around, Escape — twice, so a second open is held to the same standard */
  const cycles = async (page, invoke) => {
    const rounds = [];
    for (let i = 0; i < 2; i++) {
      await invoke();
      await page.waitForSelector(input);
      await page.waitForTimeout(400);
      const r = { focusOnOpen: await active(page), tab: await tabs(page) };
      await page.keyboard.press("Escape");
      await page.waitForSelector(input, { state: "detached" });
      await page.waitForTimeout(400);
      r.afterEscape = await active(page);
      rounds.push(r);
    }
    return rounds;
  };
  {
    const { ctx, page } = await open(1440);
    await go(page, "/docs/events");
    await page.locator("[data-search-full]").focus();
    res.pill = await cycles(page, () => page.keyboard.press("Enter"));
    await page.locator('#nd-sidebar a[href="/docs/persistence"]').focus();
    res.hotkeyFromSidebarLink = await cycles(page, () => page.keyboard.press("Meta+k"));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(375, 812);
    await go(page, "/docs/events");
    await page.locator("[data-search]").focus();
    res.icon375 = await cycles(page, () => page.keyboard.press("Enter"));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(1440);
    await go(page, "/docs/events");
    const pill = page.locator("[data-search-full]");
    res.pillByPointer = await cycles(page, () => pill.click());
    await ctx.close();
  }
  return res;
});

// DOC-43 / DOC-49 — collapsed sidebar is out of the tab order; names and states; aria-current
await probe("sidebar", async () => {
  const { ctx, page } = await open(1440);
  await go(page, "/docs/theming");
  const res = {};
  res.current = await page.evaluate(() => ({
    sidebar: [...document.querySelectorAll("#nd-sidebar a[aria-current]")].map((a) => `${a.textContent.trim()}=${a.getAttribute("aria-current")}`),
    toc: [...document.querySelectorAll("#nd-toc a[aria-current]")].map((a) => `${a.textContent.trim()}=${a.getAttribute("aria-current")}`),
  }));
  const collapse = page.getByRole("button", { name: "Collapse sidebar" });
  res.collapseButton = { expanded: await collapse.getAttribute("aria-expanded") };
  await collapse.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  res.focusAfterCollapse = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
  await page.mouse.move(700, 400);
  await page.evaluate(() => document.activeElement?.blur?.());
  let offScreen = 0;
  const seen = [];
  const hidden = [];
  await page.mouse.click(700, 300);
  for (let i = 0; i < 70; i++) {
    await page.keyboard.press("Tab");
    const s = await page.evaluate(() => {
      const el = document.activeElement;
      const r = el.getBoundingClientRect();
      return { name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 22), x: Math.round(r.x), inSidebar: !!el.closest("#nd-sidebar"), off: r.right <= 0 || r.width === 0, devOverlay: el.tagName === "NEXTJS-PORTAL" };
    });
    if (s.devOverlay) continue;
    if (s.off || s.inSidebar) {
      offScreen += 1;
      hidden.push(`${s.name}@${s.x}`);
    }
    if (seen.length < 4) seen.push(`${s.name}@${s.x}`);
  }
  res.collapsed = {
    offScreenOrSidebarStops: offScreen,
    offScreenOrSidebar: hidden,
    firstStops: seen,
    asideInert: await page.evaluate(() => document.querySelector("#nd-sidebar").inert),
    expandButton: await page.evaluate(() => {
      const b = document.querySelector("[data-sidebar-panel] button");
      return { name: b.getAttribute("aria-label"), expanded: b.getAttribute("aria-expanded") };
    }),
  };
  await page.getByRole("button", { name: "Expand sidebar" }).focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  res.afterExpand = { asideInert: await page.evaluate(() => document.querySelector("#nd-sidebar").inert), focus: await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName) };
  await ctx.close();
  return res;
});

// DOC-53 / DOC-49 — drawer naming and the current page inside it
await probe("drawer", async () => {
  const { ctx, page } = await open(375, 812);
  await go(page, "/docs/events");
  const trigger = page.locator("header button[aria-controls='nd-sidebar-mobile']");
  const res = { trigger: await trigger.getAttribute("aria-label") };
  await trigger.click();
  await page.waitForSelector("#nd-sidebar-mobile");
  await page.waitForTimeout(400);
  Object.assign(
    res,
    await page.evaluate(() => {
      const d = document.querySelector("#nd-sidebar-mobile");
      const title = d.getAttribute("aria-labelledby") ? document.getElementById(d.getAttribute("aria-labelledby"))?.textContent : null;
      return {
        role: d.getAttribute("role"),
        title,
        close: d.querySelector("button[aria-label*='lose']")?.getAttribute("aria-label"),
        current: [...d.querySelectorAll("a[aria-current]")].map((a) => `${a.textContent.trim()}=${a.getAttribute("aria-current")}`),
        focusInside: !!document.activeElement?.closest("#nd-sidebar-mobile"),
      };
    }),
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  res.afterEscape = await page.evaluate(() => ({ open: !!document.querySelector("#nd-sidebar-mobile"), focus: document.activeElement?.getAttribute("aria-label") }));
  await ctx.close();
  return res;
});

// DOC-44 — a prose link is told apart by its underline
await probe("links", async () => {
  const res = {};
  for (const scheme of ["light", "dark"]) {
    const { ctx, page } = await open(1440, 900, { scheme });
    await go(page, "/docs/installation");
    res[scheme] = await page.evaluate(() => {
      const toRgb = (v) => {
        const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        c.clearRect(0, 0, 1, 1);
        c.fillStyle = v;
        c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data];
      };
      const over = (fg, bg) => [0, 1, 2].map((i) => Math.round(fg[i] * (fg[3] / 255) + bg[i] * (1 - fg[3] / 255)));
      const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const lum = (rgb) => 0.2126 * lin(rgb[0] / 255) + 0.7152 * lin(rgb[1] / 255) + 0.0722 * lin(rgb[2] / 255);
      const ratio = (a, b) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
      };
      const bg = toRgb(getComputedStyle(document.body).backgroundColor);
      const measure = (a) => {
        if (!a) return null;
        const cs = getComputedStyle(a);
        return { text: a.textContent.trim().slice(0, 24), line: cs.textDecorationLine, thickness: cs.textDecorationThickness, offset: cs.textUnderlineOffset, underlineVsBackground: ratio(over(toRgb(cs.textDecorationColor), bg), bg) };
      };
      return { prose: measure(document.querySelector("#nd-page .prose p a")), table: measure(document.querySelector("#nd-page .docs-table a")) };
    });
    if (scheme === "light") {
      await go(page, "/docs/api");
      res.tableLink = await page.evaluate(() => {
        const a = document.querySelector("#nd-page .docs-table a");
        return a ? { text: a.textContent.trim(), line: getComputedStyle(a).textDecorationLine } : null;
      });
    }
    await ctx.close();
  }
  return res;
});

/* The first live frame's height and the page's height on every animation frame from the first byte.
   A dip is a flash; growth while the document is still "loading" is the HTML arriving. */
const FRAME = "#nd-page .prose > div.not-prose.bg-card, [data-playground], [data-doc-demo]";
const SAMPLER = (selector) => {
  window.__frames = [];
  const tick = () => {
    const el = [...document.querySelectorAll(selector)].find((e) => e.getClientRects().length);
    const h = el ? Math.round(el.getBoundingClientRect().height) : -1;
    const doc = Math.round(document.documentElement.scrollHeight);
    const rs = document.readyState;
    const last = window.__frames.at(-1);
    if (!last || last.h !== h || last.doc !== doc || last.rs !== rs) window.__frames.push({ t: Math.round(performance.now()), h, doc, rs });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const dips = (seq) => seq.some((h, i) => i > 0 && i < seq.length - 1 && h < seq[i - 1] && h < seq[i + 1]);
const runs = (values) => values.filter((v, i, a) => i === 0 || v !== a[i - 1]);

// DOC-45 — no frame → placeholder → frame flash while hydrating, at any width
await probe("hydration", async () => {
  const res = {};
  for (const url of ["/docs/quick-start", "/docs/views", "/docs/playground", "/docs/constraints", "/docs/quick-add-input"]) {
    for (const w of [320, 375, 767, 1024, 1280, 1440]) {
      const { ctx, page } = await open(w, 900);
      await ctx.addInitScript(SAMPLER, FRAME);
      await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 120_000 });
      await page.waitForSelector("#nd-page [data-cal-canvas], #nd-page input", { timeout: 90_000 }).catch(() => {});
      await hydrated(page).catch(() => {});
      await page.waitForTimeout(1500);
      const frames = await page.evaluate(() => window.__frames);
      const seen = frames.filter((f) => f.h !== -1);
      const frameSeq = runs(seen.map((f) => f.h));
      const pageSeq = runs(frames.map((f) => f.doc));
      /* what changed once the whole document had been parsed */
      const parsed = frames.filter((f) => f.rs !== "loading");
      res[`${url}@${w}`] = {
        frameHeights: frameSeq,
        frameFlash: dips(frameSeq),
        pageHeights: pageSeq,
        pageDip: pageSeq.some((h, i) => i > 0 && h < pageSeq[i - 1]),
        frameHeightsAfterParse: runs(parsed.filter((f) => f.h !== -1).map((f) => f.h)),
        pageHeightsAfterParse: runs(parsed.map((f) => f.doc)),
      };
      await ctx.close();
    }
  }
  return res;
});

// DOC-47 — client-side navigation: the placeholder is the height of the frame that replaces it
await probe("softnav", async () => {
  const res = {};
  for (const [href, sel] of [
    ["/docs/playground", "[data-playground]"],
    ["/docs/views", "[data-playground]"],
    ["/docs/quick-start", "[data-doc-demo]"],
    ["/docs/quick-add-input", "#nd-page .prose > div.not-prose.bg-card"],
    ["/docs/constraints", "#nd-page .prose > div.not-prose.bg-card, [data-doc-demo]"],
  ]) {
    for (const w of [1440, 390, 320]) {
      const { ctx, page } = await open(w, 900);
      await go(page, "/docs/events");
      await page.evaluate((selector) => {
        window.__seq = [];
        const tick = () => {
          const el = [...document.querySelectorAll(selector)].find((e) => e.getBoundingClientRect().height > 120);
          if (el && location.pathname !== "/docs/events") {
            const h = Math.round(el.getBoundingClientRect().height);
            if (window.__seq.at(-1) !== h) window.__seq.push(h);
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, sel);
      if (w < 768) {
        await page.locator("header button[aria-controls='nd-sidebar-mobile']").click();
        await page.locator(`#nd-sidebar-mobile a[href="${href}"]`).click();
      } else await page.locator(`#nd-sidebar a[href="${href}"]`).click();
      await page.waitForFunction((h) => location.pathname === h, href, { timeout: 90_000 });
      await page.waitForSelector("#nd-page [data-cal-canvas], #nd-page input", { timeout: 90_000 }).catch(() => {});
      await page.waitForTimeout(2000);
      const seq = await page.evaluate(() => window.__seq);
      res[`${href}@${w}`] = { heights: seq, shiftPx: seq.length ? Math.max(...seq) - Math.min(...seq) : null };
      await ctx.close();
    }
  }
  return res;
});

// DOC-46 / DOC-52 / DOC-04 / DOC-48 — tables and TOC wrapping
await probe("tables", async () => {
  const res = {};
  for (const [url, widths] of [
    ["/docs/theming", [1440, 1024, 900, 640, 375, 320]],
    ["/docs/ics", [1440, 375]],
    ["/docs/persistence", [1440, 375]],
    ["/docs/api", [1440, 375, 320]],
    ["/docs/keyboard", [1440, 375]],
  ]) {
    for (const w of widths) {
      const { ctx, page } = await open(w);
      await go(page, url);
      res[`${url}@${w}`] = await page.evaluate(() => {
        const tables = [...document.querySelectorAll("#nd-page .docs-table")].map((t) => {
          const c = t.querySelector("[data-slot=table-container]");
          const chips = [...t.querySelectorAll("code.docs-inline-code")];
          return {
            typetable: t.classList.contains("docs-typetable"),
            variant: c?.getAttribute("data-variant"),
            overflowPx: c ? Math.max(0, c.scrollWidth - c.clientWidth) : null,
            wrappedChips: chips.filter((x) => x.getClientRects().length > 1).length,
            chips: chips.length,
          };
        });
        const toc = [...document.querySelectorAll("#nd-toc a")].map((a) => ({ text: a.textContent.trim(), lines: Math.round(a.getBoundingClientRect().height / 20), overflowWrap: getComputedStyle(a).overflowWrap }));
        return {
          tables,
          rawKbd: document.querySelectorAll("#nd-page kbd:not([data-slot=kbd])").length,
          tocMultiLine: toc.filter((t) => t.lines > 1).map((t) => t.text),
          tocOverflowWrap: toc[0]?.overflowWrap ?? null,
          pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      });
      await ctx.close();
    }
  }
  return res;
});

// DOC-50 — the "on this page" bar: Escape, outside press, focus after a pick
await probe("tocbar", async () => {
  const res = {};
  for (const w of [375, 1024]) {
    const { ctx, page } = await open(w, 812);
    await go(page, "/docs/theming");
    const trigger = page.locator("[data-toc-popover] button").first();
    const isOpen = () => page.evaluate(() => document.querySelector("[data-toc-popover] button")?.getAttribute("aria-expanded") === "true");
    await trigger.click();
    await page.waitForTimeout(400);
    const r = { opens: await isOpen() };
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    r.escapeCloses = !(await isOpen());
    r.focusAfterEscape = await page.evaluate(() => (document.activeElement?.closest("[data-toc-popover]") ? "trigger" : document.activeElement?.tagName));
    await trigger.click();
    await page.waitForTimeout(300);
    await page.mouse.click(Math.round(w / 2), 700);
    await page.waitForTimeout(300);
    r.outsidePressCloses = !(await isOpen());
    await trigger.click();
    await page.waitForTimeout(300);
    r.current = await page.evaluate(() => [...document.querySelectorAll("[data-toc-popover] a[aria-current]")].map((a) => a.getAttribute("aria-current")));
    await page.locator("[data-toc-popover] a").nth(2).click();
    await page.waitForTimeout(600);
    r.afterPick = await page.evaluate(() => ({ open: document.querySelector("[data-toc-popover] button")?.getAttribute("aria-expanded") === "true", focus: document.activeElement === document.body ? "body" : `${document.activeElement.tagName.toLowerCase()} in ${document.activeElement.parentElement?.tagName.toLowerCase()}#${document.activeElement.parentElement?.id}`, hash: location.hash }));
    res[`@${w}`] = r;
    await ctx.close();
  }
  return res;
});

// DOC-51 — the library's stock toolbar in a phone-width box: does Reset sit on a row of its own?
await probe("toolbar", async () => {
  const res = {};
  for (const [url, sel] of [
    ["/docs", "#nd-page"],
    ["/docs/playground", "[data-playground]"],
    ["/docs/quick-start", "[data-doc-demo]"],
  ]) {
    for (const w of [375, 320]) {
      const { ctx, page } = await open(w, 812);
      await go(page, url);
      await page.waitForSelector(`${sel} [data-cal-canvas]`, { timeout: 60_000 });
      await page.waitForTimeout(600);
      res[`${url}@${w}`] = await page.locator(sel).first().evaluate((root) => {
        const bar = root.querySelector("[data-kloq-root] header");
        if (!bar) return null;
        const top = bar.getBoundingClientRect().top;
        const buttons = [...bar.querySelectorAll("button")].filter((b) => b.getClientRects().length);
        const rows = [...new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top - top)))].sort((x, y) => x - y);
        return {
          toolbarH: Math.round(bar.getBoundingClientRect().height),
          rows: rows.length,
          buttons: buttons.map((b) => `${(b.getAttribute("aria-label") ?? b.textContent ?? "").trim().slice(0, 14)}@${Math.round(b.getBoundingClientRect().top - top)}`),
        };
      });
      await ctx.close();
    }
  }
  return res;
});

// DOC-53 — labels
await probe("labels", async () => {
  const { ctx, page } = await open(1440);
  await go(page, "/docs/playground");
  const res = {};
  res.playgroundResets = await page.evaluate(() => [...document.querySelectorAll("[data-playground] button")].map((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim()).filter((t) => /reset/i.test(t)));
  await go(page, "/docs");
  res.homeStepLinks = await page.evaluate(() => [...document.querySelectorAll("#nd-page ol a")].map((a) => `${a.textContent.trim()} -> ${a.getAttribute("href")}`).filter((t) => /→/.test(t)));
  await ctx.close();
  return res;
});

await browser.close();
out.pageErrors = [...new Set(errors)];
fs.writeFileSync(FILE, JSON.stringify(out, null, 2));
console.log(`probes → ${path.relative(ROOT, FILE)}; page errors: ${out.pageErrors.length}`);
