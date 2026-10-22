#!/usr/bin/env node
/**
 * Sync-engine benchmark: the localStorage demo (`/demo`, what shipped before)
 * against the Zero demo (`/demo/zero`). Drives real Chromium through
 * Playwright and reports medians over N iterations.
 *
 *   npm run bench:sync              # 5 iterations
 *   npm run bench:sync -- --n 10    # more
 *   npm run bench:sync -- --json    # machine-readable
 *
 * Both servers must be up: `npm run dev` and `npm run zero` (see ZERO.md).
 *
 * What is measured, per engine:
 *   cold load      navigation start → first event block visible, fresh profile
 *   warm load      same, second navigation in the same profile (Zero: IndexedDB replica)
 *   drop → paint   mouse-up → the dragged block's aria-label carries the new time
 *   durable        mouse-up → the persistence medium holds the change
 *                    localStorage: the stored payload (in-page poll, 5 ms)
 *                    Zero: server ack of the mutation (in-page, `window.__kloqSync`)
 *                  Both from mouse-up. kloq commits after its settle spring (~200 ms),
 *                  then localStorage batches writes for a further 300 ms.
 *                    Zero: row visible via Postgres read (HTTP poll, 10 ms — includes the poll)
 *   cross-tab      mouse-up in tab A → tab B's block carries the new time (Zero only;
 *                  the localStorage path has no cross-tab propagation)
 *   load @ N       cold load with N synthetic events (`/demo?events=N` vs a seeded table)
 */
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? dflt : args[i + 1];
};
const N = Number(flag("n", 5));
const BASE = flag("url", process.env.KLOQ_URL ?? "http://localhost:3000");
const JSON_OUT = args.includes("--json");
const SCALES = (flag("scales", "2000,10000")).split(",").map(Number).filter(Boolean);

const median = (xs) => {
  const s = [...xs].filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const fmt = (ms) => (Number.isFinite(ms) ? `${ms.toFixed(ms < 10 ? 1 : 0)} ms` : "n/a");

const DEEP = '[data-cal-event="seed-deep"]';

async function api(path, init) {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json();
}

async function newPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("kloq-demo-onboarded", "1"));
  const page = await ctx.newPage();
  return { ctx, page };
}

/** navigation → first block visible, in ms */
async function timeLoad(page, url, selector = "[data-cal-event]") {
  const t0 = Date.now();
  await page.goto(url);
  await page.locator(selector).first().waitFor({ state: "visible", timeout: 60_000 });
  return Date.now() - t0;
}

/** Arm an in-page watcher that stamps when the block's aria-label changes. */
async function armLabelWatch(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const label = el?.getAttribute("aria-label");
    window.__bench = { t0: 0, paint: 0, label };
    const obs = new MutationObserver(() => {
      const now = document.querySelector(sel)?.getAttribute("aria-label");
      if (now && now !== window.__bench.label && !window.__bench.paint) {
        window.__bench.paint = performance.now();
        obs.disconnect();
      }
    });
    obs.observe(el.parentElement ?? document.body, { attributes: true, subtree: true, attributeFilter: ["aria-label"] });
  }, selector);
}

/** Drag seed-deep by `minutes`; returns in-page performance.now() at mouse-up. */
async function drag(page, minutes) {
  const canvas = page.locator('[data-craft="intent-threshold"]').first();
  const box = await canvas.boundingBox();
  const pxPerMin = box.height / (24 * 60);
  const b = await page.locator(DEEP).boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + Math.min(12, b.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 8, { steps: 2 });
  await page.mouse.move(x, y + minutes * pxPerMin, { steps: 10 });
  await page.waitForTimeout(120);
  const t0 = await page.evaluate(() => (window.__bench.t0 = performance.now()));
  await page.mouse.up();
  return t0;
}

async function waitPaint(page) {
  await page.waitForFunction(() => window.__bench.paint > 0, null, { timeout: 5000 });
  return page.evaluate(() => window.__bench.paint - window.__bench.t0);
}

/* ---------- localStorage path ---------- */
async function benchLocal(browser) {
  const out = { cold: [], warm: [], paint: [], durable: [] };
  for (let i = 0; i < N; i++) {
    const { ctx, page } = await newPage(browser);
    out.cold.push(await timeLoad(page, `${BASE}/demo`, DEEP));
    out.warm.push(await timeLoad(page, `${BASE}/demo`, DEEP));
    // nothing is written until the first commit, so `before` is usually null
    const key = "kloq:events:v2";
    const before = await page.evaluate((k) => localStorage.getItem(k), key);
    await armLabelWatch(page, DEEP);
    await drag(page, 60);
    out.paint.push(await waitPaint(page));
    // in-page poll of the stored payload, 5 ms resolution
    const durable = await page.evaluate(
      async ({ k, before }) => {
        for (;;) {
          if (localStorage.getItem(k) !== before) return performance.now() - window.__bench.t0;
          if (performance.now() - window.__bench.t0 > 10_000) return NaN;
          await new Promise((r) => setTimeout(r, 5));
        }
      },
      { k: key, before },
    );
    out.durable.push(durable);
    await ctx.close();
  }
  return out;
}

/* ---------- Zero path ---------- */
async function benchZero(browser) {
  const out = { cold: [], warm: [], paint: [], ack: [], durable: [], crossTab: [] };
  // reset to the seed set once; the client seeds an empty table
  await api("/api/zero/events", { method: "DELETE" });
  {
    const { ctx, page } = await newPage(browser);
    await timeLoad(page, `${BASE}/demo/zero`, DEEP);
    await page.waitForTimeout(500);
    await ctx.close();
  }
  for (let i = 0; i < N; i++) {
    const { ctx, page } = await newPage(browser);
    const { ctx: ctxB, page: pageB } = await newPage(browser);
    out.cold.push(await timeLoad(page, `${BASE}/demo/zero`, DEEP));
    out.warm.push(await timeLoad(page, `${BASE}/demo/zero`, DEEP));
    await page.waitForSelector('[data-zero-status="live"]');
    await timeLoad(pageB, `${BASE}/demo/zero`, DEEP);
    await pageB.waitForSelector('[data-zero-status="live"]');

    const row = (await api("/api/zero/events?id=seed-deep")).events[0];
    await armLabelWatch(page, DEEP);
    await armLabelWatch(pageB, DEEP);
    await drag(page, i % 2 ? -60 : 60); // alternate so the block stays on screen across runs
    const upA = await page.evaluate(() => performance.timeOrigin + window.__bench.t0);

    // Postgres-visible: HTTP poll at 10 ms from mouse-up (the poll interval is inside the number)
    for (;;) {
      const now = (await api("/api/zero/events?id=seed-deep")).events[0];
      if (now.start !== row.start) break;
      if (Date.now() - upA > 10_000) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    out.durable.push(Date.now() - upA);
    out.paint.push(await waitPaint(page));

    // server ack as the page saw it
    await page.waitForFunction(() => (window.__kloqSync?.commits.length ?? 0) > 0, null, { timeout: 10_000 });
    // from mouse-up, like the localStorage number: kloq commits after its settle spring
    const ack = await page.evaluate(() => {
      const s = window.__kloqSync.commits.at(-1);
      return s.at + s.server - window.__bench.t0;
    });
    out.ack.push(ack);

    // cross-tab: B's label flips
    await pageB.waitForFunction(() => window.__bench.paint > 0, null, { timeout: 10_000 });
    const paintB = await pageB.evaluate(() => performance.timeOrigin + window.__bench.paint);
    out.crossTab.push(paintB - upA);

    await ctx.close();
    await ctxB.close();
  }
  return out;
}

/* ---------- scale: cold load with N events ---------- */
async function benchScale(browser, count) {
  const local = [];
  const zero = [];
  await api("/api/zero/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ count }) });
  // let zero-cache replicate the bulk insert before timing the client
  await new Promise((r) => setTimeout(r, 1500));
  for (let i = 0; i < Math.min(N, 3); i++) {
    {
      const { ctx, page } = await newPage(browser);
      local.push(await timeLoad(page, `${BASE}/demo?events=${count}`));
      await ctx.close();
    }
    {
      const { ctx, page } = await newPage(browser);
      const t0 = Date.now();
      await page.goto(`${BASE}/demo/zero`);
      await page.locator("[data-cal-event]").first().waitFor({ state: "visible", timeout: 120_000 });
      // first block is not the whole table: wait for the synced count to catch up
      await page.waitForFunction((n) => (document.querySelector("[data-zero-status]")?.textContent ?? "").includes(n.toLocaleString()), count, { timeout: 120_000 });
      zero.push(Date.now() - t0);
      await ctx.close();
    }
  }
  // back to the seed set for anyone using the page afterwards
  await api("/api/zero/events", { method: "DELETE" });
  return { local, zero };
}

const browser = await chromium.launch();
try {
  const zeroUp = await fetch(process.env.NEXT_PUBLIC_ZERO_CACHE_URL ?? "http://localhost:4848").then((r) => r.ok).catch(() => false);
  if (!zeroUp) throw new Error("zero-cache not listening — `npm run zero`");

  const local = await benchLocal(browser);
  const zero = await benchZero(browser);
  const scale = {};
  for (const n of SCALES) scale[n] = await benchScale(browser, n);

  const rows = [
    ["cold load (seed set)", median(local.cold), median(zero.cold)],
    ["warm load (seed set)", median(local.warm), median(zero.warm)],
    ["drop → paint", median(local.paint), median(zero.paint)],
    ["durable: medium holds it", median(local.durable), median(zero.ack)],
    ["durable: Postgres read-back", NaN, median(zero.durable)],
    ["cross-tab propagation", NaN, median(zero.crossTab)],
    ...SCALES.map((n) => [`cold load @ ${n.toLocaleString()} events`, median(scale[n].local), median(scale[n].zero)]),
  ];
  if (JSON_OUT) {
    console.log(JSON.stringify({ n: N, local, zero, scale }, null, 2));
  } else {
    console.log(`\nsync benchmark — median of ${N} (scale rows: ${Math.min(N, 3)})\n`);
    console.log(`| metric | localStorage (before) | Zero |`);
    console.log(`|---|---:|---:|`);
    for (const [name, a, b] of rows) console.log(`| ${name} | ${fmt(a)} | ${fmt(b)} |`);
    console.log();
  }
} finally {
  await browser.close();
}
