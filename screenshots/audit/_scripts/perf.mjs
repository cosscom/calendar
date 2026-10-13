// kloq perf baseline. Re-runnable; later rounds compare against round-1/perf/metrics.json.
//
//   PERF_URL=http://localhost:3218 ROUND=1 node screenshots/audit/_scripts/perf.mjs
//
// PERF_URL must be a PRODUCTION server (`next build && next start -p 3218`), not `next dev`.
// Env:
//   ROUND   round number (default 1) -> screenshots/audit/round-$ROUND/perf/
//   RUNS    samples per measurement, median reported (default 3)
//   PARTS   comma list of: site,lib,stress,shots,lighthouse,react (default site,lib,stress)
//           `react` needs a `next build --profile --no-mangling` server; it writes react.json
//   ROUTES  override the site route list
//   MODES   comma list of desktop,cpu4x,mobile (default all three)
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.PERF_URL ?? "http://localhost:3218";
const ROUND = process.env.ROUND ?? "1";
const RUNS = Number(process.env.RUNS ?? 3);
const PARTS = (process.env.PARTS ?? "site,lib,stress").split(",");
const OUT = join(here, "..", `round-${ROUND}`, "perf");
mkdirSync(OUT, { recursive: true });

const ROUTES = (process.env.ROUTES ??
  "/,/demo,/docs,/docs/api,/docs/playground,/docs/examples/room-booking,/tools/timezones,/tools/spring-easing,/waitlist,/compare"
).split(",");

const MODES = {
  desktop: { cpu: 1, net: null, viewport: { width: 1440, height: 900 } },
  cpu4x: { cpu: 4, net: null, viewport: { width: 1440, height: 900 } },
  // Lighthouse's simulated-mobile shape: 4x CPU, 1.6 Mbps down / 750 kbps up / 150 ms RTT
  mobile: {
    cpu: 4,
    net: { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
    viewport: { width: 390, height: 844 },
  },
};
const RUN_MODES = (process.env.MODES ?? "desktop,cpu4x,mobile").split(",");

/** One scripted interaction per route (the "INP-ish" number), plus the scheme toggle everywhere. */
const INTERACTIONS = {
  "/": (p) => p.getByRole("button", { name: /^Next / }).first().click(),
  "/demo": (p) => p.getByRole("button", { name: /^Next / }).first().click(),
  "/docs": (p) => p.getByRole("button", { name: /^Search/ }).first().click(),
  "/docs/api": (p) => p.getByRole("button", { name: /^Search/ }).first().click(),
  "/docs/playground": (p) => p.getByRole("button", { name: /^Next / }).first().click(),
  "/docs/examples/room-booking": (p) => p.getByRole("button", { name: "Next timeline" }).first().click(),
  "/tools/timezones": (p) => p.getByRole("button", { name: "London 09:00" }).first().click(),
  "/tools/spring-easing": (p) => p.getByRole("button", { name: "loose" }).first().click(),
  "/waitlist": async (p) => {
    await p.getByPlaceholder("Ada Lovelace").click();
    await p.keyboard.type("a");
  },
  "/compare": null,
};

const median = (xs) => {
  const v = xs.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
// one decimal for milliseconds and bytes; four for sub-1 values such as CLS
const r1 = (n) => (n == null ? null : Math.abs(n) < 1 ? Math.round(n * 10000) / 10000 : Math.round(n * 10) / 10);
/** Median of every numeric leaf across same-shaped sample objects. */
function medianOf(samples) {
  const first = samples.find((s) => s != null);
  if (first == null) return null;
  if (typeof first === "number") return r1(median(samples));
  if (typeof first !== "object" || Array.isArray(first)) return first;
  const out = {};
  for (const k of Object.keys(first)) out[k] = medianOf(samples.map((s) => (s ? s[k] : undefined)));
  return out;
}

/** Installed before any page script: web-vitals-style observers + a hydration probe. */
function initScript() {
  localStorage.setItem("kloq-demo-onboarded", "1");
  const P = (window.__perf = {
    lcp: 0, lcpEl: "", lcpSize: 0, cls: 0, shifts: [], long: [], events: [], fcp: 0,
    hydrateStart: 0, hydrated: 0, frames: null,
  });
  const desc = (n) => {
    if (!n || n.nodeType !== 1) return "";
    const c = typeof n.className === "string" ? n.className.split(/\s+/).slice(0, 4).join(".") : "";
    return `${n.tagName.toLowerCase()}${n.id ? "#" + n.id : ""}${c ? "." + c : ""}`.slice(0, 120);
  };
  const obs = (type, fn, extra) => {
    try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch {}
  };
  obs("largest-contentful-paint", (e) => { P.lcp = e.startTime; P.lcpEl = desc(e.element); P.lcpSize = e.size; });
  obs("layout-shift", (e) => {
    if (e.hadRecentInput) return;
    P.cls += e.value;
    P.shifts.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), nodes: (e.sources || []).slice(0, 3).map((s) => desc(s.node)) });
  });
  obs("longtask", (e) => P.long.push({ t: e.startTime, d: e.duration }));
  obs("paint", (e) => { if (e.name === "first-contentful-paint") P.fcp = e.startTime; });
  obs("event", (e) => { if (e.interactionId) P.events.push({ n: e.name, t: e.startTime, d: e.duration, id: e.interactionId }); }, { durationThreshold: 16 });

  // React attaches __reactFiber$ to a DOM node when it hydrates it; __reactContainer$ marks hydrateRoot().
  const hasKey = (n, prefix) => { for (const k in n) if (k.startsWith(prefix)) return true; return false; };
  const iv = setInterval(() => {
    if (!P.hydrateStart && hasKey(document, "__reactContainer$")) P.hydrateStart = performance.now();
    if (!document.body) return;
    const els = document.body.querySelectorAll("a,button,input");
    if (!els.length) return;
    if (hasKey(els[0], "__reactFiber$") && hasKey(els[els.length - 1], "__reactFiber$")) {
      P.hydrated = performance.now();
      clearInterval(iv);
    }
  }, 4);

  // frame recorder for the runtime scenarios
  window.__frames = {
    on: false, last: 0, deltas: [],
    start() { this.on = true; this.deltas = []; this.last = 0; const tick = (t) => { if (!this.on) return; if (this.last) this.deltas.push(t - this.last); this.last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); },
    stop() { this.on = false; return this.deltas; },
  };
}

/** Counts React commits and which components rendered, DevTools-style. Needs --profile --no-mangling for names/durations. */
function reactHookScript() {
  const R = (window.__react = { commits: 0, renders: {}, parentOnly: {}, unstableProps: {}, mounts: 0 });
  const nameOf = (f) => {
    const t = f.type;
    if (!t) return null;
    if (typeof t === "function") return t.displayName || t.name || "Anonymous";
    if (typeof t === "object") {
      if (t.displayName) return t.displayName;
      const inner = t.render || t.type;
      if (typeof inner === "function") return inner.displayName || inner.name || "Anonymous";
      if (inner && typeof inner === "object") { const i2 = inner.render || inner.type; if (typeof i2 === "function") return i2.displayName || i2.name || "Anonymous"; }
    }
    return null;
  };
  const COMPONENT = new Set([0, 1, 11, 14, 15]);
  const shallow = (a, b, changed) => {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    let eq = true;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) if (!Object.is(a[k], b[k])) { eq = false; changed.push(k + ":" + typeof b[k]); }
    return eq;
  };
  const stateEq = (a, b) => {
    for (; a && b; a = a.next, b = b.next) if (a.queue && b.queue && !Object.is(a.memoizedState, b.memoizedState)) return false;
    return true;
  };
  const ctxEq = (a, b) => {
    let x = a && a.firstContext, y = b && b.firstContext;
    for (; x && y; x = x.next, y = y.next) if (!Object.is(x.memoizedValue, y.memoizedValue)) return false;
    return true;
  };
  const bump = (o, k, self) => { const e = (o[k] ??= { n: 0, ms: 0 }); e.n++; e.ms += self || 0; };
  const visit = (f) => {
    for (; f; f = f.sibling) {
      const prev = f.alternate;
      if (COMPONENT.has(f.tag)) {
        const name = nameOf(f);
        if (name) {
          if (!prev) R.mounts++;
          else if (f.flags & 1) {
            const self = f.selfBaseDuration || 0;
            bump(R.renders, name, self);
            const changed = [];
            const propsSame = shallow(prev.memoizedProps, f.memoizedProps, changed);
            const isClass = f.tag === 1;
            const sSame = isClass ? prev.memoizedState === f.memoizedState : stateEq(prev.memoizedState, f.memoizedState);
            const cSame = ctxEq(prev.dependencies, f.dependencies);
            if (sSame && cSame) {
              if (propsSame) bump(R.parentOnly, name, self);
              else {
                const idOnly = changed.filter((c) => /:(function|object)$/.test(c));
                if (idOnly.length === changed.length) for (const c of idOnly) bump(R.unstableProps, name + "." + c.split(":")[0], 0);
              }
            }
          }
        }
      }
      if (!prev || f.child !== prev.child) visit(f.child);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map(), supportsFiber: true, isDisabled: false,
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, setStrictMode() {},
    onCommitFiberRoot(_id, root) { try { R.commits++; visit(root.current); } catch (e) { R.error = String(e); } },
  };
  window.__reactReset = () => { R.commits = 0; R.renders = {}; R.parentOnly = {}; R.unstableProps = {}; R.mounts = 0; };
}

async function open(browser, mode, { react = false } = {}) {
  const m = MODES[mode];
  const ctx = await browser.newContext({ viewport: m.viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Performance.enable");
  if (m.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: m.cpu });
  if (m.net) await cdp.send("Network.emulateNetworkConditions", m.net);
  await page.addInitScript(initScript);
  if (react) await page.addInitScript(reactHookScript);
  const errors = [];
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
  return { ctx, page, cdp, errors };
}

function trackNetwork(cdp) {
  const reqs = new Map();
  let inflight = 0, lastActivity = Date.now();
  cdp.on("Network.requestWillBeSent", (e) => { if (!reqs.has(e.requestId)) inflight++; reqs.set(e.requestId, { url: e.request.url, type: e.type, decoded: 0, encoded: 0, done: false }); lastActivity = Date.now(); });
  cdp.on("Network.responseReceived", (e) => { const r = reqs.get(e.requestId); if (r) { r.type = e.type; r.status = e.response.status; r.fromCache = e.response.fromDiskCache; } });
  cdp.on("Network.dataReceived", (e) => { const r = reqs.get(e.requestId); if (r) r.decoded += e.dataLength; lastActivity = Date.now(); });
  const fin = (e) => { const r = reqs.get(e.requestId); if (r && !r.done) { r.done = true; r.encoded = e.encodedDataLength ?? 0; inflight--; } lastActivity = Date.now(); };
  cdp.on("Network.loadingFinished", fin);
  cdp.on("Network.loadingFailed", fin);
  return {
    reqs,
    async idle(quietMs = 700, maxMs = 20000) {
      const t0 = Date.now();
      while (Date.now() - t0 < maxMs) {
        if (inflight <= 0 && Date.now() - lastActivity > quietMs) return;
        await new Promise((r) => setTimeout(r, 50));
      }
    },
    summary() {
      const kinds = { Document: "document", Script: "js", Stylesheet: "css", Font: "font", Image: "image", Fetch: "fetch", XHR: "fetch", Media: "media" };
      const out = { requests: 0, transferred: 0, decoded: 0 };
      for (const k of ["document", "js", "css", "font", "image", "fetch", "media", "other"]) out[k] = { n: 0, transferred: 0, decoded: 0 };
      for (const r of reqs.values()) {
        if (r.url.startsWith("data:")) continue;
        const k = kinds[r.type] ?? "other";
        out.requests++; out.transferred += r.encoded; out.decoded += r.decoded;
        out[k].n++; out[k].transferred += r.encoded; out[k].decoded += r.decoded;
      }
      return out;
    },
    biggest(n = 8) {
      return [...reqs.values()].filter((r) => !r.url.startsWith("data:")).sort((a, b) => b.decoded - a.decoded).slice(0, n)
        .map((r) => ({ url: r.url.replace(BASE, ""), type: r.type, transferred: r.encoded, decoded: r.decoded }));
    },
  };
}

async function cdpMetrics(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  return {
    script_ms: m.ScriptDuration * 1000, layout_ms: m.LayoutDuration * 1000, style_ms: m.RecalcStyleDuration * 1000,
    task_ms: m.TaskDuration * 1000, layouts: m.LayoutCount, style_recalcs: m.RecalcStyleCount,
    heap_mb: m.JSHeapUsedSize / 1048576, nodes: m.Nodes, listeners: m.JSEventListeners,
  };
}
const delta = (a, b) => ({
  script_ms: b.script_ms - a.script_ms, layout_ms: b.layout_ms - a.layout_ms, style_ms: b.style_ms - a.style_ms,
  task_ms: b.task_ms - a.task_ms, layouts: b.layouts - a.layouts, style_recalcs: b.style_recalcs - a.style_recalcs,
});

const settle = (page, ms = 250) => page.evaluate((ms) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, ms)))), ms);

/** Measure one interaction: Event Timing duration (the INP ingredient) + main-thread work it caused. */
async function interaction(page, cdp, fn) {
  await page.evaluate(() => { window.__perf.events = []; window.__perf.long = []; });
  const before = await cdpMetrics(cdp);
  const t0 = Date.now();
  await fn(page);
  await settle(page, 400);
  const after = await cdpMetrics(cdp);
  const ev = await page.evaluate(() => ({ events: window.__perf.events, long: window.__perf.long }));
  const d = delta(before, after);
  return {
    inp_ms: ev.events.length ? Math.max(...ev.events.map((e) => e.d)) : 8, // <16ms is below the Event Timing threshold; 8 = "under one frame"
    script_ms: d.script_ms, layout_ms: d.layout_ms, style_ms: d.style_ms, layouts: d.layouts, style_recalcs: d.style_recalcs,
    long_tasks: ev.long.length, long_ms: ev.long.reduce((s, l) => s + l.d, 0), wall_ms: Date.now() - t0,
  };
}

async function measureRoute(browser, route, mode) {
  const { ctx, page, cdp, errors } = await open(browser, mode);
  const net = trackNetwork(cdp);
  try {
    await page.goto(BASE + route, { waitUntil: "load", timeout: 120000 });
    await net.idle();
    await settle(page, 1200);
    await net.idle(400);
    const load = await cdpMetrics(cdp);
    const vit = await page.evaluate(() => {
      const P = window.__perf;
      const nav = performance.getEntriesByType("navigation")[0];
      const afterFcp = P.long.filter((l) => l.t + l.d > P.fcp);
      return {
        ttfb_ms: nav.responseStart, dcl_ms: nav.domContentLoadedEventEnd, load_ms: nav.loadEventEnd,
        fcp_ms: P.fcp, lcp_ms: P.lcp, lcp_el: P.lcpEl, cls: +P.cls.toFixed(4),
        shifts: P.shifts.sort((a, b) => b.v - a.v).slice(0, 4),
        tbt_ms: afterFcp.reduce((s, l) => s + Math.max(0, l.d - 50), 0),
        long_tasks: P.long.length, long_ms: P.long.reduce((s, l) => s + l.d, 0), longest_ms: Math.max(0, ...P.long.map((l) => l.d)),
        hydrate_start_ms: P.hydrateStart, hydrated_ms: P.hydrated, hydrate_span_ms: P.hydrated && P.hydrateStart ? P.hydrated - P.hydrateStart : null,
        overflow_x: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        dom_nodes: document.querySelectorAll("*").length,
      };
    });
    const network = net.summary();
    const biggest = net.biggest();
    const out = { ...vit, main: load, network, biggest, errors: [...errors] };
    if (INTERACTIONS[route]) {
      try { out.interaction = await interaction(page, cdp, INTERACTIONS[route]); } catch (e) { out.interaction_error = String(e).slice(0, 160); }
      // close whatever the interaction opened (the docs search dialog covers the header)
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(250);
    }
    try {
      out.scheme_toggle = await interaction(page, cdp, (p) => p.getByRole("button", { name: /^Switch to (dark|light)/ }).first().click({ timeout: 4000 }));
    } catch { out.scheme_toggle = null; }
    return out;
  } finally {
    await ctx.close();
  }
}

/* ---------- library runtime at /demo ---------- */

async function pickEvent(page) {
  return page.evaluate(() => {
    const els = [...document.querySelectorAll("[data-cal-event]")].filter((e) => e.querySelector('[data-resize-edge="end"]'));
    const ok = els.map((e) => ({ id: e.getAttribute("data-cal-event"), b: e.getBoundingClientRect() }))
      .filter((x) => !/standup|sync/.test(x.id) && x.b.height >= 28 && x.b.top > 140 && x.b.bottom < innerHeight - 40)
      .sort((a, b) => b.b.height - a.b.height)[0];
    if (!ok) return null;
    const grid = document.querySelector("[data-cal-event]").closest("[data-craft],[class*=cal-]")?.getBoundingClientRect();
    return { id: ok.id, x: ok.b.x, y: ok.b.y, w: ok.b.width, h: ok.b.height, vw: innerWidth, vh: innerHeight, grid: grid && { x: grid.x, w: grid.width } };
  });
}

async function scenario(page, cdp, fn, { react = false } = {}) {
  await page.evaluate(() => { window.__perf.events = []; window.__perf.long = []; window.__frames.start(); window.__reactReset?.(); });
  const before = await cdpMetrics(cdp);
  const t0 = Date.now();
  await fn();
  const wall = Date.now() - t0;
  await settle(page, 350);
  const after = await cdpMetrics(cdp);
  const r = await page.evaluate(() => ({ frames: window.__frames.stop(), events: window.__perf.events, long: window.__perf.long, react: window.__react ?? null }));
  const d = delta(before, after);
  const frames = r.frames;
  const sorted = [...frames].sort((a, b) => a - b);
  const budget = Math.min(16.667, Math.max(8.333, sorted.length ? sorted[sorted.length >> 1] : 16.667));
  const out = {
    wall_ms: wall,
    script_ms: d.script_ms, layout_ms: d.layout_ms, style_ms: d.style_ms, task_ms: d.task_ms,
    layouts: d.layouts, style_recalcs: d.style_recalcs,
    long_tasks: r.long.length, long_ms: r.long.reduce((s, l) => s + l.d, 0), longest_task_ms: Math.max(0, ...r.long.map((l) => l.d)),
    // rAF cadence is whatever the host display gives headless Chromium (60 or 120 Hz), so the
    // budget is taken from the sample itself rather than assumed.
    frames: frames.length,
    frame_budget_ms: budget,
    dropped_frames: frames.reduce((s, f) => s + Math.max(0, Math.round(f / budget) - 1), 0),
    frames_over_33ms: frames.filter((f) => f > 33.4).length,
    frames_over_50ms: frames.filter((f) => f > 50).length,
    frame_p95_ms: sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0,
    frame_max_ms: sorted.length ? sorted[sorted.length - 1] : 0,
    inp_ms: r.events.length ? Math.max(...r.events.map((e) => e.d)) : 8,
    heap_mb: after.heap_mb, live_nodes: after.nodes, listeners: after.listeners,
  };
  if (react && r.react) {
    const top = (o, n = 14) => Object.entries(o).sort((a, b) => b[1].n - a[1].n).slice(0, n).map(([k, v]) => ({ name: k, renders: v.n, self_ms: r1(v.ms) }));
    const sum = (o) => Object.values(o).reduce((s, v) => s + v.n, 0);
    out.react = {
      commits: r.react.commits, mounts: r.react.mounts,
      component_renders: sum(r.react.renders), parent_only_renders: sum(r.react.parentOnly),
      top_renders: top(r.react.renders), top_parent_only: top(r.react.parentOnly), unstable_props: top(r.react.unstableProps, 20).map(({ name, renders }) => ({ prop: name, times: renders })),
      error: r.react.error,
    };
  }
  return out;
}

const switchView = async (page, name) => {
  await page.getByRole("button", { name: /calendar view/i }).first().click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${name}`) }).click();
  await page.waitForTimeout(650);
};

async function libRun(browser, mode, url, { react = false, stress = false } = {}) {
  const { ctx, page, cdp, errors } = await open(browser, mode, { react });
  const res = {};
  const step = async (name, fn) => {
    try { res[name] = await scenario(page, cdp, fn, { react }); } catch (e) { res[name] = { error: String(e).slice(0, 200) }; }
  };
  try {
    const t0 = Date.now();
    await page.goto(BASE + url, { waitUntil: "load", timeout: 120000 });
    await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 120000 });
    const firstEvent = Date.now() - t0;
    await settle(page, 1200);
    const m = await cdpMetrics(cdp);
    const v = await page.evaluate(() => ({ long: window.__perf.long, lcp: window.__perf.lcp, react: window.__react ?? null, events: document.querySelectorAll("[data-cal-event]").length }));
    res.a_mount = {
      first_event_ms: firstEvent, script_ms: m.script_ms, layout_ms: m.layout_ms, style_ms: m.style_ms, task_ms: m.task_ms,
      layouts: m.layouts, style_recalcs: m.style_recalcs, long_tasks: v.long.length, long_ms: v.long.reduce((s, l) => s + l.d, 0),
      longest_task_ms: Math.max(0, ...v.long.map((l) => l.d)), lcp_ms: v.lcp, heap_mb: m.heap_mb, live_nodes: m.nodes, listeners: m.listeners, event_blocks: v.events,
      ...(react && v.react ? { react: { commits: v.react.commits, mounts: v.react.mounts, component_renders: Object.values(v.react.renders).reduce((s, x) => s + x.n, 0), parent_only_renders: Object.values(v.react.parentOnly).reduce((s, x) => s + x.n, 0), top_renders: Object.entries(v.react.renders).sort((a, b) => b[1].n - a[1].n).slice(0, 12).map(([k, x]) => ({ name: k, renders: x.n, self_ms: r1(x.ms) })) } } : {}),
    };

    const next = page.getByRole("button", { name: /^Next/ }).first();
    const prev = page.getByRole("button", { name: /^Previous/ }).first();
    const there_and_back = (n, wait) => async () => {
      for (let i = 0; i < n; i++) { await next.click(); await page.waitForTimeout(wait); }
      for (let i = 0; i < n; i++) { await prev.click(); await page.waitForTimeout(wait); }
    };
    const palette = async (text) => {
      await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
      await page.getByRole("dialog", { name: /command menu/i }).waitFor({ timeout: 5000 });
      await page.waitForTimeout(300);
      if (text) await page.keyboard.type(text, { delay: 40 });
    };

    await step("b1_view_week_to_month", () => switchView(page, "Month"));
    if (!stress) await step("c_month_nav_5_next_5_prev", there_and_back(5, 240));
    await step("b2_view_month_to_year", () => switchView(page, "Year"));
    if (!stress) {
      await step("c_year_nav_3_next_3_prev", there_and_back(3, 300));
      await step("g3_palette_open_and_type_21_chars_over_year_view", () => palette("lunch tomorrow at 1pm"));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
    await step("b3_view_year_to_agenda", () => switchView(page, "Schedule"));
    await step("b4_view_agenda_to_week", () => switchView(page, "Week"));
    // month/year stepping moved the anchor; the seed events live in the current week
    await page.getByRole("button", { name: /^today$/i }).first().click().catch(() => {});
    await page.waitForTimeout(500);

    await step("c_nav_next_x10", async () => { for (let i = 0; i < 10; i++) { await next.click(); await page.waitForTimeout(220); } });
    await step("c_nav_prev_x10", async () => { for (let i = 0; i < 10; i++) { await prev.click(); await page.waitForTimeout(220); } });

    const ev = await pickEvent(page);
    res.target_event = ev && ev.id;
    if (ev) {
      const cx = ev.x + ev.w / 2, cy = ev.y + Math.min(ev.h / 2, 20);
      await step("d_drag_2s", async () => {
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        const N = 120; // ~2s at one move per frame
        for (let i = 1; i <= N; i++) {
          const t = i / N;
          const x = cx + Math.sin(t * Math.PI * 2) * Math.min(420, ev.vw * 0.3);
          const y = cy + Math.sin(t * Math.PI * 4) * 140;
          await page.mouse.move(x, Math.max(160, Math.min(ev.vh - 60, y)));
          await page.waitForTimeout(12);
        }
        await page.mouse.move(cx + 6, cy + 30);
        await page.mouse.up();
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);

      const ev2 = (await pickEvent(page)) ?? ev;
      const hx = ev2.x + ev2.w / 2, hy = ev2.y + ev2.h - 2;
      await step("e_resize_1s", async () => {
        await page.mouse.move(hx, hy - 10);
        await page.mouse.move(hx, hy);
        await page.mouse.down();
        for (let i = 1; i <= 60; i++) {
          await page.mouse.move(hx, hy + Math.sin((i / 60) * Math.PI) * 160);
          await page.waitForTimeout(12);
        }
        await page.mouse.move(hx, hy + 32);
        await page.mouse.up();
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }

    if (!stress) {
      const target = page.locator("[data-cal-event]").filter({ has: page.locator('[data-resize-edge="end"]') }).first();
      await step("f1_open_event_panel", async () => { await target.click(); await page.getByRole("dialog", { name: /event details/i }).waitFor({ timeout: 5000 }); await page.waitForTimeout(300); });
      await step("f2_type_title_20_chars", async () => {
        const title = page.getByRole("dialog", { name: /event details/i }).locator("input,textarea").first();
        await title.click();
        await page.keyboard.type("Quarterly planning 01", { delay: 40 });
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);

      await step("g1_open_command_palette", () => palette(""));
      await step("g2_type_palette_21_chars", () => page.keyboard.type("lunch tomorrow at 1pm", { delay: 40 }));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    } else {
      await step("h_stress_week_to_month", () => switchView(page, "Month"));
      await step("h_stress_month_next_x5", async () => { for (let i = 0; i < 5; i++) { await next.click(); await page.waitForTimeout(260); } });
      await step("h_stress_month_to_year", () => switchView(page, "Year"));
    }
    res.errors = [...errors];
    return res;
  } finally {
    await ctx.close();
  }
}

/** Median across runs for each scenario; react data is taken from the first run (deterministic counts). */
function mergeLib(runs) {
  const out = {};
  for (const k of Object.keys(runs[0])) {
    const vals = runs.map((r) => r[k]);
    if (k === "errors" || k === "target_event") { out[k] = vals[0]; continue; }
    if (vals.some((v) => v && v.error)) { out[k] = vals.find((v) => v && v.error); continue; }
    const react = vals[0]?.react;
    out[k] = medianOf(vals.map((v) => { if (!v) return v; const { react: _r, ...rest } = v; return rest; }));
    if (react) out[k].react = react;
  }
  return out;
}

const metricsPath = join(OUT, "metrics.json");
const metrics = existsSync(metricsPath) ? JSON.parse(readFileSync(metricsPath, "utf8")) : {};
metrics.meta = {
  ...(metrics.meta ?? {}), round: Number(ROUND), base: BASE, runs: RUNS, date: new Date().toISOString(),
  modes: MODES, note: "medians of RUNS cold-cache loads; local `next start` serves gzip (Vercel serves brotli, so transferred bytes there are ~15-20% lower); inp_ms=8 means below the 16 ms Event Timing threshold",
};
const save = () => writeFileSync(metricsPath, JSON.stringify(metrics, null, 2));

const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
try {
  if (PARTS.includes("site")) {
    metrics.site ??= {};
    for (const route of ROUTES) {
      metrics.site[route] ??= {};
      for (const mode of RUN_MODES) {
        const samples = [];
        for (let i = 0; i < RUNS; i++) {
          const t = Date.now();
          samples.push(await measureRoute(browser, route, mode));
          process.stderr.write(`  . ${route} ${mode} #${i} ${Date.now() - t}ms\n`);
        }
        const med = medianOf(samples.map(({ shifts, biggest, errors, lcp_el, ...n }) => n));
        metrics.site[route][mode] = { ...med, lcp_el: samples[0].lcp_el, top_shifts: samples[0].shifts, biggest: samples[0].biggest, errors: samples[0].errors, interaction_error: samples[0].interaction_error };
        const s = metrics.site[route][mode];
        console.log(`${route} [${mode}] js=${(s.network.js.transferred / 1024).toFixed(0)}/${(s.network.js.decoded / 1024).toFixed(0)}kB css=${(s.network.css.transferred / 1024).toFixed(0)}/${(s.network.css.decoded / 1024).toFixed(0)}kB req=${s.network.requests} LCP=${s.lcp_ms} CLS=${s.cls} TBT=${s.tbt_ms} script=${s.main.script_ms} hyd=${s.hydrated_ms} inp=${s.interaction?.inp_ms ?? "-"} toggle=${s.scheme_toggle?.inp_ms ?? "-"}`);
        save();
      }
    }
  }
  if (PARTS.includes("lib")) {
    metrics.library_runtime ??= {};
    for (const mode of ["desktop", "cpu4x"]) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) runs.push(await libRun(browser, mode, "/demo"));
      metrics.library_runtime[mode] = mergeLib(runs);
      for (const [k, v] of Object.entries(metrics.library_runtime[mode])) if (v && v.script_ms != null) console.log(`lib[${mode}] ${k}: script=${v.script_ms} layout=${v.layout_ms}(${v.layouts}) style=${v.style_ms}(${v.style_recalcs}) long=${v.long_tasks}/${v.long_ms}ms dropped=${v.dropped_frames ?? "-"}@${v.frame_budget_ms ?? "-"} >33ms=${v.frames_over_33ms ?? "-"} max=${v.frame_max_ms ?? "-"} inp=${v.inp_ms ?? "-"}`); else if (v && v.error) console.log(`lib[${mode}] ${k}: ERROR ${v.error}`);
      save();
    }
  }
  if (PARTS.includes("stress")) {
    metrics.library_stress ??= {};
    for (const n of (process.env.STRESS ?? "2000,20000").split(",")) {
      for (const mode of ["desktop", "cpu4x"]) {
        const runs = [];
        for (let i = 0; i < Math.min(RUNS, 3); i++) runs.push(await libRun(browser, mode, `/demo?events=${n}`, { stress: true }));
        (metrics.library_stress[n] ??= {})[mode] = mergeLib(runs);
        for (const [k, v] of Object.entries(metrics.library_stress[n][mode])) if (v && v.script_ms != null) console.log(`stress[${n}][${mode}] ${k}: script=${v.script_ms} layout=${v.layout_ms}(${v.layouts}) style=${v.style_ms} long=${v.long_tasks}/${v.long_ms}ms dropped=${v.dropped_frames ?? "-"} first=${v.first_event_ms ?? "-"} nodes=${v.live_nodes ?? "-"}`); else if (v && v.error) console.log(`stress[${n}][${mode}] ${k}: ERROR ${v.error}`);
        save();
      }
    }
  }
  if (PARTS.includes("shots")) {
    // CLS evidence: /demo at 390px, server HTML (JS off) vs after hydration
    for (const [name, js] of [["01-demo-server-html-before-hydration--light-390.png", false], ["02-demo-after-hydration--light-390.png", true]]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: js, colorScheme: "light" });
      const page = await ctx.newPage();
      await page.addInitScript(() => localStorage.setItem("kloq-demo-onboarded", "1"));
      await page.goto(BASE + "/demo", { waitUntil: "load" });
      await page.waitForTimeout(js ? 1500 : 300);
      await page.screenshot({ path: join(OUT, name) });
      await ctx.close();
    }
  }
  if (PARTS.includes("lighthouse")) {
    // LIGHTHOUSE_BIN=/path/to/node_modules/.bin/lighthouse (skipped when unset)
    const bin = process.env.LIGHTHOUSE_BIN;
    if (bin) {
      const { execFileSync } = await import("node:child_process");
      metrics.lighthouse ??= {};
      for (const route of (process.env.LH_ROUTES ?? "/,/demo,/docs,/compare").split(",")) {
        try {
          const raw = execFileSync(bin, [BASE + route, "--only-categories=performance", "--output=json", "--quiet", "--chrome-flags=--headless=new"], { env: { ...process.env, CHROME_PATH: chromium.executablePath() }, maxBuffer: 64 * 1024 * 1024, timeout: 120000 }).toString();
          const lh = JSON.parse(raw);
          const a = lh.audits;
          metrics.lighthouse[route] = {
            preset: "mobile (simulated slow 4G, 4x CPU)", score: Math.round(lh.categories.performance.score * 100),
            fcp_ms: r1(a["first-contentful-paint"].numericValue), lcp_ms: r1(a["largest-contentful-paint"].numericValue),
            tbt_ms: r1(a["total-blocking-time"].numericValue), cls: +a["cumulative-layout-shift"].numericValue.toFixed(3),
            speed_index_ms: r1(a["speed-index"].numericValue), tti_ms: r1(a.interactive?.numericValue),
            unused_js_bytes: a["unused-javascript"]?.details?.overallSavingsBytes ?? null,
            unused_css_bytes: a["unused-css-rules"]?.details?.overallSavingsBytes ?? null,
            total_byte_weight: a["total-byte-weight"]?.numericValue ?? null,
            mainthread_ms: r1(a["mainthread-work-breakdown"]?.numericValue), bootup_ms: r1(a["bootup-time"]?.numericValue),
          };
          console.log("lighthouse", route, JSON.stringify(metrics.lighthouse[route]));
          save();
        } catch (e) { metrics.lighthouse[route] = { error: String(e).slice(0, 200) }; }
      }
    }
  }
  if (PARTS.includes("react")) {
    const run = await libRun(browser, "desktop", "/demo", { react: true });
    const stress = await libRun(browser, "desktop", "/demo?events=2000", { react: true, stress: true });
    const pick = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v && v.react).map(([k, v]) => [k, v.react]));
    writeFileSync(join(OUT, "react.json"), JSON.stringify({ round: Number(ROUND), note: "from a `next build --profile --no-mangling` server; counts are per scenario, parent_only = rendered with identical props/state/context", demo: pick(run), stress_2000: pick(stress) }, null, 2));
    for (const [k, v] of Object.entries(pick(run))) console.log(`react ${k}: commits=${v.commits} renders=${v.component_renders} parentOnly=${v.parent_only_renders} mounts=${v.mounts}`);
  }
} finally {
  await browser.close();
  save();
}
