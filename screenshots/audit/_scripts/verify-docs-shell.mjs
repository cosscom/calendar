// Round-2 independent re-audit probe for area `docs-shell`. Read-only: writes only verify-* files.
//   node screenshots/audit/_scripts/verify-docs-shell.mjs            (all phases)
//   ONLY=perf,softnav,drawer,tables,headers,snippet,surfaces,prims,focus,misc,final,extra,sweep node …   (named phases)
// The dev server is shared and slow: run phases one at a time. The offline tokenizer check is verify-docs-shell-snippet.mts.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.BASE ?? "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-2/docs-shell");
const ONLY = process.env.ONLY?.split(",");
const want = (p) => !ONLY || ONLY.includes(p);
const HEIGHTS = { 320: 720, 375: 812, 390: 844, 768: 1024, 1024: 768, 1440: 900 };

const PAGES = [
  "", "installation", "quick-start", "playground", "registry", "events", "controlled-state", "persistence",
  "optimistic-sync", "views", "timeline", "resources", "constraints", "theming", "slots", "chrome", "settings",
  "command-palette", "keyboard", "quick-add", "quick-add-input", "design-mode", "time-zones", "recurrence", "ics", "api",
].map((s) => ({ name: s || "home", url: s ? `/docs/${s}` : "/docs" }));

const resultFile = (phase) => path.join(OUT, `verify-${phase}.json`);
const save = (phase, data) => fs.writeFileSync(resultFile(phase), JSON.stringify(data, null, 1));

const browser = await chromium.launch();

async function open(scheme, width, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: opts.height ?? HEIGHTS[width] ?? 900 },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    reducedMotion: opts.motion ? "no-preference" : "reduce",
    hasTouch: opts.touch ?? false,
    javaScriptEnabled: opts.js ?? true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-scheme", s);
      localStorage.removeItem("kloq-theme");
    } catch {}
  }, scheme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  return { ctx, page, errors };
}

async function go(page, url, { freeze = true } = {}) {
  // the dev server is shared: a stalled compile is somebody else's edit — wait it out once
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 90_000 }).catch(async () => {
    console.log("  ! slow load, retrying", url);
    await page.waitForTimeout(15_000);
    await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 180_000 });
  });
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForFunction(() => !("__kloqDocsSearchArm" in window), null, { timeout: 150_000 }).catch(() => console.log("  ! not hydrated after 150s", url));
  if (freeze)
    await page.addStyleTag({
      content: `*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;caret-color:transparent!important}`,
    });
  await page.waitForTimeout(400);
}

const shot = (page, name, opts = {}) =>
  (opts.locator ? opts.locator.screenshot({ path: path.join(OUT, `${name}.png`) }) : page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: !!opts.fullPage, clip: opts.clip })).catch((e) =>
    console.log("  shot failed", name, String(e).split("\n")[0]),
  );

/* ───────────────────────── perf: DOC-34 / DOC-37 ───────────────────────── */
if (want("perf")) {
  const out = { scripts: {}, ssr: {}, vitals: {}, softNav: {} };
  const HEAVY = /kloq_src|design-mode|event-panel|shiki/i;
  const perfPages = process.env.PERF_PAGES?.split(",") ?? ["/docs/api", "/docs/events", "/docs/installation", "/docs/theming", "/docs/playground", "/docs", "/docs/quick-start", "/docs/views", "/docs/quick-add-input", "/docs/constraints", "/docs/timeline"];
  for (const url of perfPages) {
    // server HTML
    const html = await (await fetch(BASE + url)).text();
    const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    const preloads = [...html.matchAll(/<link[^>]+rel="preload"[^>]+href="([^"]+\.js[^"]*)"/g)].map((m) => m[1]);
    out.ssr[url] = {
      scriptTags: srcs.length,
      heavyScriptTags: srcs.filter((s) => HEAVY.test(s)).map((s) => s.split("/").pop().slice(0, 70)),
      heavyPreloads: preloads.filter((s) => HEAVY.test(s)).map((s) => s.split("/").pop().slice(0, 70)),
      kloqRootInHtml: (html.match(/data-kloq-instance|class="kloq-root|data-craft=/g) ?? []).length,
      htmlKB: Math.round(html.length / 1024),
    };
    const { ctx, page, errors } = await open("light", 1440);
    const reqs = [];
    page.on("response", async (r) => {
      if (r.request().resourceType() !== "script") return;
      let size = 0;
      try {
        size = (await r.body()).length;
      } catch {}
      reqs.push({ url: r.url().split("/").pop().split("?")[0], size });
    });
    await go(page, url, { freeze: false });
    await page.waitForTimeout(1500);
    out.scripts[url] = {
      names: reqs.map((r) => `${r.url.slice(0, 48)}:${Math.round(r.size / 1024)}`).filter((n) => !/^(node_modules_next|\[turbopack\]|_next)/.test(n)),
      count: reqs.length,
      kb: Math.round(reqs.reduce((n, r) => n + r.size, 0) / 1024),
      heavy: reqs.filter((r) => HEAVY.test(r.url)).map((r) => `${r.url.slice(0, 60)} ${Math.round(r.size / 1024)}KB`),
      kloqMounted: await page.locator("[data-kloq-root] .cal-root, [data-kloq-instance], [data-craft]").count(),
      errors,
    };
    console.log("perf", url, out.scripts[url].count, out.scripts[url].kb + "KB", "heavy", out.scripts[url].heavy.length, "ssrHeavy", out.ssr[url].heavyScriptTags.length, out.ssr[url].heavyPreloads.length);
    await ctx.close();
  }

  // LCP / CLS on hard load
  const vitalsInit = () => {
    window.__v = { cls: 0, shifts: [], lcp: 0, lcpEl: "" };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__v.cls += e.value;
        window.__v.shifts.push({
          v: +e.value.toFixed(4),
          t: Math.round(e.startTime),
          src: (e.sources ?? []).slice(0, 3).map((s) => {
            const n = s.node;
            if (!n || n.nodeType !== 1) return "?";
            return `${n.tagName.toLowerCase()}${n.id ? "#" + n.id : ""}.${String(n.className).split(/\s+/).slice(0, 3).join(".")} ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)} h${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)}`;
          }),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__v.lcp = Math.round(e.startTime);
        const n = e.element;
        window.__v.lcpEl = n ? `${n.tagName.toLowerCase()}.${String(n.className).split(/\s+/).slice(0, 3).join(".")} "${(n.textContent ?? "").slice(0, 40)}"` : "";
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  };
  for (const [url, widths] of process.env.VITALS === "0" ? [] : [
    ["/docs", [390, 1440]],
    ["/docs/playground", [390, 1440]],
    ["/docs/quick-start", [390, 1440]],
    ["/docs/views", [390, 1440]],
    ["/docs/constraints", [1440]],
    ["/docs/timeline", [1440]],
    ["/docs/quick-add-input", [1440]],
    ["/docs/api", [390, 1440]],
  ]) {
    for (const w of widths) {
      const { ctx, page } = await open("light", w, { motion: true });
      await page.addInitScript(vitalsInit);
      await go(page, url, { freeze: false });
      await page.waitForTimeout(2500);
      const v = await page.evaluate(() => window.__v);
      out.vitals[`${url}@${w}`] = { cls: +v.cls.toFixed(4), lcp: v.lcp, lcpEl: v.lcpEl, shifts: v.shifts.filter((s) => s.v > 0.001).slice(0, 8) };
      console.log("vitals", url, w, "CLS", v.cls.toFixed(4), "LCP", v.lcp, v.lcpEl);
      await ctx.close();
    }
  }

  save(process.env.PERF_PAGES ? "perf-b" : "perf", out);
}



/* ───────────────────────── soft navigation into demo pages ───────────────────────── */
if (want("softnav")) {
  const out = {};
  const tracker = () => {
    window.__t = { frames: [], cls: 0, shifts: [] };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__t.cls += e.value;
        window.__t.shifts.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime), path: location.pathname });
      }
    }).observe({ type: "layout-shift" });
    const tick = () => {
      const f = document.querySelector("#nd-page .prose [data-playground], #nd-page .prose [data-doc-demo], #nd-page .prose > div.\\@container");
      const after = f?.nextElementSibling;
      const last = window.__t.frames.at(-1);
      const cur = { t: Math.round(performance.now()), path: location.pathname, h: f ? Math.round(f.getBoundingClientRect().height) : null, pending: f ? f.getAttribute("aria-hidden") === "true" : null, nextTop: after ? Math.round(after.getBoundingClientRect().top + scrollY) : null };
      if (!last || last.path !== cur.path || last.h !== cur.h || last.pending !== cur.pending || last.nextTop !== cur.nextTop) window.__t.frames.push(cur);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  for (const [to, w] of [["/docs/playground", 1440], ["/docs/playground", 390], ["/docs/views", 1440], ["/docs/quick-start", 1440], ["/docs/quick-start", 390], ["/docs/quick-add-input", 1440], ["/docs/constraints", 1440]]) {
    const { ctx, page } = await open("light", w, { motion: true });
    await page.addInitScript(tracker);
    await go(page, "/docs/installation", { freeze: false });
    await page.evaluate(() => (window.__soft = true));
    // hold the demo chunk back so the fallback is on screen long enough to measure
    await ctx.route(/_next\/static\/chunks\//, async (route) => {
      const u = route.request().url();
      if (/playground|doc-demo|constraints-demo|quick-add-input-demo|kloq_src/.test(u)) await new Promise((r) => setTimeout(r, 1200));
      route.continue().catch(() => {});
    });
    // client-side navigation through next/link: reuse a prose link (the sidebar is a drawer on phones)
    await page.evaluate((to) => {
      const a = document.querySelector("#nd-sidebar a[href='" + to + "']") ?? document.querySelector("#nd-page footer a");
      window.__clicked = a?.getAttribute("href");
    }, to);
    if (w >= 768) await page.locator(`#nd-sidebar a[href='${to}']`).first().click();
    else {
      await page.locator("header button:has(svg.lucide-menu)").click();
      await page.locator(`[role=dialog] a[href='${to}']`).first().click();
    }
    await page.waitForURL("**" + to, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector("#nd-page .prose [data-playground], #nd-page .prose [data-doc-demo], #nd-page .prose > div.\\@container:not([aria-hidden])"), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(4000);
    const r = await page.evaluate((to) => ({ soft: window.__soft === true, cls: +window.__t.cls.toFixed(4), shifts: window.__t.shifts.filter((s) => s.path === to && s.v > 0.0005), frames: window.__t.frames.filter((f) => f.path === to).slice(0, 12) }), to);
    out[`${to}@${w}`] = r;
    console.log("softnav", to, w, JSON.stringify(r));
    if (w === 1440 && to === "/docs/playground") await shot(page, "verify-11-softnav-playground-final--light-1440");
    await ctx.close();
  }
  // hard-load placeholder vs final height, JS off (what the server sends)
  for (const [url, w] of [["/docs/playground", 1440], ["/docs/playground", 375], ["/docs/quick-start", 375], ["/docs/views", 375], ["/docs", 375], ["/docs", 1440], ["/docs/constraints", 375]]) {
    const { ctx, page } = await open("light", w, { js: false });
    await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForTimeout(800);
    out[`nojs:${url}@${w}`] = await page.evaluate(() => {
      const f = document.querySelector("#nd-page [data-playground], #nd-page [data-doc-demo], #nd-page .h-104");
      if (!f) return null;
      return { sel: f.className.slice(0, 40), h: Math.round(f.getBoundingClientRect().height), w: Math.round(f.getBoundingClientRect().width), dayHeaders: f.querySelectorAll("[data-cal-day-header]").length, hasCalendar: !!f.querySelector("[data-cal-canvas], [data-cal-day-header]"), text: (f.textContent ?? "").trim().slice(0, 60), children: f.children.length };
    });
    console.log("nojs", url, w, JSON.stringify(out[`nojs:${url}@${w}`]));
    if (url === "/docs" || (url === "/docs/playground" && w === 375) || (url === "/docs/quick-start" && w === 375)) await shot(page, `verify-12-nojs${url.replace(/\//g, "-")}--light-${w}`);
    await ctx.close();
  }
  // JS on: frame height + view right after hydration at 375 (collapse in place)
  for (const [url, w] of [["/docs/playground", 375], ["/docs/quick-start", 375], ["/docs/views", 375], ["/docs", 375], ["/docs", 1440]]) {
    const { ctx, page, errors } = await open("light", w, { motion: true });
    await page.addInitScript(() => {
      window.__dh = [];
      const tick = () => {
        const f = document.querySelector("#nd-page [data-playground], #nd-page [data-doc-demo], #nd-page .h-104");
        const n = f ? f.querySelectorAll("[data-cal-day-header]").length : -1;
        const h = f ? Math.round(f.getBoundingClientRect().height) : -1;
        const last = window.__dh.at(-1);
        if (!last || last.n !== n || last.h !== h) window.__dh.push({ t: Math.round(performance.now()), n, h });
        requestAnimationFrame(tick);
      };
      document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(tick));
    });
    await go(page, url, { freeze: false });
    await page.waitForTimeout(2500);
    out[`js:${url}@${w}`] = { timeline: await page.evaluate(() => window.__dh), errors };
    console.log("js", url, w, JSON.stringify(out[`js:${url}@${w}`]));
    await ctx.close();
  }
  save("softnav", out);
}

/* ───────────────────────── shared in-page helpers ───────────────────────── */
const HELPERS = () => {
  const parse = (c) => {
    const ctx = (window.__cv ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000";
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
  const lum = (c) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  const bgOf = (el) => {
    const stack = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) stack.push(c);
      if (c[3] >= 1) break;
    }
    let base = [255, 255, 255, 1];
    if (document.documentElement.classList.contains("dark")) base = [10, 10, 10, 1];
    for (const c of stack.reverse()) base = over(c, base);
    return base;
  };
  const contrastOf = (el) => {
    const bg = bgOf(el);
    const fg = over(parse(getComputedStyle(el).color), bg);
    return ratio(fg, bg);
  };
  const desc = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className?.baseVal ?? el.className).trim().split(/\s+/).slice(0, 3).join(".")}`;
  window.__h = { parse, over, lum, ratio, bgOf, contrastOf, desc };
};

/* ───────────────────────── drawer: DOC-26 ───────────────────────── */
if (want("drawer")) {
  const out = {};
  for (const [scheme, w] of [["light", 375], ["dark", 375], ["light", 767], ["light", 768]]) {
    const key = `${scheme}-${w}`;
    const r = (out[key] = {});
    const { ctx, page, errors } = await open(scheme, w, { touch: w < 768 });
    await go(page, "/docs/theming");
    const trigger = page.locator("header button:has(svg.lucide-menu)");
    r.triggerVisible = await trigger.isVisible().catch(() => false);
    if (!r.triggerVisible) {
      r.sidebarInline = await page.locator("#nd-sidebar").isVisible();
      console.log("drawer", key, JSON.stringify(r));
      await ctx.close();
      continue;
    }
    r.trigger = await trigger.evaluate((b) => ({ name: b.getAttribute("aria-label"), expanded: b.getAttribute("aria-expanded"), haspopup: b.getAttribute("aria-haspopup"), controls: b.getAttribute("aria-controls"), w: b.offsetWidth, h: b.offsetHeight }));
    await page.evaluate(() => scrollTo(0, 600));
    const y0 = await page.evaluate(() => scrollY);
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dlg = page.locator("[role=dialog]");
    await dlg.waitFor({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(500);
    r.dialog = await dlg.evaluate((d) => {
      const lb = d.getAttribute("aria-labelledby");
      const a = document.activeElement;
      const r = d.getBoundingClientRect();
      return {
        id: d.id,
        role: d.getAttribute("role"),
        modal: d.getAttribute("aria-modal"),
        name: d.getAttribute("aria-label") ?? (lb ? document.getElementById(lb)?.textContent : null),
        focusInside: d.contains(a),
        focused: `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 40)}"`,
        rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        vw: innerWidth,
        links: d.querySelectorAll("a").length,
        activeLink: (() => {
          const l = d.querySelector('a[data-active="true"]');
          if (!l) return null;
          const b = l.getBoundingClientRect();
          return { text: l.textContent, top: Math.round(b.top), visible: b.top >= 0 && b.bottom <= innerHeight, ariaCurrent: l.getAttribute("aria-current") };
        })(),
        rowH: [...d.querySelectorAll("a")].slice(0, 5).map((l) => Math.round(l.getBoundingClientRect().height)),
        outsideInert: [...document.body.children].filter((c) => !c.contains(d)).map((c) => `${c.tagName.toLowerCase()}${c.id ? "#" + c.id : ""}:${c.inert || c.getAttribute("aria-hidden") === "true" ? "inert" : "live"}`).slice(0, 8),
        closeBtn: (() => {
          const c = [...d.querySelectorAll("button")].find((b) => /close/i.test(b.getAttribute("aria-label") ?? ""));
          if (!c) return null;
          const b = c.getBoundingClientRect();
          const t = d.querySelector("[data-slot=sheet-header]")?.getBoundingClientRect();
          return { name: c.getAttribute("aria-label"), w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top), headerH: t ? Math.round(t.height) : null, headerMid: t ? Math.round(t.top + t.height / 2) : null, mid: Math.round(b.top + b.height / 2) };
        })(),
      };
    });
    await shot(page, `verify-01-drawer-open--${scheme}-${w}`);
    // focus trap
    let escaped = 0;
    const seen = new Set();
    for (let i = 0; i < 70; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() => {
        const d = document.querySelector("[role=dialog]");
        const a = document.activeElement;
        return [d?.contains(a) ?? false, (a?.getAttribute("aria-label") ?? a?.textContent ?? "").trim().slice(0, 30)];
      });
      if (!inside[0]) escaped++;
      seen.add(inside[1]);
    }
    r.tabEscapes = escaped;
    r.tabStopsSeen = seen.size;
    // focus ring on a row
    r.rowFocus = await page.evaluate(() => {
      const a = document.activeElement;
      const cs = getComputedStyle(a);
      return { el: (a.textContent ?? "").trim().slice(0, 30), boxShadow: cs.boxShadow.slice(0, 80), outline: `${cs.outlineStyle} ${cs.outlineWidth}` };
    });
    await shot(page, `verify-01-drawer-row-focus--${scheme}-${w}`);
    // scroll lock
    await page.mouse.move(20, 400);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(300);
    r.scrollYBefore = y0;
    r.scrollYAfterWheel = await page.evaluate(() => scrollY);
    r.htmlOverflow = await page.evaluate(() => [getComputedStyle(document.documentElement).overflow, getComputedStyle(document.body).overflow]);
    // Escape
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    r.afterEscape = await page.evaluate(() => ({ open: !!document.querySelector("[role=dialog]"), focusOnTrigger: !!document.activeElement?.querySelector?.("svg.lucide-menu"), focused: document.activeElement?.tagName, scrollY }));
    // backdrop click closes
    await trigger.click();
    await dlg.waitFor().catch(() => {});
    await page.waitForTimeout(400);
    await page.mouse.click(8, 300);
    await page.waitForTimeout(600);
    r.afterBackdropClick = { open: (await dlg.count()) > 0 };
    // navigating from the drawer closes it
    await trigger.click();
    await dlg.waitFor().catch(() => {});
    await page.waitForTimeout(300);
    await dlg.locator('a[href="/docs/slots"]').click();
    await page.waitForURL("**/docs/slots", { timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(1200);
    r.afterNavigate = { url: page.url().replace(BASE, ""), open: (await dlg.count()) > 0, scrollY: await page.evaluate(() => scrollY), focus: await page.evaluate(() => document.activeElement?.tagName) };
    r.errors = errors;
    console.log("drawer", key, JSON.stringify(r));
    await ctx.close();
  }
  save("drawer", out);
}

/* ───────────────────────── tables: DOC-22 ───────────────────────── */
if (want("tables")) {
  const out = {};
  const TPAGES = ["api", "theming", "installation", "ics", "persistence", "slots", "registry", "time-zones", "chrome", "quick-add", "keyboard", "views", "settings", "events", "command-palette", "recurrence", "constraints", "controlled-state", "quick-add-input", "timeline", "resources", "design-mode", "optimistic-sync", "quick-start"];
  const { ctx, page } = await open("light", 1440);
  for (const name of TPAGES) {
    await go(page, `/docs/${name}`);
    for (const w of [1440, 1280, 1024, 900, 768, 640, 480, 375, 320]) {
      await page.setViewportSize({ width: w, height: HEIGHTS[w] ?? 900 });
      await page.waitForTimeout(250);
      const m = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        return [...document.querySelectorAll("#nd-page .docs-table")].map((box, i) => {
          const b = box.getBoundingClientRect();
          const sc = box.querySelector("[data-slot=table-container]");
          const table = box.querySelector("table");
          const tr = box.querySelector("tbody tr");
          const stacked = tr ? getComputedStyle(tr).display === "block" : false;
          let worst = 0;
          let worstText = "";
          for (const el of box.querySelectorAll("td, th, code, a, p, span")) {
            const r = el.getBoundingClientRect();
            if (r.width === 0) continue;
            if (getComputedStyle(el).position === "absolute") continue;
            const o = r.right - b.right;
            if (o > worst) {
              worst = o;
              worstText = `${el.tagName.toLowerCase()} "${(el.textContent ?? "").slice(0, 40)}"`;
            }
          }
          const cols = table?.querySelectorAll("thead th").length ?? 0;
          // per-column widths when not stacked
          const colW = stacked ? null : [...(tr?.children ?? [])].map((c) => Math.round(c.getBoundingClientRect().width));
          // code chips that broke across lines
          const wrappedChips = [...box.querySelectorAll("code")].filter((c) => c.getClientRects().length > 1).length;
          return {
            i,
            typetable: box.classList.contains("docs-typetable"),
            boxW: Math.round(b.width),
            stacked,
            cols,
            scrolls: sc ? sc.scrollWidth - sc.clientWidth : 0,
            overflowPx: Math.round(worst),
            worstText: worst > 1 ? worstText : undefined,
            pastViewport: b.right > vw + 1,
            colW,
            chips: box.querySelectorAll("code").length,
            wrappedChips,
            theadDisplay: getComputedStyle(box.querySelector("thead")).position,
          };
        });
      });
      out[`${name}@${w}`] = m;
    }
    const sum = (w) => out[`${name}@${w}`];
    console.log(
      "tables",
      name,
      [1440, 1024, 768, 640, 375, 320].map((w) => `${w}: n=${sum(w).length} stacked=${sum(w).filter((t) => t.stacked).length} scroll=${sum(w).filter((t) => t.scrolls > 1).length} overflow=${sum(w).filter((t) => t.overflowPx > 1).length} wrapChips=${sum(w).reduce((n, t) => n + t.wrappedChips, 0)}`).join(" | "),
    );
  }
  await ctx.close();

  // aria + shots
  for (const [name, w, scheme] of [["api", 375, "light"], ["api", 320, "light"], ["theming", 375, "light"], ["theming", 320, "dark"], ["theming", 768, "light"], ["theming", 1024, "light"], ["theming", 1440, "light"], ["installation", 375, "light"], ["installation", 320, "light"], ["settings", 375, "light"], ["api", 768, "light"], ["keyboard", 375, "dark"]]) {
    const { ctx, page } = await open(scheme, w);
    await go(page, `/docs/${name}`);
    const boxes = page.locator("#nd-page .docs-table");
    const n = await boxes.count();
    // widest-content table = most columns
    const idx = await page.evaluate(() => {
      const all = [...document.querySelectorAll("#nd-page .docs-table")];
      let best = 0;
      all.forEach((b, i) => {
        if (b.querySelectorAll("thead th").length > all[best].querySelectorAll("thead th").length) best = i;
      });
      return best;
    });
    for (const i of [...new Set([0, idx])]) {
      if (i >= n) continue;
      const box = boxes.nth(i);
      await box.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      const bb = await box.boundingBox();
      await shot(page, `verify-02-table-${name}-${i}--${scheme}-${w}`, { clip: { x: 0, y: Math.max(0, bb.y - 60), width: w, height: Math.min(HEIGHTS[w] ?? 900, bb.height + 120) } });
      if (i === idx) {
        const aria = await box.ariaSnapshot().catch((e) => String(e));
        out[`aria:${name}@${w}`] = aria.split("\n").slice(0, 26);
      }
    }
    await ctx.close();
  }
  save("tables", out);
}

/* ───────────────────────── day headers: DOC-21 ───────────────────────── */
if (want("headers")) {
  const out = {};
  const measure = (page) =>
    page.evaluate(() =>
      [...document.querySelectorAll("#nd-page [data-kloq-root], #nd-page [data-cal-canvas]")]
        .filter((n) => n.matches("[data-cal-canvas]"))
        .map((canvas) => {
          const root = canvas.closest("[data-kloq-instance], .kloq-root, [data-kloq]") ?? canvas.parentElement.parentElement.parentElement.parentElement;
          let scope = canvas;
          while (scope && !scope.querySelector("[data-cal-day-header]")) scope = scope.parentElement;
          const heads = [...(scope?.querySelectorAll("[data-cal-day-header]") ?? [])];
          const c = canvas.getBoundingClientRect();
          const n = heads.length || 1;
          const colW = c.width / n;
          const row = heads[0]?.parentElement;
          return {
            box: Math.round(scope?.getBoundingClientRect().width ?? 0),
            days: heads.length,
            canvasW: Math.round(c.width),
            colW: +colW.toFixed(1),
            headerRow: row ? { scrollW: row.scrollWidth, clientW: row.clientWidth } : null,
            maxOffset: +Math.max(0, ...heads.map((h, i) => Math.abs(h.getBoundingClientRect().left - (c.left + i * colW)))).toFixed(1),
            maxWidthDiff: +Math.max(0, ...heads.map((h) => Math.abs(h.getBoundingClientRect().width - colW))).toFixed(1),
            clippedLabels: heads.filter((h) => [...h.children].some((s) => s.scrollWidth > s.clientWidth + 1)).length,
            labels: heads.map((h) => h.textContent).join(" "),
            lastRight: heads.length ? Math.round(heads.at(-1).getBoundingClientRect().right - c.right) : 0,
          };
        }),
    );
  for (const [name, url] of [["home", "/docs"], ["playground", "/docs/playground"], ["views", "/docs/views"], ["quick-start", "/docs/quick-start"], ["constraints", "/docs/constraints"]]) {
    const { ctx, page, errors } = await open("light", 1440);
    await go(page, url);
    for (const w of [1440, 1280, 1100, 1024, 900, 820, 768, 700, 640, 600, 560, 480, 414, 375, 320]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(450);
      const m = await measure(page);
      out[`${name}@${w}`] = m;
      console.log("headers", name, w, JSON.stringify(m.map((x) => ({ box: x.box, d: x.days, off: x.maxOffset, wd: x.maxWidthDiff, clip: x.clippedLabels, row: x.headerRow && x.headerRow.scrollW - x.headerRow.clientW }))));
      if ([1024, 768, 600, 375].includes(w) && (name === "home" || name === "playground")) {
        const el = page.locator("#nd-page [data-cal-canvas]").first();
        await el.scrollIntoViewIfNeeded().catch(() => {});
        await page.waitForTimeout(200);
        await shot(page, `verify-03-headers-${name}--light-${w}`);
      }
    }
    out[`${name}:errors`] = errors;
    await ctx.close();
  }
  save("headers", out);
}

/* ───────────────────────── playground snippet: DOC-35 ───────────────────────── */
if (want("snippet")) {
  const { codeToHtml } = await import("shiki");
  const truth = async (code) => {
    const html = await codeToHtml(code, { lang: "tsx", themes: { light: "github-light", dark: "github-dark" }, defaultColor: false, structure: "inline" });
    const chars = [];
    const re = /<span style="--shiki-light:([^;"]+);--shiki-dark:([^;"]+)[^"]*">([^<]*)<\/span>|<br\s*\/?>|([^<]+)/g;
    const un = (t) => t.replace(/&#x3C;/g, "<").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x26;|&amp;/g, "&").replace(/&quot;|&#x22;/g, '"').replace(/&#x27;/g, "'");
    for (const m of html.matchAll(re)) {
      if (m[0].startsWith("<br")) chars.push(["\n", "", ""]);
      else if (m[3] !== undefined) for (const ch of un(m[3])) chars.push([ch, m[1].toUpperCase(), m[2].toUpperCase()]);
      else for (const ch of un(m[4])) chars.push([ch, "", ""]);
    }
    return chars;
  };
  const DEFAULT_FG = new Set(["#24292E", "#E1E4E8", ""]);
  const out = { states: [], mismatches: [] };
  for (const scheme of ["light", "dark"]) {
    const { ctx, page, errors } = await open(scheme, 1440);
    await go(page, "/docs/playground");
    const pg = page.locator("[data-playground]").first();
    await pg.waitFor({ timeout: 60_000 });
    const read = () =>
      pg.evaluate((root) => {
        const code = root.querySelector("figure pre code");
        const chars = [];
        const lines = [...code.querySelectorAll(":scope > .line")];
        lines.forEach((line, li) => {
          for (const span of line.children) {
            const l = span.style.getPropertyValue("--shiki-light").toUpperCase();
            const d = span.style.getPropertyValue("--shiki-dark").toUpperCase();
            const cs = getComputedStyle(span).color;
            for (const ch of span.textContent) chars.push([ch, l, d, cs]);
          }
          if (li < lines.length - 1) chars.push(["\n", "", "", ""]);
        });
        return { text: chars.map((c) => c[0]).join(""), chars, copyText: root.querySelector("figure pre").textContent };
      });
    const check = async (label) => {
      const got = await read();
      const want = await truth(got.text);
      const bad = [];
      for (let i = 0; i < got.chars.length; i++) {
        const g = got.chars[i];
        const w = want[i];
        if (!w || g[0] !== w[0]) {
          bad.push(`text diverges at ${i}`);
          break;
        }
        if (/\s/.test(g[0])) continue;
        const eq = (a, b) => a === b || (DEFAULT_FG.has(a) && DEFAULT_FG.has(b));
        if (!eq(g[1], w[1]) || !eq(g[2], w[2])) bad.push(`"${g[0]}"@${i} got ${g[1] || "default"}/${g[2] || "default"} want ${w[1]}/${w[2]} ctx "${got.text.slice(Math.max(0, i - 12), i + 12).replace(/\n/g, "⏎")}"`);
      }
      out.states.push({ scheme, label, text: got.text, copyTextEqual: got.copyText === got.text, bad: bad.length });
      if (bad.length) out.mismatches.push({ scheme, label, text: got.text, bad: [...new Set(bad.map((b) => b.replace(/@\d+/, "")))].slice(0, 8) });
      console.log("snippet", scheme, label, JSON.stringify(got.text), bad.length ? "MISMATCH " + bad.slice(0, 3).join(" ; ") : "ok");
      return got;
    };
    const base = await check("default");
    // default text colour vs a server-highlighted block's default text colour
    out[`defaultColor-${scheme}`] = await page.evaluate(() => {
      const pgCode = document.querySelector("[data-playground] figure pre code");
      const pgFig = pgCode.closest("figure");
      const other = [...document.querySelectorAll("#nd-page figure.docs-code")].find((f) => !f.closest("[data-playground]"));
      const firstUnstyled = [...pgCode.querySelectorAll("span span")].find((s) => !s.getAttribute("style"));
      return {
        pg: { fig: getComputedStyle(pgFig).backgroundColor, text: getComputedStyle(firstUnstyled ?? pgCode).color, font: getComputedStyle(pgCode).fontSize + "/" + getComputedStyle(pgCode).lineHeight, cls: pgFig.className.slice(0, 120) },
        serverPunct: (() => {
          const sp = other && [...other.querySelectorAll("pre code span span")].find((x) => /--shiki-light:\s*#24292E/i.test(x.getAttribute("style") ?? ""));
          return sp ? { text: sp.textContent.slice(0, 10), color: getComputedStyle(sp).color } : null;
        })(),
        pgTag: (() => {
          const sp = [...pgCode.querySelectorAll("span span")].find((x) => x.textContent === "Kloq");
          return sp ? getComputedStyle(sp).color : null;
        })(),
        server: other ? { fig: getComputedStyle(other).backgroundColor, text: getComputedStyle(other.querySelector("pre code") ?? other).color, font: getComputedStyle(other.querySelector("pre code")).fontSize + "/" + getComputedStyle(other.querySelector("pre code")).lineHeight, cls: other.className.slice(0, 120) } : null,
      };
    });
    const knobs = pg.locator("[data-playground-knobs]");
    const reset = knobs.getByRole("button", { name: /reset/i });
    // selects: every option of every select, one at a time
    const triggers = knobs.locator("[data-slot=select-trigger]");
    const nSel = await triggers.count();
    for (let s = 0; s < nSel; s++) {
      const t = triggers.nth(s);
      const name = await t.getAttribute("aria-label");
      const pick = async (o) => {
        await t.scrollIntoViewIfNeeded();
        await t.click();
        await page.locator("[role=listbox]:visible").waitFor({ state: "visible", timeout: 10_000 });
        const opts = page.locator("[role=listbox]:visible [role=option]");
        const n = await opts.count();
        await opts.nth(o < 0 ? n - 1 : o).click({ timeout: 10_000 });
        await page.waitForFunction(() => ![...document.querySelectorAll("[role=listbox]")].some((l) => l.getClientRects().length), null, { timeout: 10_000 }).catch(() => {});
        await page.waitForTimeout(200);
        return n;
      };
      const nOpt = await pick(0);
      await check(`${name}#0`);
      for (let o = 1; o < nOpt; o++) {
        await pick(o);
        await check(`${name}#${o}`);
      }
      if (await reset.isEnabled()) await reset.click();
      await page.waitForTimeout(150);
    }
    // switches
    const sw = knobs.locator("[role=switch]");
    for (let i = 0; i < (await sw.count()); i++) {
      await sw.nth(i).click();
      await page.waitForTimeout(200);
      await check(`switch#${i}`);
    }
    // sliders
    const sl = knobs.locator("input[type=range]");
    for (let i = 0; i < (await sl.count()); i++) {
      await sl.nth(i).focus();
      await page.keyboard.press(i === 2 ? "ArrowLeft" : "ArrowRight");
      await page.waitForTimeout(200);
      await check(`slider#${i}`);
    }
    // everything at once: last option of each select on top of the switches/sliders
    for (let s = 0; s < nSel; s++) {
      const t = triggers.nth(s);
      await t.scrollIntoViewIfNeeded();
      await t.click();
      await page.locator("[role=listbox]:visible").waitFor({ state: "visible", timeout: 10_000 });
      await page.locator("[role=listbox]:visible [role=option]").last().click();
      await page.waitForFunction(() => ![...document.querySelectorAll("[role=listbox]")].some((l) => l.getClientRects().length), null, { timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(300);
    await check("all-changed");
    await pg.locator("figure").last().scrollIntoViewIfNeeded();
    await shot(page, `verify-04-playground-snippet-all--${scheme}-1440`, { locator: pg.locator("figure").last() });
    out[`errors-${scheme}`] = errors;
    await ctx.close();
  }
  // /docs/views instance (toolbar + 3 knobs) — the closing-tag form
  {
    const { ctx, page } = await open("light", 1440);
    await go(page, "/docs/views");
    const pg = page.locator("[data-playground]").first();
    const text = await pg.evaluate((root) => [...root.querySelectorAll("figure pre code > .line")].map((l) => [...l.children].map((s) => `${s.textContent}⟨${s.style.getPropertyValue("--shiki-light")}⟩`).join("")).join("\n"));
    out.viewsDefault = text;
    const plain = await pg.evaluate((root) => [...root.querySelectorAll("figure pre code > .line")].map((l) => l.textContent).join("\n"));
    const want = await truth(plain);
    out.viewsTruth = (() => {
      let s = "";
      let cur = null;
      for (const [ch, l] of want) {
        if (ch === "\n") {
          s += "\n";
          cur = null;
          continue;
        }
        if (l !== cur) {
          s += `⟪${l}⟫`;
          cur = l;
        }
        s += ch;
      }
      return s;
    })();
    console.log("snippet views\n" + text + "\n--- shiki\n" + out.viewsTruth);
    await ctx.close();
  }
  save("snippet", out);
}

/* ───────────────────────── new surfaces: search, toc bar, 404 ───────────────────────── */
if (want("surfaces")) {
  const out = {};
  for (const [scheme, w] of [["light", 1440], ["dark", 1440], ["light", 375], ["dark", 375], ["light", 768]]) {
    const key = `${scheme}-${w}`;
    const r = (out[`search-${key}`] = {});
    const { ctx, page, errors } = await open(scheme, w);
    await go(page, "/docs/theming");
    const trigger = w >= 768 ? page.locator("header [data-search-full]") : page.locator("header [data-search]");
    r.trigger = await trigger.evaluate((b) => ({ name: b.getAttribute("aria-label") ?? b.textContent, w: b.offsetWidth, h: b.offsetHeight, haspopup: b.getAttribute("aria-haspopup") }));
    await trigger.focus();
    const t0 = Date.now();
    await page.keyboard.press("Enter");
    const dlg = page.locator("[role=dialog]");
    await dlg.waitFor({ timeout: 30_000 }).catch(() => {});
    r.openMs = Date.now() - t0;
    await page.waitForTimeout(500);
    const state = () =>
      page.evaluate(() => {
        const d = document.querySelector("[role=dialog]");
        if (!d) return null;
        const a = document.activeElement;
        const rc = d.getBoundingClientRect();
        const input = d.querySelector("input[role=combobox]");
        const items = [...d.querySelectorAll("[data-slot=command-item], [role=option]")];
        const hi = items.find((i) => i.hasAttribute("data-highlighted"));
        const lb = d.getAttribute("aria-labelledby");
        return {
          role: d.getAttribute("role"),
          modal: d.getAttribute("aria-modal"),
          name: d.getAttribute("aria-label") ?? (lb ? document.getElementById(lb)?.textContent : null),
          rect: [Math.round(rc.left), Math.round(rc.top), Math.round(rc.width), Math.round(rc.height)],
          fits: rc.left >= 0 && rc.right <= innerWidth && rc.bottom <= innerHeight,
          focus: a === input ? "input" : a?.tagName,
          input: input ? { role: input.getAttribute("role"), label: input.getAttribute("aria-label"), placeholder: input.placeholder, expanded: input.getAttribute("aria-expanded"), controls: !!input.getAttribute("aria-controls"), activedesc: input.getAttribute("aria-activedescendant"), fontSize: getComputedStyle(input).fontSize } : null,
          groups: [...d.querySelectorAll("[data-slot=command-group-label]")].map((g) => g.textContent).slice(0, 6),
          items: items.length,
          itemRoles: [...new Set(items.map((i) => i.getAttribute("role")))],
          first: items.slice(0, 4).map((i) => i.textContent.slice(0, 50)),
          highlighted: hi?.textContent.slice(0, 40) ?? null,
          itemH: items.slice(0, 3).map((i) => Math.round(i.getBoundingClientRect().height)),
          empty: d.querySelector("[data-slot=command-empty]")?.textContent ?? null,
          codeInResults: [...d.querySelectorAll("[data-slot=command-item] code")].slice(0, 2).map((c) => ({ t: c.textContent.slice(0, 20), bg: getComputedStyle(c).backgroundColor, font: getComputedStyle(c).fontFamily.slice(0, 30), cls: c.className })),
          kbd: [...d.querySelectorAll("kbd")].map((k) => k.dataset.slot ?? "raw"),
          footer: d.querySelector("[data-slot=command-footer]")?.textContent ?? null,
        };
      });
    r.empty = await state();
    await shot(page, `verify-05-search-empty--${key}`);
    // keyboard on the Start here list
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    r.afterArrows = (await state())?.highlighted;
    // tab trap
    let esc = 0;
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      if (!(await page.evaluate(() => document.querySelector("[role=dialog]")?.contains(document.activeElement)))) esc++;
    }
    r.tabEscapes = esc;
    await dlg.locator("input[role=combobox]").focus();
    await page.keyboard.type("theme", { delay: 40 });
    await page.waitForFunction(() => document.querySelectorAll("[role=dialog] [data-slot=command-item]").length > 3 && !/Start here/.test(document.querySelector("[role=dialog]")?.textContent ?? ""), null, { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(600);
    r.results = await state();
    r.resultMarks = await page.evaluate(() => {
      const m = document.querySelector("[role=dialog] mark");
      if (!m) return null;
      const cs = getComputedStyle(m);
      return { color: cs.color, deco: cs.textDecorationColor, bg: cs.backgroundColor };
    });
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(150);
    await shot(page, `verify-05-search-results--${key}`);
    // no results
    await dlg.locator("input[role=combobox]").fill("zzzzqqq");
    await page.waitForTimeout(2500);
    r.none = await state();
    await shot(page, `verify-05-search-none--${key}`);
    // Enter on a result navigates and closes
    await dlg.locator("input[role=combobox]").fill("installation");
    await page.waitForFunction(() => [...document.querySelectorAll("[role=dialog] [data-slot=command-item]")].some((i) => /install/i.test(i.textContent)), null, { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(500);
    const hi = (await state())?.highlighted;
    await page.keyboard.press("Enter");
    await page.waitForTimeout(3000);
    r.enter = { highlighted: hi, url: page.url().replace(BASE, ""), open: (await dlg.count()) > 0 };
    // Escape restores focus
    await go(page, "/docs/theming");
    await trigger.focus();
    await page.keyboard.press("Enter");
    await dlg.waitFor().catch(() => {});
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    r.escape = await page.evaluate(() => ({ open: !!document.querySelector("[role=dialog]"), focusOnTrigger: document.activeElement?.hasAttribute("data-search-full") || document.activeElement?.hasAttribute("data-search"), focused: document.activeElement?.tagName }));
    // hotkey
    await page.keyboard.press("Meta+k");
    await page.waitForTimeout(600);
    r.hotkeyOpens = (await dlg.count()) > 0;
    await page.keyboard.press("Meta+k");
    await page.waitForTimeout(600);
    r.hotkeyToggles = (await dlg.count()) === 0;
    r.errors = errors;
    console.log("search", key, JSON.stringify(r));
    await ctx.close();
  }

  // toc bar
  for (const [scheme, w] of [["light", 375], ["dark", 375], ["light", 1024], ["light", 768]]) {
    const key = `${scheme}-${w}`;
    const r = (out[`tocbar-${key}`] = {});
    const { ctx, page, errors } = await open(scheme, w);
    await go(page, "/docs/theming");
    const bar = page.locator("[data-toc-popover]");
    r.present = (await bar.count()) > 0;
    const trig = bar.locator("button").first();
    r.rest = await bar.evaluate((b) => {
      const t = b.querySelector("button");
      const rc = b.getBoundingClientRect();
      return { top: Math.round(rc.top), h: Math.round(rc.height), w: Math.round(rc.width), left: Math.round(rc.left), trigger: { name: t.textContent, expanded: t.getAttribute("aria-expanded"), h: t.offsetHeight, controls: t.getAttribute("aria-controls") }, nav: b.querySelector("nav")?.getAttribute("aria-label"), position: getComputedStyle(b).position };
    });
    await page.evaluate(() => scrollTo(0, 1400));
    await page.waitForTimeout(500);
    r.scrolled = await bar.evaluate((b) => ({ top: Math.round(b.getBoundingClientRect().top), current: b.querySelector("button span:nth-child(2)")?.textContent, bg: getComputedStyle(b.querySelector("nav")).backgroundColor, blur: getComputedStyle(b.querySelector("nav")).backdropFilter }));
    await shot(page, `verify-06-tocbar-scrolled--${key}`, { clip: { x: 0, y: 0, width: w, height: 260 } });
    await trig.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    r.focusRing = await trig.evaluate((t) => getComputedStyle(t).boxShadow.slice(0, 90));
    await shot(page, `verify-06-tocbar-focus--${key}`, { clip: { x: 0, y: 0, width: w, height: 160 } });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    r.open = await bar.evaluate((b) => {
      const t = b.querySelector("button");
      const links = [...b.querySelectorAll("a")];
      const act = links.filter((l) => l.dataset.active === "true");
      const panel = b.querySelector("nav");
      const rc = panel.getBoundingClientRect();
      return { expanded: t.getAttribute("aria-expanded"), links: links.length, active: act.map((l) => l.textContent), activeAriaCurrent: act[0]?.getAttribute("aria-current") ?? null, panelBottom: Math.round(rc.bottom), vh: innerHeight, linkH: links.slice(0, 3).map((l) => Math.round(l.getBoundingClientRect().height)), shadow: getComputedStyle(panel).boxShadow.slice(0, 60), activeBar: act[0] ? getComputedStyle(act[0], "::before").backgroundColor : null };
    });
    await shot(page, `verify-06-tocbar-open--${key}`, { clip: { x: 0, y: 0, width: w, height: Math.min(HEIGHTS[w], 560) } });
    await page.keyboard.press("Tab");
    r.firstLinkFocus = await page.evaluate(() => ({ el: document.activeElement?.textContent?.slice(0, 30), ring: getComputedStyle(document.activeElement).boxShadow.slice(0, 80) }));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    r.escapeCloses = (await trig.getAttribute("aria-expanded")) === "false";
    if (!r.escapeCloses) {
      // outside click?
      await page.mouse.click(w / 2, HEIGHTS[w] - 40);
      await page.waitForTimeout(300);
      r.outsideClickCloses = (await trig.getAttribute("aria-expanded")) === "false";
      if (!r.outsideClickCloses) await trig.click();
    }
    await page.waitForTimeout(200);
    await trig.click();
    await page.waitForTimeout(300);
    const target = bar.locator("a").nth(3);
    const href = await target.getAttribute("href");
    await target.click();
    await page.waitForTimeout(900);
    r.navigate = await page.evaluate((href) => {
      const h = document.getElementById(decodeURIComponent(href.slice(1)));
      const b = document.querySelector("[data-toc-popover]");
      return { hash: location.hash, headingTop: h ? Math.round(h.getBoundingClientRect().top) : null, barBottom: Math.round(b.getBoundingClientRect().bottom), closed: b.querySelector("button").getAttribute("aria-expanded") === "false", focus: document.activeElement?.tagName };
    }, href);
    r.errors = errors;
    console.log("tocbar", key, JSON.stringify(r));
    await ctx.close();
  }

  // 404
  for (const [scheme, w] of [["light", 1440], ["dark", 1440], ["light", 375], ["dark", 375], ["light", 768]]) {
    const key = `${scheme}-${w}`;
    const { ctx, page, errors } = await open(scheme, w);
    const resp = await page.goto(BASE + "/docs/this-page-does-not-exist", { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(800);
    out[`404-${key}`] = await page.evaluate(() => ({
      title: document.title,
      h1: document.querySelector("h1")?.textContent,
      sidebar: !!document.querySelector("#nd-sidebar") && getComputedStyle(document.querySelector("#nd-sidebar")).display !== "none",
      topbar: !!document.querySelector("header nav[aria-label=Primary]"),
      main: document.querySelectorAll("main").length,
      mainId: document.querySelector("main")?.id,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      actions: [...document.querySelectorAll("main a")].map((a) => `${a.textContent}→${a.getAttribute("href")}`),
      activeSidebar: document.querySelector('#nd-sidebar a[data-active="true"]')?.textContent ?? null,
      mainRect: (() => {
        const r = document.querySelector("main").getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.width), Math.round(r.height)];
      })(),
      robots: document.querySelector('meta[name="robots"]')?.content ?? null,
    }));
    out[`404-${key}`].status = resp?.status();
    out[`404-${key}`].errors = errors;
    await shot(page, `verify-07-docs-404--${key}`);
    console.log("404", key, JSON.stringify(out[`404-${key}`]));
    await ctx.close();
  }
  save("surfaces", out);
}

/* ───────────────────────── primitives / shell checks ───────────────────────── */
if (want("prims")) {
  const out = {};
  for (const scheme of ["light", "dark"]) {
    const { ctx, page, errors } = await open(scheme, 1440);
    await page.addInitScript(HELPERS);
    await go(page, "/docs/timeline");
    out[`callouts-${scheme}`] = await page.evaluate(() =>
      [...document.querySelectorAll("#nd-page [data-callout]")].map((c) => {
        const cs = getComputedStyle(c);
        const t = c.querySelector("[data-slot=alert-title]");
        const d = c.querySelector("[data-slot=alert-description]");
        const svg = c.querySelector("svg");
        return { type: c.dataset.callout, role: c.getAttribute("role"), slot: c.dataset.slot, w: Math.round(c.getBoundingClientRect().width), border: cs.borderColor, bg: cs.backgroundColor, radius: cs.borderRadius, icon: svg ? getComputedStyle(svg).color : null, iconContrast: svg ? +window.__h.contrastOf(svg).toFixed(2) : null, title: t?.textContent, titleFont: t ? `${getComputedStyle(t).fontSize}/${getComputedStyle(t).fontWeight}` : null, bodyFont: d ? `${getComputedStyle(d).fontSize}/${getComputedStyle(d).lineHeight}` : null, bodyContrast: d ? +window.__h.contrastOf(d.querySelector("p") ?? d).toFixed(2) : null, codeInBody: d?.querySelector("code") ? getComputedStyle(d.querySelector("code")).fontSize : null };
      }),
    );
    for (const [i, c] of (await page.locator("#nd-page [data-callout]").all()).entries()) {
      await c.scrollIntoViewIfNeeded();
      await shot(page, `verify-08-callout-timeline-${i}--${scheme}-1440`, { locator: c });
    }
    await go(page, "/docs/quick-start");
    for (const [i, c] of (await page.locator("#nd-page [data-callout]").all()).entries()) {
      if (i > 0) break;
      await c.scrollIntoViewIfNeeded();
      await shot(page, `verify-08-callout-note--${scheme}-1440`, { locator: c });
    }
    // table primitive overrides
    await go(page, "/docs/keyboard");
    out[`table-${scheme}`] = await page.evaluate(() => {
      const box = document.querySelector("#nd-page .docs-table");
      const th = box.querySelector("thead th");
      const td = box.querySelector("tbody td");
      const td2 = box.querySelector("tbody td:nth-child(2)");
      const tr = box.querySelector("tbody tr");
      const g = (el, ...p) => Object.fromEntries(p.map((k) => [k, getComputedStyle(el)[k]]));
      return { th: g(th, "height", "paddingLeft", "paddingRight", "paddingTop", "whiteSpace", "lineHeight", "fontSize", "fontFamily", "fontWeight", "color"), td: g(td, "paddingLeft", "paddingTop", "whiteSpace", "lineHeight", "fontSize", "verticalAlign", "color"), td2: g(td2, "color", "fontSize"), tr: g(tr, "borderBottomColor", "borderBottomWidth"), kbdSlots: [...document.querySelectorAll("#nd-page kbd")].map((k) => k.dataset.slot ?? "raw").reduce((a, s) => ((a[s] = (a[s] ?? 0) + 1), a), {}), kbd: (() => {
        const k = document.querySelector("#nd-page kbd");
        return k ? g(k, "fontFamily", "fontSize", "height", "backgroundColor", "color", "borderRadius", "boxShadow", "borderTopWidth") : null;
      })(), kbdInTopbar: (() => {
        const k = document.querySelector("header kbd");
        return k ? g(k, "fontFamily", "fontSize", "height", "backgroundColor", "color", "borderRadius", "boxShadow", "borderTopWidth") : null;
      })() };
    });
    await shot(page, `verify-08-keyboard-prose--${scheme}-1440`, { clip: { x: 256, y: 0, width: 960, height: 900 } });
    // row hover
    const row = page.locator("#nd-page .docs-table tbody tr").first();
    await row.hover();
    out[`table-hover-${scheme}`] = await row.evaluate((r) => getComputedStyle(r).backgroundColor);
    // top bar: heights, active state, install button, buttons
    out[`topbar-${scheme}`] = await page.evaluate(() => {
      const hd = document.querySelector("header");
      return [...hd.querySelectorAll("a, button")].map((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { t: (el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 24), slot: el.dataset.slot ?? null, w: Math.round(r.width), h: Math.round(r.height), font: `${cs.fontSize}/${cs.fontWeight}`, current: el.getAttribute("aria-current"), bg: cs.backgroundColor, color: cs.color, href: el.getAttribute("href") };
      });
    });
    // sidebar/toc type scale
    out[`shell-type-${scheme}`] = await page.evaluate(() => {
      const f = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return `${cs.fontSize}/${cs.lineHeight}/${cs.fontWeight} ${cs.fontFamily.split(",")[0]} ${cs.color} c=${window.__h.contrastOf(el).toFixed(2)}`;
      };
      return { sidebarItem: f("#nd-sidebar a:not([data-active=true])"), sidebarActive: f('#nd-sidebar a[data-active="true"]'), sidebarSep: f("#nd-sidebar nav p, #nd-sidebar [class*=font-mono]"), sidebarIndex: f("#nd-sidebar .text-brand-foreground"), tocItem: f("#nd-toc a:not([data-active=true])"), tocActive: f('#nd-toc a[data-active="true"]'), tocLabel: f("#nd-toc p"), eyebrowIndex: f("#nd-page header .text-brand-foreground"), h1: f("#nd-page h1"), lede: f("#nd-page header p.text-lg"), h2: f("#nd-page .prose h2"), h3: f("#nd-page .prose h3"), p: f("#nd-page .prose > p"), inlineCode: f("#nd-page .prose > p code"), footerVersion: f("#nd-sidebar .border-t span") };
    });
    out[`errors-${scheme}`] = errors;
    console.log("prims", scheme, JSON.stringify(out[`callouts-${scheme}`]), "\n", JSON.stringify(out[`table-${scheme}`]), "\n", JSON.stringify(out[`topbar-${scheme}`]), "\n", JSON.stringify(out[`shell-type-${scheme}`]));
    await ctx.close();
  }
  // copy buttons: titled, untitled, home steps, playground — same primitive, same size?
  for (const [scheme, w, touch] of [["light", 1440, false], ["light", 375, true], ["dark", 375, true]]) {
    const { ctx, page } = await open(scheme, w, { touch });
    await go(page, "/docs/theming");
    const info = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("#nd-page figure.docs-code, #nd-page [data-code-pane]")].slice(0, 12).map((f) => {
          const b = f.querySelector("button");
          const pre = f.querySelector("pre");
          if (!b || !pre) return { noButton: !b };
          const r = b.getBoundingClientRect();
          const p = pre.getBoundingClientRect();
          const cs = getComputedStyle(b);
          const firstLine = pre.querySelector(".line") ?? pre;
          const range = document.createRange();
          range.selectNodeContents(firstLine);
          const t = range.getBoundingClientRect();
          const sc = f.querySelector("[data-slot=scroll-area-viewport]");
          return { titled: !!f.querySelector("figcaption") || f.hasAttribute("data-code-pane"), btn: [Math.round(r.width), Math.round(r.height)], slot: b.dataset.slot, name: b.getAttribute("aria-label"), opacity: cs.opacity, overlapsText: !(r.left >= Math.min(t.right, p.right) || r.right <= t.left || r.top >= t.bottom || r.bottom <= t.top) && !f.querySelector("figcaption"), btnLeft: Math.round(r.left), scrollerRight: sc ? Math.round(sc.getBoundingClientRect().right) : null, scrollable: sc ? sc.scrollWidth > sc.clientWidth + 1 : null, tabindex: sc?.getAttribute("tabindex") ?? null, figW: Math.round(f.getBoundingClientRect().width) };
        }),
      );
    out[`code-${scheme}-${w}`] = await info();
    const untitled = page.locator("#nd-page figure.docs-code:not(:has(figcaption))").first();
    await untitled.scrollIntoViewIfNeeded();
    await shot(page, `verify-09-code-untitled--${scheme}-${w}`, { locator: untitled });
    console.log("code", scheme, w, JSON.stringify(out[`code-${scheme}-${w}`].slice(0, 6)));
    await ctx.close();
  }
  save("prims", out);
}

/* ───────────────────────── focus walk ───────────────────────── */
if (want("focus")) {
  const out = {};
  for (const scheme of ["light", "dark"]) {
    const { ctx, page } = await open(scheme, 1440);
    await page.addInitScript(HELPERS);
    await go(page, "/docs/theming");
    const stops = [];
    const shotFor = {};
    await page.evaluate(() => document.body.focus());
    for (let i = 0; i < (process.env.FOCUS_STOPS ? +process.env.FOCUS_STOPS : 140); i++) {
      await page.keyboard.press("Tab");
      const s = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return null;
        const cs = getComputedStyle(a);
        const kind = a.closest("#nd-sidebar") ? "sidebar" : a.closest("#nd-toc") ? "toc" : a.closest("header.sticky") ? "topbar" : a.closest("#nd-page footer") ? "footer" : a.matches("a[data-card]") ? "heading-anchor" : a.closest("figure") ? "code" : a.closest(".docs-table") ? "table-link" : a.closest(".prose") ? "prose" : a.closest("#nd-page") ? "page" : "other";
        const ringMatch = cs.boxShadow !== "none" && /0px 0px 0px (2|3)px/.test(cs.boxShadow);
        const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 1;
        const parent = a.closest('[class*="has-[a:focus-visible]"]');
        const parentRing = parent ? getComputedStyle(parent).boxShadow : "none";
        let ringColor = null;
        if (outline) ringColor = cs.outlineColor;
        else if (ringMatch) ringColor = cs.boxShadow.split(/,(?![^(]*\))/).map((x) => x.trim()).find((x) => /0px 0px 0px (2|3)px/.test(x))?.match(/^((?:rgba?|oklab|oklch|lab|color)\([^)]+\))/)?.[1] ?? null;
        const bg = window.__h.bgOf(a.parentElement ?? a);
        const rc = ringColor ? window.__h.over(window.__h.parse(ringColor), bg) : null;
        return { kind, tag: a.tagName.toLowerCase(), text: (a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 28), outline: outline ? `${cs.outlineStyle} ${cs.outlineWidth} off ${cs.outlineOffset}` : null, ring: ringMatch, parentRing: parentRing !== "none", ringContrast: rc ? +window.__h.ratio(rc, bg).toFixed(2) : null, w: Math.round(a.getBoundingClientRect().width), h: Math.round(a.getBoundingClientRect().height) };
      });
      if (!s) continue;
      stops.push(s);
      if (!shotFor[s.kind] || (s.kind === "sidebar" && shotFor[s.kind] === 1) ) {
        shotFor[s.kind] = (shotFor[s.kind] ?? 0) + 1;
        if (s.kind !== "sidebar" || shotFor[s.kind] === 2) {
          const box = await page.evaluate(() => {
            const r = document.activeElement.getBoundingClientRect();
            return { x: Math.max(0, r.left - 60), y: Math.max(0, r.top - 50), width: Math.min(innerWidth - Math.max(0, r.left - 60), r.width + 120), height: Math.min(innerHeight - Math.max(0, r.top - 50), r.height + 100) };
          });
          await shot(page, `verify-10-focus-${s.kind}--${scheme}-1440`, { clip: box });
        }
      }
    }
    const byKind = {};
    for (const s of stops) {
      const k = (byKind[s.kind] ??= { n: 0, noIndicator: [], minRingContrast: 99, sample: null });
      k.n++;
      if (!s.outline && !s.ring && !s.parentRing) k.noIndicator.push(`${s.tag} "${s.text}"`);
      if (s.ringContrast != null) k.minRingContrast = Math.min(k.minRingContrast, s.ringContrast);
      k.sample ??= s;
    }
    out[scheme] = { first: stops.slice(0, 4).map((s) => `${s.kind}:${s.text}`), total: stops.length, byKind };
    console.log("focus", scheme, JSON.stringify(out[scheme]));
    // skip link visible when focused + works
    await go(page, "/docs/theming");
    await page.keyboard.press("Tab");
    out[`skip-${scheme}`] = await page.evaluate(() => {
      const a = document.activeElement;
      const r = a.getBoundingClientRect();
      return { text: a.textContent, visible: r.top >= 0 && r.bottom <= innerHeight && r.height > 0, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], target: !!document.querySelector(a.getAttribute("href")) };
    });
    await shot(page, `verify-10-focus-skip-link--${scheme}-1440`, { clip: { x: 0, y: 0, width: 700, height: 120 } });
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    out[`skip-${scheme}`].nextStopKind = await page.evaluate(() => {
      const a = document.activeElement;
      return a.closest("#nd-page") ? "inside article" : a.closest("#nd-sidebar") ? "sidebar" : a.closest("header") ? "header" : a.tagName;
    });
    console.log("skip", scheme, JSON.stringify(out[`skip-${scheme}`]));
    await ctx.close();
  }
  save("focus", out);
}


/* ───────────────────────── misc: views demo, tall-viewport CLS, home, sidebar ───────────────────────── */
if (want("misc")) {
  const out = {};
  // 1. the views playground at desktop widths: what does each defaultView option draw?
  for (const w of [1440, 1920, 1280, 1024]) {
    const { ctx, page } = await open("light", w, { height: w === 1920 ? 1080 : 900 });
    await go(page, "/docs/views");
    const pg = page.locator("[data-playground]").first();
    await pg.scrollIntoViewIfNeeded();
    const read = () =>
      pg.evaluate((root) => {
        const pane = root.querySelector(".grid > div");
        return { paneW: Math.round(pane.getBoundingClientRect().width), dayHeaders: root.querySelectorAll("[data-cal-day-header]").length, switcher: [...root.querySelectorAll("button")].map((b) => b.textContent.trim()).find((t) => /^(Day|Week|Month|Agenda|Year|\d+ days?|3-day|3 days)$/i.test(t)) ?? null, knob: root.querySelector("[data-playground-knobs] [data-slot=select-trigger]")?.textContent, snippet: root.querySelector("figure pre").textContent.replace(/\s+/g, " ") };
      });
    const r = { week: await read() };
    if (w === 1440) {
      await page.evaluate(() => scrollBy(0, -80));
      await shot(page, `verify-13-views-playground-week--light-${w}`);
    }
    const t = pg.locator("[data-playground-knobs] [data-slot=select-trigger]").first();
    for (const [label, idx] of [["3-day", 2], ["day", 0]]) {
      await t.click();
      await page.locator("[role=listbox]:visible [role=option]").nth(idx).click();
      await page.waitForTimeout(700);
      r[label] = await read();
      if (w === 1440 && label === "3-day") await shot(page, `verify-13-views-playground-3day--light-${w}`);
    }
    out[`views-playground@${w}`] = r;
    console.log("views-playground", w, JSON.stringify(r));
    await ctx.close();
  }
  // 2. CLS on a tall viewport, hard load (placeholder → real frame in view)
  for (const [url, w, h] of [["/docs/playground", 1440, 1300], ["/docs/views", 1440, 1300], ["/docs/playground", 1920, 1200], ["/docs/quick-add-input", 1440, 900], ["/docs/playground", 390, 844]]) {
    const { ctx, page } = await open("light", w, { height: h, motion: true });
    await page.addInitScript(() => {
      window.__v = { cls: 0, shifts: [] };
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          if (e.hadRecentInput) continue;
          window.__v.cls += e.value;
          window.__v.shifts.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime), n: (e.sources ?? []).slice(0, 2).map((s) => (s.node?.nodeType === 1 ? `${s.node.tagName.toLowerCase()}.${String(s.node.className).split(/\s+/).slice(0, 2).join(".")} y${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)}` : "?")) });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await go(page, url, { freeze: false });
    await page.waitForTimeout(3000);
    const v = await page.evaluate(() => window.__v);
    out[`cls:${url}@${w}x${h}`] = { cls: +v.cls.toFixed(4), shifts: v.shifts.filter((s) => s.v > 0.001).slice(0, 5) };
    console.log("cls", url, `${w}x${h}`, JSON.stringify(out[`cls:${url}@${w}x${h}`]));
    await ctx.close();
  }
  // 3. docs home: phone layout, calendar toolbar, dark
  for (const [scheme, w] of [["light", 375], ["dark", 375], ["light", 320], ["dark", 1440]]) {
    const { ctx, page, errors } = await open(scheme, w);
    await go(page, "/docs");
    await page.waitForSelector("#nd-page .h-104 [data-cal-day-header]", { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(600);
    out[`home-${scheme}-${w}`] = await page.evaluate(() => {
      const slot = document.querySelector("#nd-page .h-104");
      const bar = slot?.querySelector("[data-kloq-toolbar], [class*=toolbar], header") ?? slot?.firstElementChild?.firstElementChild;
      const btns = [...(slot?.querySelectorAll("button") ?? [])].slice(0, 6).map((b) => `${(b.getAttribute("aria-label") ?? b.textContent).trim().slice(0, 14)}@${Math.round(b.getBoundingClientRect().top - slot.getBoundingClientRect().top)}`);
      const cta = [...document.querySelectorAll("#nd-page section:first-child a[data-slot=button]")].map((a) => `${a.textContent.trim()} ${Math.round(a.getBoundingClientRect().width)}x${Math.round(a.getBoundingClientRect().height)}@${Math.round(a.getBoundingClientRect().left)},${Math.round(a.getBoundingClientRect().top)}`);
      return { slotH: slot ? Math.round(slot.getBoundingClientRect().height) : null, days: slot?.querySelectorAll("[data-cal-day-header]").length, toolbarButtons: btns, cta, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, strip: document.querySelector("#nd-page section:first-child .border-t.py-3")?.textContent };
    });
    out[`home-${scheme}-${w}`].errors = errors;
    console.log("home", scheme, w, JSON.stringify(out[`home-${scheme}-${w}`]));
    await shot(page, `verify-14-home-top--${scheme}-${w}`);
    await ctx.close();
  }
  // 4. sidebar: aria-current, collapse
  {
    const { ctx, page } = await open("light", 1440);
    await go(page, "/docs/theming");
    out.sidebar = await page.evaluate(() => {
      const a = document.querySelector('#nd-sidebar a[data-active="true"]');
      const t = document.querySelector('#nd-toc a[data-active="true"]');
      return { active: a?.textContent, ariaCurrent: a?.getAttribute("aria-current") ?? null, tocAriaCurrent: t?.getAttribute("aria-current") ?? null, aside: document.querySelector("#nd-sidebar")?.tagName, navLabel: document.querySelector("#nd-sidebar nav")?.getAttribute("aria-label"), collapseBtn: [...document.querySelectorAll("#nd-sidebar button")].map((b) => `${b.getAttribute("aria-label")} ${b.offsetWidth}x${b.offsetHeight}`) };
    });
    const before = await page.evaluate(() => Math.round(document.querySelector("#nd-page").getBoundingClientRect().left));
    await page.locator("#nd-sidebar button").last().click();
    await page.waitForTimeout(600);
    out.sidebar.collapsed = await page.evaluate(() => ({ articleLeft: Math.round(document.querySelector("#nd-page").getBoundingClientRect().left), panel: (() => { const p = document.querySelector("[data-sidebar-panel]"); const b = p?.querySelector("button"); return p ? { opacity: getComputedStyle(p).opacity, name: b?.getAttribute("aria-label"), w: b?.offsetWidth, top: Math.round(p.getBoundingClientRect().top) } : null; })(), sidebarFocusable: [...document.querySelectorAll("#nd-sidebar a")].filter((a) => a.tabIndex >= 0 && !a.closest("[inert]")).length, sidebarInert: document.querySelector("#nd-sidebar")?.inert ?? null, sidebarX: Math.round(document.querySelector("#nd-sidebar").getBoundingClientRect().left) }));
    out.sidebar.articleLeftBefore = before;
    await shot(page, "verify-15-sidebar-collapsed--light-1440");
    console.log("sidebar", JSON.stringify(out.sidebar));
    await ctx.close();
  }
  save("misc", out);
}


/* ───────────────────────── final: leftovers ───────────────────────── */
if (want("final")) {
  const out = {};
  // DOC-36: hydration on /docs/constraints when the browser locale differs from the server's
  for (const locale of ["en-GB", "de-DE", "en-US"]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale });
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 240)));
    page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 240)}`));
    await go(page, "/docs/constraints", { freeze: false });
    await page.waitForTimeout(2500);
    out[`constraints-${locale}`] = { errors: [...new Set(errors)], label: await page.evaluate(() => [...document.querySelectorAll("#nd-page .sr-only, #nd-page [aria-label]")].map((e) => e.getAttribute("aria-label") ?? e.textContent).find((t) => /Unavailable/.test(t ?? ""))?.slice(0, 70) ?? null) };
    console.log("constraints", locale, JSON.stringify(out[`constraints-${locale}`]));
    await ctx.close();
  }
  {
    const { ctx, page } = await open("light", 1440);
    await go(page, "/docs/api");
    out.tableLink = await page.evaluate(() => {
      const a = document.querySelector("#nd-page .docs-table a");
      const cs = a && getComputedStyle(a);
      return a ? { text: a.textContent, deco: cs.textDecorationLine, color: cs.color, parent: getComputedStyle(a.parentElement).color } : null;
    });
    out.headingAnchor = await page.evaluate(() => {
      const a = document.querySelector("#nd-page .prose h2 > a[data-card]");
      a.focus();
      return { afterOpacityOnFocus: getComputedStyle(a, "::after").opacity, content: getComputedStyle(a, "::after").content };
    });
    await go(page, "/docs/installation");
    await page.keyboard.press("Tab");
    out.proseLink = await page.evaluate(() => {
      const a = document.querySelector("#nd-page .prose > p a, #nd-page .prose li a");
      return a ? { text: a.textContent.slice(0, 30), deco: getComputedStyle(a).textDecorationLine, decoColor: getComputedStyle(a).textDecorationColor } : null;
    });
    const link = page.locator("#nd-page .prose > p a, #nd-page .prose li a").first();
    if (await link.count()) {
      await link.scrollIntoViewIfNeeded();
      // reach it with the keyboard so :focus-visible applies
      await link.evaluate((a) => {
        const prev = document.createElement("button");
        prev.id = "__probe";
        a.parentElement.insertBefore(prev, a);
        prev.focus();
      });
      await page.keyboard.press("Tab");
      out.proseLinkFocus = await page.evaluate(() => {
        const a = document.activeElement;
        const cs = getComputedStyle(a);
        return { tag: a.tagName, text: a.textContent.slice(0, 30), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset}` };
      });
      const bb = await link.boundingBox();
      await shot(page, "verify-10-focus-prose-link--light-1440", { clip: { x: Math.max(0, bb.x - 80), y: Math.max(0, bb.y - 40), width: 420, height: 100 } });
    }
    await go(page, "/docs/playground");
    out.playgroundSelect = await page.evaluate(() => {
      const t = document.querySelector("[data-playground-knobs] [data-slot=select-trigger]");
      const l = document.querySelector("[data-playground-knobs] .font-mono.text-xs.text-foreground");
      const resets = [...document.querySelectorAll("[data-playground] button")].filter((b) => /reset/i.test(b.textContent)).map((b) => `${b.textContent.trim()} title=${b.getAttribute("title")} aria=${b.getAttribute("aria-label")} ${Math.round(b.getBoundingClientRect().height)}px`);
      return { trigger: `${getComputedStyle(t).fontSize} ${getComputedStyle(t).height}`, label: getComputedStyle(l).fontSize, resets };
    });
    console.log("final", JSON.stringify(out));
    await ctx.close();
  }
  for (const w of [375]) {
    const { ctx, page } = await open("light", w);
    await go(page, "/docs/quick-start");
    const demo = page.locator("[data-doc-demo]").first();
    await demo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    out.docDemo375 = await demo.evaluate((d) => ({ status: d.firstElementChild.textContent, days: d.querySelectorAll("[data-cal-day-header]").length }));
    await shot(page, "verify-16-doc-demo-quick-start--light-375");
    console.log("docdemo", JSON.stringify(out.docDemo375));
    await ctx.close();
  }
  save("final", out);
}


/* ───────────────────────── extra: hydration sequence, search focus, collapsed sidebar, clipboard, link rest ───────────────────────── */
if (want("extra")) {
  const part = (n) => !process.env.EXTRA || process.env.EXTRA.split(",").includes(n);
  const out = fs.existsSync(resultFile("extra")) ? JSON.parse(fs.readFileSync(resultFile("extra"), "utf8")) : {};
  // 1. what the demo frame shows between first paint and settle (server week → fallback → client view)
  for (const [url, w] of part("sequence") ? [["/docs/quick-start", 375], ["/docs/quick-start", 767], ["/docs/quick-start", 800], ["/docs/quick-start", 1024], ["/docs/quick-start", 1440], ["/docs/views", 375], ["/docs/playground", 375], ["/docs/playground", 1440], ["/docs/constraints", 375]] : []) {
    const { ctx, page, errors } = await open("light", w, { motion: true });
    await page.addInitScript(() => {
      window.__f = [];
      const tick = () => {
        const real = document.querySelector("#nd-page [data-playground], #nd-page [data-doc-demo]");
        const pend = document.querySelector("#nd-page .prose > div[aria-hidden=true]");
        const cur = { real: real ? `${real.querySelectorAll("[data-cal-day-header]").length} day header(s), h${Math.round(real.getBoundingClientRect().height)}` : null, placeholder: pend ? `h${Math.round(pend.getBoundingClientRect().height)}` : null, hydrated: !("__kloqDocsSearchArm" in window) };
        const last = window.__f.at(-1);
        if (!last || last.real !== cur.real || last.placeholder !== cur.placeholder || last.hydrated !== cur.hydrated) window.__f.push({ t: Math.round(performance.now()), ...cur });
        requestAnimationFrame(tick);
      };
      document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(tick));
    });
    await go(page, url, { freeze: false });
    await page.waitForTimeout(3500);
    out[`sequence:${url}@${w}`] = { frames: await page.evaluate(() => window.__f), errors };
    console.log("sequence", url, w, JSON.stringify(out[`sequence:${url}@${w}`]));
    await ctx.close();
  }
  if (part("sequence")) {
    const html = await (await fetch(BASE + "/docs/quick-start")).text();
    const i = html.indexOf("data-doc-demo");
    out.serverHtml = { dayHeadersInHtml: (html.match(/data-cal-day-header/g) ?? []).length, demoAt: i, articleAt: html.indexOf('id="nd-page"'), insideHiddenSegment: /<div hidden id="S:\d+">\s*<div data-doc-demo/.test(html), templates: (html.match(/<template id="B:/g) ?? []).length };
    console.log("serverHtml", JSON.stringify(out.serverHtml));
  }
  // 2. search dialog: where focus goes on Tab and after closing
  if (part("search")) {
    const { ctx, page } = await open("light", 1440);
    await go(page, "/docs/theming");
    const who = () =>
      page.evaluate(() => {
        const a = document.activeElement;
        return a === document.body ? "body" : `${a.tagName.toLowerCase()}${a.hasAttribute("data-base-ui-focus-guard") ? "[focus-guard]" : ""}${a.getAttribute("role") ? `[role=${a.getAttribute("role")}]` : ""} "${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 20)}" inDialog=${!!a.closest("[role=dialog]")}`;
      });
    const r = (out.searchFocus = {});
    const trig = page.locator("header [data-search-full]");
    for (const how of ["Enter on the pill (first open)", "Enter on the pill (second open)"]) {
      await trig.focus();
      await page.keyboard.press("Enter");
      await page.locator("[role=dialog]").waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      const onOpen = await who();
      const tabs = [];
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press("Tab");
        tabs.push(await who());
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(700);
      r[how] = { onOpen, tabs, afterEscape: await who() };
    }
    await trig.focus();
    await page.keyboard.press("Enter");
    await page.locator("[role=dialog]").waitFor();
    await page.waitForTimeout(400);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    r["Enter, then Escape straight away"] = { afterEscape: await who() };
    await page.locator("#nd-sidebar a[href='/docs/slots']").focus();
    await page.keyboard.press("Meta+k");
    await page.locator("[role=dialog]").waitFor();
    await page.waitForTimeout(400);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    r["⌘K from a focused sidebar link, Escape"] = { afterEscape: await who() };
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(500);
    await page.locator("header [data-search]").focus();
    await page.keyboard.press("Enter");
    await page.locator("[role=dialog]").waitFor();
    await page.waitForTimeout(400);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    r["375: Enter on the icon button, Escape"] = { afterEscape: await who() };
    console.log("searchFocus", JSON.stringify(r));
    await ctx.close();
  }
  // 3. collapsed sidebar: tab stops that are off screen
  if (part("sidebar")) {
    const { ctx, page } = await open("light", 1440);
    await go(page, "/docs/theming");
    await page.locator("#nd-sidebar button").last().click();
    await page.waitForTimeout(800);
    await page.locator("header a[href='/docs/installation']").focus();
    const stops = [];
    for (let i = 0; i < 46; i++) {
      await page.keyboard.press("Tab");
      stops.push(
        await page.evaluate(() => {
          const a = document.activeElement;
          const r = a.getBoundingClientRect();
          return { text: (a.getAttribute("aria-label") ?? a.textContent).trim().slice(0, 24), inSidebar: !!a.closest("#nd-sidebar"), x: Math.round(r.left), onScreen: r.right > 0 && r.left < innerWidth };
        }),
      );
    }
    out.collapsedSidebar = { offScreenStops: stops.filter((s) => s.inSidebar && !s.onScreen).length, first: stops.slice(0, 3), firstVisible: stops.find((s) => s.onScreen) ?? null, expandButton: await page.evaluate(() => { const b = document.querySelector("[data-sidebar-panel] button"); return { name: b.getAttribute("aria-label"), expanded: b.getAttribute("aria-expanded"), pressed: b.getAttribute("aria-pressed") }; }) };
    console.log("collapsedSidebar", JSON.stringify(out.collapsedSidebar));
    await ctx.close();
  }
  // 4. what the playground's copy button puts on the clipboard
  if (part("clipboard")) {
    const { ctx, page } = await open("light", 1440);
    await go(page, "/docs/views");
    const pg = page.locator("[data-playground]").first();
    await pg.locator("[data-cal-day-header]").first().waitFor({ timeout: 120_000 });
    await pg.locator("[role=switch]").first().click();
    await page.waitForFunction(() => /showWeekNumbers/.test(document.querySelector("[data-playground] figure pre")?.textContent ?? ""), null, { timeout: 30_000 });
    const lines = await pg.evaluate((r) => [...r.querySelectorAll("figure pre code > .line")].map((l) => l.textContent));
    const preHasNewlines = await pg.evaluate((r) => r.querySelector("figure pre").textContent.includes("\n"));
    await pg.locator("figure button").click();
    await page.waitForFunction(() => document.querySelector("[data-playground] figure button")?.getAttribute("aria-label") === "Copied", null, { timeout: 15_000 }).catch(() => {});
    const pgClip = await page.evaluate(() => navigator.clipboard.readText());
    const fig = page.locator("#nd-page .prose > figure.docs-code").first();
    await fig.scrollIntoViewIfNeeded();
    await fig.hover();
    await fig.locator("button").click();
    await page.waitForTimeout(400);
    const serverClip = await page.evaluate(() => navigator.clipboard.readText());
    out.clipboard = { renderedLines: lines, preTextHasNewlines: preHasNewlines, playground: pgClip, playgroundHasNewlines: pgClip.includes("\n"), serverBlockHasNewlines: serverClip.includes("\n"), serverBlock: serverClip.slice(0, 120) };
    console.log("clipboard", JSON.stringify(out.clipboard));
    await ctx.close();
  }
  // 5. a prose link at rest
  for (const scheme of part("link") ? ["light", "dark"] : []) {
    const { ctx, page } = await open(scheme, 1440);
    await page.addInitScript(HELPERS);
    await go(page, "/docs/installation");
    const link = page.locator("#nd-page .prose > p a").first();
    await link.scrollIntoViewIfNeeded();
    out[`proseLink-${scheme}`] = await link.evaluate((a) => {
      const H = window.__h;
      const cs = getComputedStyle(a);
      const bg = H.bgOf(a);
      const body = H.over(H.parse(getComputedStyle(a.parentElement).color), bg);
      const fg = H.over(H.parse(cs.color), bg);
      const deco = H.over(H.parse(cs.textDecorationColor), bg);
      return { text: a.textContent, linkVsBodyText: +H.ratio(fg, body).toFixed(2), underlineVsBackground: +H.ratio(deco, bg).toFixed(2), underline: cs.textDecorationColor, weightSame: cs.fontWeight === getComputedStyle(a.parentElement).fontWeight };
    });
    console.log("proseLink", scheme, JSON.stringify(out[`proseLink-${scheme}`]));
    await ctx.close();
  }
  save("extra", out);
}

/* ───────────────────────── sweep: every page, both schemes, five widths ───────────────────────── */
if (want("sweep")) {
  const out = fs.existsSync(resultFile("sweep")) && process.env.RESUME ? JSON.parse(fs.readFileSync(resultFile("sweep"), "utf8")) : {};
  const filter = process.env.PAGES?.split(",");
  for (const scheme of ["light", "dark"]) {
    const { ctx, page, errors } = await open(scheme, 1440);
    await page.addInitScript(HELPERS);
    for (const p of PAGES) {
      if (filter && !filter.includes(p.name)) continue;
      if (out[`${p.name}:${scheme}:1440`] && process.env.RESUME) continue;
      errors.length = 0;
      try {
        await page.setViewportSize({ width: 1440, height: 900 });
        await go(page, p.url);
      } catch (e) {
        out[`${p.name}:${scheme}:load`] = String(e).slice(0, 200);
        console.log("sweep load failed", p.name, scheme);
        continue;
      }
      for (const w of [1440, 1024, 768, 375, 320]) {
        await page.setViewportSize({ width: w, height: HEIGHTS[w] });
        await page.waitForTimeout(350);
        const m = await page.evaluate(() => {
          const H = window.__h;
          const de = document.documentElement;
          const vw = de.clientWidth;
          const page = document.querySelector("#nd-page") ?? document.querySelector("main");
          // elements past the viewport edge that are not inside a scroller
          const past = [];
          for (const el of page.querySelectorAll("*")) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.right <= vw + 1) continue;
            let n = el.parentElement;
            let inScroller = false;
            while (n && n !== document.body) {
              const cs = getComputedStyle(n);
              if (/(auto|scroll|hidden|clip)/.test(cs.overflowX)) {
                inScroller = true;
                break;
              }
              n = n.parentElement;
            }
            if (!inScroller) past.push(`${H.desc(el)} +${Math.round(r.right - vw)}`);
            if (past.length > 4) break;
          }
          // text contrast inside the article + shell (elements with own text)
          const low = new Map();
          const scan = (root, scope) => {
            if (!root) return;
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let n;
            let count = 0;
            while ((n = walker.nextNode()) && count < 6000) {
              if (!n.nodeValue.trim()) continue;
              const el = n.parentElement;
              if (!el || el.closest("[data-kloq-instance], [data-cal-canvas], [data-playground] > div.grid > div:first-child, [data-doc-demo] > div.bg-background, .h-104, [aria-hidden=true], .sr-only, [data-example-frame], [data-example]")) continue;
              const cs = getComputedStyle(el);
              if (cs.visibility === "hidden" || cs.opacity === "0") continue;
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) continue;
              count++;
              const c = H.contrastOf(el);
              const size = parseFloat(cs.fontSize);
              const big = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700);
              if (c < (big ? 3 : 4.5)) {
                const key = `${scope}|${cs.color}|${H.bgOf(el).slice(0, 3).map(Math.round).join(",")}`;
                const cur = low.get(key) ?? { scope, ratio: +c.toFixed(2), n: 0, size, sample: `${H.desc(el)} "${n.nodeValue.trim().slice(0, 30)}"`, inCode: !!el.closest("figure.docs-code, [data-code-pane]") };
                cur.n++;
                low.set(key, cur);
              }
            }
          };
          scan(page, "article");
          scan(document.querySelector("#nd-sidebar"), "sidebar");
          scan(document.querySelector("#nd-toc"), "toc");
          scan(document.querySelector("header.sticky"), "topbar");
          scan(document.querySelector("[data-toc-popover]"), "tocbar");
          // small targets in shell chrome + standalone controls
          const small = [];
          for (const el of document.querySelectorAll("header.sticky a, header.sticky button, #nd-sidebar a, #nd-sidebar button, #nd-toc a, [data-toc-popover] button, #nd-page footer a, #nd-page button, [data-sidebar-panel] button")) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            if (el.closest("[data-cal-canvas], [data-kloq-instance], .h-104, [data-example-frame], [data-playground] > div.grid > div:first-child, [data-doc-demo] > div.bg-background")) continue;
            if (r.height < 24 || r.width < 24) small.push(`${H.desc(el)} "${(el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 20)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
          }
          const codeBlocks = [...page.querySelectorAll("figure.docs-code")];
          const prose = page.querySelector(".prose");
          const first = prose?.firstElementChild;
          return {
            overflow: de.scrollWidth - de.clientWidth,
            past,
            low: [...low.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 8),
            small: [...new Set(small)].slice(0, 8),
            h1: (() => {
              const h = page.querySelector("h1");
              return h ? `${getComputedStyle(h).fontSize} lines=${Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight))}` : null;
            })(),
            h1Count: document.querySelectorAll("h1").length,
            firstChild: first ? `${first.tagName.toLowerCase()} mt=${getComputedStyle(first).marginTop}` : null,
            code: { n: codeBlocks.length, tabbable: codeBlocks.filter((f) => f.querySelector("[data-slot=scroll-area-viewport]")?.tabIndex === 0).length, scrollable: codeBlocks.filter((f) => { const s = f.querySelector("[data-slot=scroll-area-viewport]"); return s && (s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1); }).length, regions: page.querySelectorAll("figure [role=region]").length },
            tables: [...page.querySelectorAll(".docs-table")].filter((b) => { const s = b.querySelector("[data-slot=table-container]"); return s && s.scrollWidth > s.clientWidth + 1; }).length,
            landmarks: { nav: [...document.querySelectorAll("nav")].filter((n) => n.getBoundingClientRect().width > 0).map((n) => n.getAttribute("aria-label")), main: document.querySelectorAll("main").length },
            tocbar: (() => { const b = document.querySelector("[data-toc-popover]"); return b && getComputedStyle(b).display !== "none" ? Math.round(b.getBoundingClientRect().height) : null; })(),
            toc: !!document.querySelector("#nd-toc") && getComputedStyle(document.querySelector("#nd-toc")).display !== "none",
            docH: de.scrollHeight,
          };
        });
        out[`${p.name}:${scheme}:${w}`] = m;
        if ((scheme === "dark" && w === 375) || (scheme === "light" && w === 768) || (scheme === "dark" && w === 1024) || (scheme === "light" && w === 320)) {
          await page.evaluate(() => scrollTo(0, 0));
          await shot(page, `verify-20-${p.name}-full--${scheme}-${w}`, { fullPage: true });
        }
      }
      out[`${p.name}:${scheme}:errors`] = [...new Set(errors)];
      const k = (w) => out[`${p.name}:${scheme}:${w}`];
      console.log("sweep", scheme, p.name, [1440, 1024, 768, 375, 320].map((w) => `${w}: of=${k(w).overflow} past=${k(w).past.length} low=${k(w).low.length} small=${k(w).small.length}`).join(" | "), "err", errors.length);
      save("sweep", out);
    }
    await ctx.close();
  }
  save("sweep", out);
}

await browser.close();
