// Round-2 independent re-audit probes for `kloq-timeline-design`.
//
//   PROBE=layout,select,keys,bars,panel,focus,hint,hero,hero2,dmtl,perf,storage,consistency,extras node screenshots/audit/_scripts/verify-kloq-timeline-design.mjs
//   (module-level registries: npx tsx screenshots/audit/_scripts/verify-kloq-timeline-design-scope.mts)
//   ONLY=light-1440,dark-375   limit scheme-width combos
//   MOTION=reduce|allow|both   (default both where a probe supports it)
//
// Writes verify-*.png and verify-<probe>.json into screenshots/audit/round-2/kloq-timeline-design/.
// Read-only against the dev server; never touches the fixer's files.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "../round-2/kloq-timeline-design");
const PROBES = new Set((process.env.PROBE ?? "layout").split(","));
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const MOTION = process.env.MOTION ?? "both";
const SIZES = { 320: 640, 375: 812, 768: 1024, 1024: 768, 1440: 900 };

const browser = await chromium.launch();

async function open(scheme, w, { reduced = false, init, touch = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: SIZES[w] },
    colorScheme: scheme,
    reducedMotion: reduced ? "reduce" : "no-preference",
    deviceScaleFactor: 1,
    hasTouch: touch,
  });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("kloq-demo-onboarded", "1");
      localStorage.setItem("kloq-scheme", s);
    } catch {}
  }, scheme);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message.slice(0, 240)}`));
  page.on("console", (c) => {
    if (c.type() === "error") errors.push(`console ${page.url()}: ${c.text().slice(0, 240)}`);
  });
  const tag = `${scheme}-${w}${reduced ? "-reduced" : ""}`;
  const shot = (name, opts = {}) => page.screenshot({ path: `${OUT}/verify-${name}--${tag}.png`, ...opts });
  const hydrated = (sel) =>
    page.waitForFunction(
      (sel) => {
        const el = document.querySelector(sel);
        return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps") || k.startsWith("__reactFiber"));
      },
      sel,
      { timeout: 90000 },
    );
  const go = async (url, waitFor) => {
    await page.goto(`${BASE}${url}`, { timeout: 120000, waitUntil: "load" });
    if (waitFor) {
      await page.locator(waitFor).first().waitFor({ state: "visible", timeout: 90000 });
      await hydrated(waitFor);
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
  };
  const center = async (sel = '[data-slot="timeline"]') => {
    await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(150);
  };
  return { ctx, page, errors, tag, shot, go, center, hydrated };
}

const combos = (widths, { motion = false } = {}) => {
  const out = [];
  for (const scheme of ["light", "dark"])
    for (const w of widths) {
      if (ONLY && !ONLY.has(`${scheme}-${w}`)) continue;
      const modes = !motion ? [false] : MOTION === "reduce" ? [true] : MOTION === "allow" ? [false] : [false, true];
      for (const reduced of modes) out.push({ scheme, w, reduced });
    }
  return out;
};

const save = (name, data) => {
  const f = `${OUT}/verify-${name}.json`;
  const prev = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  fs.writeFileSync(f, JSON.stringify({ ...prev, ...data }, null, 1));
};
const POOL = Number(process.env.POOL ?? 4);
async function pool(items, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(POOL, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

// free gutter to click, to close a quick-create panel without discarding the booking
const settle = async (page) => {
  const free = await page.evaluate(() => {
    for (const g of [...document.querySelectorAll('[data-slot="resource-gutter"]')].reverse()) {
      const r = g.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (g.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    return null;
  });
  if (free) await page.mouse.click(free.x, free.y);
  await page.waitForTimeout(400);
};

/* ───────────────────────────── layout: TLD-01/02/03/10/21/22 ───────────────────────────── */

const measureAt = () => {
  const tl = document.querySelector('[data-slot="timeline"]');
  const sc = tl.querySelector('[data-slot="timeline-scroll"]');
  const sr = sc.getBoundingClientRect();
  const header = tl.querySelector('[data-slot="timeline-header"]');
  const hr = header.getBoundingClientRect();
  const gutters = [...tl.querySelectorAll('[data-slot="resource-gutter"]')];
  const rows = [...tl.querySelectorAll('[data-slot="timeline-row"]')];
  const lanes = [...tl.querySelectorAll('[data-slot="timeline-lane"]')];
  const top = (x, y) => document.elementFromPoint(x, y);
  const visible = (r) => r.right > sr.left && r.left < sr.right && r.bottom > sr.top && r.top < sr.bottom;
  const g0 = gutters[0].getBoundingClientRect();
  const gutterRight = g0.right;

  // bars / now line that horizontally intersect the gutter column, or vertically the header band
  const paintOver = [];
  const marks = [...tl.querySelectorAll("[data-cal-event], [data-slot='timeline-now'], [data-cal-more]")];
  for (const el of marks) {
    const r = el.getBoundingClientRect();
    if (!visible(r)) continue;
    // under the gutter
    if (r.left < gutterRight - 1 && r.right > sr.left + 1) {
      const x = Math.min(gutterRight - 2, Math.max(sr.left + 2, (Math.max(r.left, sr.left) + Math.min(r.right, gutterRight)) / 2));
      const y = Math.max(hr.bottom + 2, Math.min(sr.bottom - 2, r.top + Math.min(r.height / 2, 8)));
      const t = top(x, y);
      const ok = !!t && !!t.closest('[data-slot="resource-gutter"], [data-slot="timeline-header"]');
      if (!ok) paintOver.push({ what: el.dataset.calEvent ?? el.dataset.slot ?? "more", over: "gutter", top: t ? (t.dataset.slot ?? t.dataset.calEvent ?? t.tagName) : null });
    }
    // under the header
    if (r.top < hr.bottom - 1 && r.bottom > sr.top) {
      const x = Math.max(gutterRight + 2, Math.min(sr.right - 2, r.left + Math.min(r.width / 2, 8)));
      const y = Math.max(hr.top + 2, Math.min(hr.bottom - 2, (Math.max(r.top, hr.top) + Math.min(r.bottom, hr.bottom)) / 2));
      const t = top(x, y);
      const ok = !!t && !!t.closest('[data-slot="timeline-header"]');
      if (!ok) paintOver.push({ what: el.dataset.calEvent ?? el.dataset.slot ?? "more", over: "header", top: t ? (t.dataset.slot ?? t.dataset.calEvent ?? t.tagName) : null });
    }
  }

  const tickSpans = [...header.querySelectorAll('[data-slot="timeline-ticks"] span')];
  const daySpans = [...header.querySelectorAll('[data-slot="timeline-days"] span')];
  const labelInfo = (spans) => {
    const rs = spans.map((s) => ({ t: s.textContent, r: s.getBoundingClientRect(), lh: parseFloat(getComputedStyle(s).lineHeight) }));
    let collide = 0, wrapped = 0, clipped = 0;
    for (let i = 0; i < rs.length; i++) {
      if (rs[i].r.height > rs[i].lh * 1.5) wrapped++;
      if (i + 1 < rs.length && rs[i].r.right > rs[i + 1].r.left + 0.5 && Math.abs(rs[i].r.top - rs[i + 1].r.top) < 4) collide++;
    }
    // the last label must fit inside the track
    const strip = spans[0]?.closest('[data-slot="timeline-ticks"], [data-slot="timeline-days"]')?.getBoundingClientRect();
    if (strip) for (const x of rs) if (x.r.right > strip.right + 0.5) clipped++;
    return { n: rs.length, first: rs.slice(0, 6).map((x) => x.t), last: rs.slice(-2).map((x) => x.t), collide, wrapped, clipped };
  };
  const tick0 = tickSpans[0]?.getBoundingClientRect();
  const lane0 = lanes[0].getBoundingClientRect();
  const row0 = rows[0].getBoundingClientRect();
  const filler = lanes[0].lastElementChild.getBoundingClientRect();
  // gutter label legible: the label text element is the top element at its own centre
  const labelsOnTop = gutters.filter((g) => {
    const s = g.querySelector("span").getBoundingClientRect();
    if (s.bottom < hr.bottom || s.top > sr.bottom) return true; // scrolled away vertically, not this check
    const t = top(s.left + Math.min(s.width / 2, 10), s.top + s.height / 2);
    return !!t && g.contains(t);
  }).length;
  return {
    scroll: { left: sc.scrollLeft, top: sc.scrollTop, scrollW: sc.scrollWidth, clientW: sc.clientWidth, scrollH: sc.scrollHeight, clientH: sc.clientHeight },
    headerTop: Math.round(hr.top - sr.top),
    headerH: Math.round(hr.height),
    tick0x: tick0 ? Math.round(tick0.left) : null,
    row0x: Math.round(row0.left),
    gutterLeftOffset: Math.round(g0.left - sr.left),
    gutterW: Math.round(g0.width),
    gutterLabelsOnTop: `${labelsOnTop}/${gutters.length}`,
    gutterLabelW: Math.round(gutters[0].querySelector("span").getBoundingClientRect().width),
    gutterLabelsTruncated: gutters.map((g) => [...g.querySelectorAll("span")].map((s) => (s.scrollWidth > s.clientWidth + 1 ? `${s.textContent}!` : null)).filter(Boolean)).flat(),
    laneW: Math.round(lane0.width),
    rowW: Math.round(row0.width),
    fillerW: Math.round(filler.width),
    separatorSpans: Math.round(lane0.right) >= Math.round(Math.max(sr.right, row0.right)) - 1,
    paintOver,
    ticks: labelInfo(tickSpans),
    days: labelInfo(daySpans),
    tickFont: tickSpans[0] ? (() => { const c = getComputedStyle(tickSpans[0]); return `${c.fontSize}/${c.fontWeight}/${c.color}`; })() : null,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    now: (() => {
      const n = tl.querySelector('[data-slot="timeline-now"]');
      if (!n) return null;
      const r = n.getBoundingClientRect();
      const dot = n.querySelector("span[aria-hidden]").getBoundingClientRect();
      return { x: Math.round(r.left), top: Math.round(r.top - sr.top), dotTopVsHeaderBottom: Math.round(dot.top - hr.bottom), color: getComputedStyle(n.lastElementChild).backgroundColor };
    })(),
  };
};

async function probeLayout() {
  const results = {};
  await pool(combos([320, 375, 768, 1440], { motion: true }), async ({ scheme, w, reduced }) => {
    const { ctx, page, errors, tag, shot, go, center } = await open(scheme, w, { reduced });
    const r = (results[tag] = { errors });
    for (const ex of ["room-booking", "shift-roster"]) {
      const e = (r[ex] = {});
      try {
        await go(`/docs/examples/${ex}`, "[data-cal-event]");
        await center();
        const sc = page.locator('[data-slot="timeline-scroll"]').first();
        e.start = await page.evaluate(measureAt);
        const dims = e.start.scroll;
        const maxX = dims.scrollW - dims.clientW;
        const maxY = dims.scrollH - dims.clientH;
        if (!reduced) await shot(`01-${ex}-start`);
        await sc.evaluate((el, x) => (el.scrollLeft = x), Math.round(maxX / 2));
        await page.waitForTimeout(150);
        e.mid = await page.evaluate(measureAt);
        if (!reduced) await shot(`02-${ex}-mid`);
        await sc.evaluate((el, x) => (el.scrollLeft = x), maxX);
        await page.waitForTimeout(150);
        e.end = await page.evaluate(measureAt);
        if (!reduced) await shot(`03-${ex}-end`);
        if (maxY > 2) {
          await sc.evaluate((el, [x, y]) => { el.scrollLeft = x; el.scrollTop = y; }, [Math.round(maxX / 2), maxY]);
          await page.waitForTimeout(150);
          e.midBottom = await page.evaluate(measureAt);
          if (!reduced) await shot(`04-${ex}-mid-bottom`);
        }
        e.headerFollows = {
          mid: e.mid.tick0x - e.start.tick0x === e.mid.row0x - e.start.row0x && e.mid.row0x !== e.start.row0x,
          end: e.end.tick0x - e.start.tick0x === e.end.row0x - e.start.row0x,
        };

        // create gestures at the far end of the track
        const farEnd = async () => {
          await go(`/docs/examples/${ex}`, "[data-cal-event]");
          await center();
          await sc.evaluate((el) => (el.scrollLeft = el.scrollWidth));
          await page.waitForTimeout(200);
          return page.evaluate(() => {
            const tl = document.querySelector('[data-slot="timeline"]');
            const sr = tl.querySelector('[data-slot="timeline-scroll"]').getBoundingClientRect();
            const hr = tl.querySelector('[data-slot="timeline-header"]').getBoundingClientRect();
            const gr = tl.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
            // an empty spot near the right edge of the track in some visible row
            for (const row of tl.querySelectorAll('[data-slot="timeline-row"]')) {
              const r = row.getBoundingClientRect();
              if (r.top < hr.bottom || r.bottom > sr.bottom) continue;
              for (const fy of [0.85, 0.5, 0.2]) {
                const y = r.top + r.height * fy;
                for (let x = Math.min(r.right, sr.right) - 14; x > gr.right + 60; x -= 12) {
                  const t = document.elementFromPoint(x, y);
                  const t2 = document.elementFromPoint(x - 50, y);
                  if (t && t2 && !t.closest("[data-cal-event],[data-cal-more]") && !t2.closest("[data-cal-event],[data-cal-more]") && t.closest('[data-slot="timeline-row"]') === row && t2.closest('[data-slot="timeline-row"]') === row)
                    return { x, y, lane: row.dataset.lane, rowRight: Math.round(r.right), scRight: Math.round(sr.right), bars: tl.querySelectorAll("[data-cal-event]").length };
                }
              }
            }
            return null;
          });
        };
        const count = () => page.locator('[data-slot="timeline"] [data-cal-event]').count();
        const lastTime = (lane) =>
          page.evaluate((lane) => {
            const bars = [...document.querySelectorAll(`[data-slot="timeline-row"][data-lane="${lane}"] [data-cal-event]`)];
            return bars.map((b) => b.getAttribute("aria-label"));
          }, lane);

        let spot = await farEnd();
        e.create = { spot };
        if (spot) {
          await page.mouse.dblclick(spot.x, spot.y);
          await page.waitForTimeout(600);
          e.create.dblclick = { added: (await count()) - spot.bars, dialog: await page.getByRole("dialog").count(), labels: (await lastTime(spot.lane)).slice(-3) };
          if (!reduced) await shot(`05-${ex}-end-dblclick-create`);
          await settle(page);

          spot = await farEnd();
          await page.mouse.move(spot.x - 50, spot.y);
          await page.mouse.down();
          for (let i = 1; i <= 6; i++) { await page.mouse.move(spot.x - 50 + (50 * i) / 6, spot.y); await page.waitForTimeout(16); }
          const draft = await page.evaluate(() => {
            const d = document.querySelector('[data-slot="timeline"] [data-cal-draft]');
            if (!d || d.hidden) return null;
            const r = d.getBoundingClientRect();
            return { w: Math.round(r.width), h: Math.round(r.height), label: d.querySelector('[data-slot="draft-label"]')?.textContent };
          });
          if (!reduced) await shot(`06-${ex}-end-drag-draft`);
          await page.mouse.up();
          await page.waitForTimeout(600);
          e.create.drag = { added: (await count()) - spot.bars, draft, dialog: await page.getByRole("dialog").count() };
          await settle(page);

          spot = await farEnd();
          await page.mouse.click(spot.x, spot.y, { button: "right" });
          await page.waitForTimeout(500);
          const items = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((x) => x.textContent.trim()));
          if (!reduced) await shot(`07-${ex}-end-slot-menu`);
          const item = page.getByRole("menuitem", { name: /new booking/i }).first();
          if (await item.count()) { await item.click(); await page.waitForTimeout(600); }
          e.create.menu = { items, added: (await count()) - spot.bars };
          await settle(page);
        }
      } catch (err) {
        e.fatal = String(err.message).split("\n")[0].slice(0, 300);
      }
    }
    await ctx.close();
    console.log("layout", tag, JSON.stringify({ rb: r["room-booking"].fatal ?? "ok", sr: r["shift-roster"].fatal ?? "ok", errors: errors.length }));
    save("layout", { [tag]: r });
  });
}

/* ───────────────────────────── select + conflicts: TLD-11, TLD-12 ───────────────────────────── */

async function probeSelect() {
  const results = {};
  await pool(combos([375, 768, 1440]), async ({ scheme, w }) => {
    const { ctx, page, errors, tag, shot, go, center } = await open(scheme, w);
    const r = (results[tag] = { errors, roster: [], room: {} });
    try {
      await go("/docs/examples/shift-roster", "[data-cal-event]");
      await center();
      const sc = page.locator('[data-slot="timeline-scroll"]').first();
      const max = await sc.evaluate((el) => el.scrollWidth - el.clientWidth);
      let n = 0;
      for (const frac of [0, 0.3, 0.6, 1]) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
        await sc.evaluate((el, x) => (el.scrollLeft = x), Math.round(max * frac));
        await page.waitForTimeout(200);
        // a bar whose centre is visible and on top
        const target = await page.evaluate(() => {
          const tl = document.querySelector('[data-slot="timeline"]');
          const sr = tl.querySelector('[data-slot="timeline-scroll"]').getBoundingClientRect();
          const gr = tl.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
          const bars = [...tl.querySelectorAll("[data-cal-event]")];
          for (const b of bars.reverse()) {
            const q = b.getBoundingClientRect();
            const x = Math.max(q.left, gr.right) + 12, y = q.top + q.height / 2;
            if (x > q.right - 4 || x > sr.right - 4 || y > sr.bottom || y < sr.top) continue;
            if (document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { id: b.dataset.calEvent, x, y, label: b.getAttribute("aria-label"), allDay: /All day/.test(b.textContent), free: b.hasAttribute("data-free"), bg: getComputedStyle(b).backgroundImage.slice(0, 40) };
          }
          return null;
        });
        if (!target) { r.roster.push({ frac, none: true }); continue; }
        await page.mouse.click(target.x, target.y);
        await page.waitForTimeout(900);
        const after = await page.evaluate((id) => {
          const sel = [...document.querySelectorAll("[data-cal-event][data-selected]")].map((e) => e.dataset.calEvent);
          const bar = document.querySelector(`[data-cal-event="${CSS.escape(id)}"]`);
          const br = bar?.getBoundingClientRect();
          const dlg = document.querySelector('[data-event-panel], [role="dialog"]');
          const dr = dlg?.getBoundingClientRect();
          const inter = br && dr ? Math.max(0, Math.min(br.right, dr.right) - Math.max(br.left, dr.left)) * Math.max(0, Math.min(br.bottom, dr.bottom) - Math.max(br.top, dr.top)) : null;
          const gap = br && dr ? Math.round(Math.max(dr.left - br.right, br.left - dr.right, dr.top - br.bottom, br.top - dr.bottom)) : null;
          return {
            selected: sel,
            dialog: !!dlg,
            sheet: dlg?.hasAttribute("data-sheet") ?? null,
            dialogRect: dr ? [Math.round(dr.left), Math.round(dr.top), Math.round(dr.width), Math.round(dr.height)] : null,
            inViewport: dr ? dr.left >= 0 && dr.right <= innerWidth + 1 && dr.top >= 0 && dr.bottom <= innerHeight + 1 : null,
            overlapsBarPx: inter,
            gapToBar: gap,
            ring: bar ? getComputedStyle(bar).boxShadow.slice(0, 120) : null,
            text: dlg?.innerText.replace(/\s+/g, " ").slice(0, 260),
          };
        }, target.id);
        r.roster.push({ frac, target, after });
        if (n++ < 2) await shot(`10-roster-select-${Math.round(frac * 100)}`);
      }
      await page.keyboard.press("Escape");

      // lane-scoped conflicts on room booking
      await go("/docs/examples/room-booking", "[data-cal-event]");
      await center();
      for (const id of ["rb-focus", "rb-interview", "rb-standup"]) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        const bar = page.locator(`[data-cal-event="${id}"]`);
        await bar.scrollIntoViewIfNeeded().catch(() => {});
        const pt = await page.evaluate((id) => {
          const b = document.querySelector(`[data-cal-event="${id}"]`);
          const q = b.getBoundingClientRect();
          for (let x = q.left + 6; x < q.right - 2; x += 6) {
            const y = q.top + q.height / 2;
            if (document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y };
          }
          return null;
        }, id);
        if (!pt) { r.room[id] = { unreachable: true }; continue; }
        await page.mouse.click(pt.x, pt.y);
        await page.waitForTimeout(900);
        r.room[id] = await page.evaluate(() => {
          const dlg = document.querySelector('[data-event-panel], [role="dialog"]');
          const t = dlg?.innerText.replace(/\s+/g, " ") ?? "";
          return { dialog: !!dlg, overlaps: (t.match(/Overlaps[^.]*?(?=(Add|Repeat|Calendar|Busy|$))/) ?? [null])[0]?.slice(0, 120) ?? null, text: t.slice(0, 200) };
        });
        if (id !== "rb-standup") await shot(`11-room-conflict-${id}`);
      }
    } catch (err) {
      r.fatal = String(err.message).split("\n")[0].slice(0, 300);
    }
    await ctx.close();
    console.log("select", tag, r.fatal ?? "ok", errors.length);
    save("select", { [tag]: r });
  });
}


/* ───────────────────────────── keyboard: TLD-24 / TLD-25 ───────────────────────────── */

const kbState = () => {
  const tl = document.querySelector('[data-slot="timeline"]');
  const a = document.activeElement;
  const bar = a?.closest?.("[data-cal-event]");
  const sc = tl.querySelector('[data-slot="timeline-scroll"]').getBoundingClientRect();
  const gr = tl.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
  const hr = tl.querySelector('[data-slot="timeline-header"]').getBoundingClientRect();
  const r = bar?.getBoundingClientRect();
  const live = [...document.querySelectorAll("[aria-live]")].map((l) => `${l.getAttribute("aria-live")}: ${l.textContent.trim()}`).filter((t) => !/: $/.test(t));
  return {
    active: bar ? bar.dataset.calEvent : a ? `${a.tagName}${a.getAttribute("aria-label") ? `[${a.getAttribute("aria-label")}]` : ""}${a.dataset?.slot ? `{${a.dataset.slot}}` : ""}` : null,
    label: bar?.getAttribute("aria-label") ?? null,
    lane: bar?.closest('[data-slot="timeline-row"]')?.dataset.lane ?? null,
    focusVisible: bar ? bar.matches(":focus-visible") : null,
    ring: bar ? getComputedStyle(bar).boxShadow.slice(0, 90) : null,
    // is the focused bar actually on screen and clear of the sticky gutter/header
    clear: r ? { left: Math.round(r.left - gr.right), top: Math.round(r.top - hr.bottom), right: Math.round(sc.right - r.right), bottom: Math.round(sc.bottom - r.bottom) } : null,
    selected: [...tl.querySelectorAll("[data-cal-event][data-selected]")].map((e) => e.dataset.calEvent),
    multi: tl.querySelectorAll("[data-cal-event][data-multi-selected]").length,
    bars: tl.querySelectorAll("[data-cal-event]").length,
    dialog: !!document.querySelector('[data-event-panel], [role="dialog"]'),
    live,
  };
};

async function probeKeys() {
  const results = {};
  await pool(combos([1440, 375]), async ({ scheme, w }) => {
    if (scheme === "dark" && w === 1440) return;
    if (scheme === "light" && w === 375) return;
    const { ctx, page, errors, tag, shot, go, center } = await open(scheme, w);
    const r = (results[tag] = { errors });
    const st = () => page.evaluate(kbState);
    const press = async (k, wait = 260) => { await page.keyboard.press(k); await page.waitForTimeout(wait); return st(); };
    for (const ex of ["room-booking", "shift-roster"]) {
      const e = (r[ex] = {});
      try {
        await go(`/docs/examples/${ex}`, "[data-cal-event]");
        await center();
        e.aria = (await page.locator('[data-slot="timeline"]').first().ariaSnapshot()).split("\n").slice(0, ex === "room-booking" ? 40 : 14);
        e.rootRegion = await page.evaluate(() => {
          const root = document.querySelector('[data-slot="timeline"]').closest("[data-kloq-root]");
          return [...root.querySelectorAll('[role="region"], [role="group"], [role="toolbar"], [role="application"]')].map((x) => `${x.getAttribute("role")}:${x.getAttribute("aria-label") ?? ""}`);
        });

        // Tab order through the calendar root
        const root = page.locator('[data-slot="timeline"]').first().locator("xpath=ancestor::*[@data-kloq-root][1]");
        const firstBtn = root.locator("button, [tabindex='0']").first();
        await firstBtn.focus();
        const stops = [];
        for (let i = 0; i < 30; i++) {
          const s = await page.evaluate(() => {
            const a = document.activeElement;
            const root = document.querySelector('[data-slot="timeline"]').closest("[data-kloq-root]");
            if (!root.contains(a)) return null;
            return a.dataset.calEvent ? `bar:${a.dataset.calEvent}` : `${a.tagName.toLowerCase()}:${(a.getAttribute("aria-label") ?? a.textContent.trim()).slice(0, 30)}`;
          });
          if (!s) break;
          stops.push(s);
          await page.keyboard.press("Tab");
          await page.waitForTimeout(60);
        }
        e.tabStops = stops;

        // land on the roving bar with Tab and look at the ring
        await firstBtn.focus();
        for (let i = 0; i < 30; i++) {
          if (await page.evaluate(() => !!document.activeElement?.dataset?.calEvent)) break;
          await page.keyboard.press("Tab");
          await page.waitForTimeout(60);
        }
        e.tabLanding = await st();
        await shot(`20-${ex}-tab-focus`);

        // walk: snake through every lane with plain arrows
        const visited = new Set();
        const trail = [];
        const hiddenFocus = [];
        const note = (s, key) => {
          if (!s.active) return;
          visited.add(s.active);
          trail.push(`${key}→${s.active}`);
          if (!s.focusVisible || !s.clear || s.clear.left < -1 || s.clear.top < -1 || s.clear.right < -1 || s.clear.bottom < -1) hiddenFocus.push({ key, id: s.active, clear: s.clear, fv: s.focusVisible });
        };
        let cur = await press("ArrowDown"); // first arrow selects from the tabbed bar
        note(cur, "↓0");
        // go to the top lane
        for (let i = 0; i < 12; i++) { const n = await press("ArrowUp", 180); if (n.active === cur.active) break; cur = n; note(cur, "↑"); }
        for (let lane = 0; lane < 12; lane++) {
          for (let i = 0; i < 40; i++) { const n = await press("ArrowLeft", 160); if (n.active === cur.active) break; cur = n; note(cur, "←"); }
          for (let i = 0; i < 40; i++) { const n = await press("ArrowRight", 160); if (n.active === cur.active) break; cur = n; note(cur, "→"); }
          const n = await press("ArrowDown", 200);
          if (n.active === cur.active) break;
          cur = n; note(cur, "↓");
        }
        const allBars = await page.evaluate(() => [...document.querySelectorAll('[data-slot="timeline"] [data-cal-event]')].map((b) => b.dataset.calEvent));
        e.walk = { reached: visited.size, total: allBars.length, missed: allBars.filter((b) => !visited.has(b)), hiddenFocus: hiddenFocus.slice(0, 8), hiddenFocusCount: hiddenFocus.length, trailHead: trail.slice(0, 14) };
        e.afterWalk = await st();
        await shot(`21-${ex}-arrow-focus`);

        if (ex === "room-booking") {
          // extend
          await go(`/docs/examples/${ex}`, "[data-cal-event]");
          await center();
          await page.locator('[data-cal-event="rb-budget"]').focus();
          e.focusNoSelect = await st();
          e.shiftRight = await press("Shift+ArrowRight");
          await shot("22-room-booking-shift-extend");
          e.shiftRight2 = await press("Shift+ArrowRight");
          e.escape = await press("Escape");

          // move / reassign / resize on Product demo (Studio 1–2 PM)
          await page.locator('[data-cal-event="rb-demo"]').focus();
          const seq = {};
          for (const k of ["Alt+ArrowRight", "Alt+ArrowLeft", "Alt+ArrowDown", "Alt+ArrowUp", "Alt+Shift+ArrowRight", "Alt+Shift+ArrowLeft", "Alt+Shift+Meta+ArrowLeft", "Alt+Shift+Meta+ArrowRight", "Alt+Shift+Control+ArrowLeft"]) {
            const s = await press(k, 420);
            seq[k] = { active: s.active, label: s.label, lane: s.lane, fv: s.focusVisible, live: s.live, selected: s.selected };
          }
          e.moveResize = seq;
          await shot("23-room-booking-after-alt-moves");

          // unfocused-but-selected: arrows select the neighbour, then recolor
          await page.locator('[data-cal-event="rb-standup"]').focus();
          const sel = await press("ArrowRight");
          const colorBefore = await page.evaluate((id) => getComputedStyle(document.querySelector(`[data-cal-event="${id}"]`)).backgroundColor, sel.active);
          const rec = await press("3");
          const colorAfter = await page.evaluate((id) => { const b = document.querySelector(`[data-cal-event="${id}"]`); return b ? getComputedStyle(b).backgroundColor : null; }, sel.active);
          e.recolor = { selected: sel.selected, active: sel.active, changed: colorBefore !== colorAfter, live: rec.live, view: await page.evaluate(() => !!document.querySelector('[data-slot="timeline"]')) };

          // 1–5 with a bar focused by Tab but not selected: what does "3" do?
          await go(`/docs/examples/${ex}`, "[data-cal-event]");
          await center();
          await page.locator('[data-cal-event="rb-standup"]').focus();
          await page.keyboard.press("3");
          await page.waitForTimeout(700);
          e.digitWithoutSelection = await page.evaluate(() => ({ timelineStillMounted: !!document.querySelector('[data-slot="timeline"]'), viewButton: [...document.querySelectorAll("[data-kloq-root] button")].map((b) => b.textContent.trim()).find((t) => /Timeline|days|Week|Day|Month/.test(t)) ?? null }));
          await shot("24-room-booking-digit-3-no-selection");

          // create on the current lane
          await go(`/docs/examples/${ex}`, "[data-cal-event]");
          await center();
          await page.locator('[data-cal-event="rb-demo"]').focus();
          await press("ArrowLeft"); // select Standup in Studio
          const before = await st();
          const created = await press("c", 700);
          e.create = {
            from: before.active, laneBefore: before.lane, barsBefore: before.bars, barsAfter: created.bars, dialog: created.dialog, live: created.live,
            newBars: await page.evaluate(() => [...document.querySelectorAll('[data-slot="timeline"] [data-cal-event]')].filter((b) => /Untitled|^,/.test(b.getAttribute("aria-label"))).map((b) => `${b.closest('[data-slot="timeline-row"]').dataset.lane}: ${b.getAttribute("aria-label")}`)),
            nowHour: new Date().getHours(),
          };
          await shot("25-room-booking-c-create");
          await page.keyboard.press("Escape");
          await page.waitForTimeout(400);

          // Enter / Escape / Delete and where focus goes
          await page.locator('[data-cal-event="rb-demo"]').focus();
          await press("ArrowLeft");
          const enter = await press("Enter", 700);
          e.enter = { dialog: enter.dialog, active: enter.active };
          const esc = await press("Escape", 500);
          e.escapeAfterEnter = { dialog: esc.dialog, active: esc.active, fv: esc.focusVisible, selected: esc.selected };
          const esc2 = await press("Escape", 300);
          e.escape2 = { active: esc2.active, selected: esc2.selected };
          await page.locator('[data-cal-event="rb-standup"]').focus();
          await press("ArrowRight");
          const del = await press("Delete", 600);
          e.delete = { bars: del.bars, active: del.active, fv: del.focusVisible, live: del.live };
          const all = await press("ControlOrMeta+a", 400);
          e.selectAll = { selected: all.selected.length, multi: all.multi, bars: all.bars, live: all.live };
          await shot("26-room-booking-select-all");
          await press("Escape");
          await page.locator('[data-cal-event="rb-1on1"]').focus();
          await press("ArrowUp"); // nothing above sunroom: stays
          await press("ArrowDown");
          const one = await st();
          const dup = await press("ControlOrMeta+d", 600);
          e.duplicate = { from: one.selected, bars: [one.bars, dup.bars], live: dup.live, active: dup.active, dialog: dup.dialog };
          await press("Escape");
          await page.locator('[data-cal-event="rb-1on1"]').focus();
          await press("ArrowDown");
          const c0 = await st();
          await press("ControlOrMeta+c", 300);
          const pasted = await press("ControlOrMeta+v", 600);
          e.copyPaste = { from: c0.selected, bars: [c0.bars, pasted.bars], live: pasted.live };
          const cut = await press("ControlOrMeta+x", 600);
          e.cut = { bars: cut.bars, live: cut.live, active: cut.active };
        } else {
          // all-day / free bars: what does ⌥-arrow say?
          const target = await page.evaluate(() => {
            const b = [...document.querySelectorAll('[data-slot="timeline"] [data-cal-event]')].find((x) => /All day/.test(x.getAttribute("aria-label")));
            return b?.dataset.calEvent ?? null;
          });
          if (target) {
            await page.locator(`[data-cal-event="${target}"]`).focus();
            const before = await st();
            const after = await press("Alt+ArrowRight", 400);
            e.allDayMove = { target, labelBefore: before.label, labelAfter: after.label, live: after.live };
          }
        }
      } catch (err) {
        e.fatal = String(err.message).split("\n")[0].slice(0, 300);
      }
    }
    await ctx.close();
    console.log("keys", tag, r["room-booking"].fatal ?? "ok", r["shift-roster"].fatal ?? "ok", errors.length);
    save("keys", { [tag]: r });
  });
}


/* ───────────────────────────── design panel: TLD-04/05/08/16/23/26 ───────────────────────────── */

const rectOf = (r) => (r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } : null);
const inter = (a, b) => (a && b ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y)) : 0);

const panelFacts = () => {
  const rectOf = (r) => (r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } : null);
  const p = document.querySelector("[data-dm-panel]");
  if (!p) return null;
  const root = p.closest("[data-kloq-root]");
  const pr = p.getBoundingClientRect();
  const body = p.querySelector(":scope > div.overflow-y-auto");
  const controls = [...p.querySelectorAll('button, [role="switch"], [role="slider"], input, [role="radio"], [tabindex="0"]')].filter((el) => el.getBoundingClientRect().width > 0);
  const small = [];
  const raw = [];
  const unnamed = [];
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    const name = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.textContent.trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) || "";
    const slot = el.dataset.slot ?? el.closest("[data-slot]")?.dataset.slot ?? null;
    if (!el.dataset.slot && !el.closest('[data-slot="slider"], [data-slot="switch"], [data-slot="segmented-control"], [data-slot="toggle-group"]')) raw.push(`${el.tagName.toLowerCase()}:${name.slice(0, 20)}`);
    if (!name) unnamed.push(`${el.tagName.toLowerCase()}[${slot}]`);
    if (r.width < 24 || r.height < 24) {
      // effective hit area: probe 11px either side of the centre
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (el.contains(t) || t.contains(el) && t.closest("[data-slot]") === el.closest("[data-slot]")); };
      const okV = hit(cx, cy - 11) && hit(cx, cy + 11);
      const okH = hit(cx - 11, cy) && hit(cx + 11, cy);
      small.push({ name: name.slice(0, 24), slot, w: Math.round(r.width), h: Math.round(r.height), hit24: okV && okH, disabled: el.disabled || el.getAttribute("aria-disabled") === "true" });
    }
  }
  // anything inside the body poking out past the panel horizontally
  const spill = [];
  if (body) for (const el of body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > pr.right + 0.5 || r.left < pr.left - 0.5)) spill.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}`);
  }
  const trunc = body ? [...body.querySelectorAll(".truncate")].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.slice(0, 30)) : [];
  const cs = getComputedStyle(p);
  const sw = [...p.querySelectorAll('[data-slot="switch"]')].map((el) => ({ on: el.hasAttribute("data-checked"), bg: getComputedStyle(el).backgroundColor, thumb: getComputedStyle(el.querySelector('[data-slot="switch-thumb"]') ?? el.firstElementChild).backgroundColor, w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }));
  const sl = p.querySelector('[data-slot="slider"]');
  const toolbar = root?.querySelector(":scope > div");
  const hint = root?.querySelector("[data-dm-hint]");
  return {
    role: p.getAttribute("role"), name: p.getAttribute("aria-label"),
    rect: rectOf(pr),
    root: rectOf(root?.getBoundingClientRect()),
    frame: rectOf(document.querySelector("[data-design-overlay]")?.getBoundingClientRect()),
    toolbar: rectOf(toolbar?.getBoundingClientRect()),
    hint: rectOf(hint?.getBoundingClientRect()),
    inViewport: pr.left >= 0 && pr.right <= innerWidth && pr.top >= 0 && pr.bottom <= innerHeight,
    bg: cs.backgroundColor, radius: cs.borderRadius, shadow: cs.boxShadow.slice(0, 60),
    collapsed: !body,
    bodyOverflowX: body ? body.scrollWidth - body.clientWidth : null,
    open: [...p.querySelectorAll("section > div > button[aria-expanded]")].map((b) => `${b.textContent.trim().slice(0, 12)}:${b.getAttribute("aria-expanded")}`),
    controls: controls.length, small, raw, unnamed, spill: spill.slice(0, 8), trunc,
    switches: sw.slice(0, 6),
    slider: sl ? { track: getComputedStyle(sl.querySelector('[data-slot="slider-track"]')).backgroundColor, indicator: getComputedStyle(sl.querySelector('[data-slot="slider-indicator"]')).backgroundColor, thumb: (() => { const t = sl.querySelector('[data-slot="slider-thumb"]'); const r = t.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)} ${getComputedStyle(t).backgroundColor}`; })() } : null,
    tokens: (() => { const c = getComputedStyle(root); return { input: c.getPropertyValue("--input"), primary: c.getPropertyValue("--primary"), popover: c.getPropertyValue("--popover") }; })(),
    fontSizes: body ? [...new Set([...body.querySelectorAll("*")].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((el) => getComputedStyle(el).fontSize))] : [],
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
};

async function openDM(page) {
  const hint = page.locator("[data-dm-hint] button").first();
  if (await hint.count()) await hint.click();
  else await page.keyboard.press("Alt+KeyD");
  await page.locator("[data-dm-panel]").waitFor({ state: "visible", timeout: 150000 });
  await page.waitForTimeout(350);
}

async function probePanel() {
  const results = {};
  await pool(combos([320, 375, 768, 1440], { motion: true }), async ({ scheme, w, reduced }) => {
    if (reduced && !(scheme === "light" && (w === 375 || w === 1440))) return;
    const { ctx, page, errors, tag, shot, go } = await open(scheme, w, { reduced });
    const r = (results[tag] = { errors });
    try {
      await go("/demo", "[data-kloq-root] [data-cal-event]");
      r.keysBefore = await page.evaluate(() => Object.keys(localStorage).filter((k) => /design/.test(k)));
      await openDM(page);
      r.default = await page.evaluate(panelFacts);
      await shot("30-dm-panel-default");
      if (r.default.collapsed) {
        await page.getByRole("button", { name: "Expand panel" }).click();
        await page.waitForTimeout(300);
        r.expanded = await page.evaluate(panelFacts);
        await shot("30b-dm-panel-expanded");
      }
      // every section, one at a time
      const ids = ["Inspect", "Motion", "Overlays", "Theme", "Network"];
      const closeAll = async () => {
        for (let i = 0; i < 6; i++) {
          const open = page.locator('[data-dm-panel] section > div > button[aria-expanded="true"]').first();
          if (!(await open.count())) break;
          await open.click();
          await page.waitForTimeout(80);
        }
      };
      r.sections = {};
      for (const id of ids) {
        await closeAll();
        const btn = page.locator("[data-dm-panel] section > div > button[aria-expanded]").filter({ hasText: id }).first();
        if (!(await btn.count())) { r.sections[id] = "absent"; continue; }
        await btn.click();
        await page.waitForTimeout(350);
        await page.mouse.move(5, 5);
        r.sections[id] = await page.evaluate(panelFacts);
        await page.locator("[data-dm-panel]").screenshot({ path: `${OUT}/verify-31-dm-section-${id.toLowerCase()}--${tag}.png` });
      }
      // all open
      await page.getByRole("button", { name: "Expand all sections" }).click();
      await page.waitForTimeout(350);
      r.allOpen = await page.evaluate(panelFacts);
      await shot("32-dm-panel-all-open");

      // focus rings: Tab through the panel
      const rings = [];
      await page.locator("[data-dm-panel] button").first().focus();
      for (let i = 0; i < 70; i++) {
        const f = await page.evaluate(() => {
          const a = document.activeElement;
          if (!a?.closest?.("[data-dm-panel]")) return null;
          const host = a.closest('[data-slot="slider-thumb"], [data-slot="switch"]') ?? a;
          const chain = [a, host, host.parentElement];
          const has = chain.some((el) => { const c = getComputedStyle(el); return (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 1.5) || /\d+px \d+px 0px [1-9]/.test(c.boxShadow) || /0px 0px 0px [1-9]/.test(c.boxShadow); });
          const r = a.getBoundingClientRect();
          return { name: (a.getAttribute("aria-label") || a.textContent.trim() || a.getAttribute("aria-labelledby") || a.id || a.tagName).slice(0, 26), ring: has, fv: a.matches(":focus-visible"), onscreen: r.bottom > 0 && r.top < innerHeight };
        });
        if (!f) break;
        rings.push(f);
        await page.keyboard.press("Tab");
        await page.waitForTimeout(40);
      }
      r.focus = { stops: rings.length, noRing: rings.filter((x) => !x.ring).map((x) => x.name), sample: rings.slice(0, 5).map((x) => x.name) };
      await page.locator('[data-dm-panel] [role="switch"]').first().focus();
      await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
      await page.locator("[data-dm-panel]").screenshot({ path: `${OUT}/verify-33-dm-focus-switch--${tag}.png` }).catch(() => {});

      // corners
      const move = page.getByRole("button", { name: "Move panel to the next corner" });
      r.moveButtonVisible = (await move.count()) ? await move.isVisible() : false;
      if (r.moveButtonVisible) {
        await closeAll();
        r.corners = [];
        for (let i = 0; i < 4; i++) {
          await move.click();
          await page.waitForTimeout(250);
          const f = await page.evaluate(panelFacts);
          r.corners.push({ rect: f.rect, overToolbar: inter(f.rect, f.toolbar), overHint: inter(f.rect, f.hint), inRoot: f.rect.x >= f.root.x && f.rect.r <= f.root.r && f.rect.y >= f.root.y && f.rect.b <= f.root.b });
          if (i === 1 || i === 3) await shot(`34-dm-corner-${i}`);
        }
      }
      r.keysAfter = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => /design/.test(k)).map((k) => [k, localStorage.getItem(k).slice(0, 120)])));
      // close with Escape? then with X
      await page.locator("[data-dm-panel] button").first().focus();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(250);
      r.escapeCloses = !(await page.locator("[data-dm-panel]").count());
      if (!r.escapeCloses) {
        await page.getByRole("button", { name: "Close design mode" }).click();
        await page.waitForTimeout(250);
      }
      r.afterClose = await page.evaluate(() => ({ panel: !!document.querySelector("[data-dm-panel]"), active: document.activeElement?.tagName + ":" + (document.activeElement?.textContent ?? "").trim().slice(0, 20), htmlAttr: document.documentElement.hasAttribute("data-design-mode") }));
    } catch (err) {
      r.fatal = String(err.message).split("\n")[0].slice(0, 300);
    }
    await ctx.close();
    console.log("panel", tag, r.fatal ?? "ok", errors.length);
    save("panel", { [tag]: r });
  });
}

/* ───────────────────────────── hint bar ───────────────────────────── */

async function probeHint() {
  const results = {};
  const pages = ["/demo", "/", "/docs", "/docs/design-mode", "/docs/timeline", "/docs/examples/room-booking", "/docs/examples/shift-roster", "/docs/examples/team-schedule", "/docs/examples/booking-page", "/docs/examples/app-shell", "/docs/views"];
  await pool(combos([320, 375, 768, 1440]), async ({ scheme, w }) => {
    if (scheme === "dark" && (w === 768 || w === 320)) return;
    const { ctx, page, errors, tag, shot, go } = await open(scheme, w);
    const r = (results[tag] = { errors, pages: {} });
    for (const u of pages) {
      try {
        await go(u);
        // lazy calendars: scroll through the page once
        await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
        await page.waitForTimeout(1200);
        r.pages[u] = await page.evaluate(() => {
          const lum = (c) => { const m = c.match(/[\d.]+/g)?.map(Number); return m; };
          return {
            calendars: [...document.querySelectorAll("[data-kloq-root]")].filter((x) => x !== document.body && x.querySelector("[data-cal-event], [data-cal-canvas], [data-slot='timeline']")).length,
            hints: [...document.querySelectorAll("[data-dm-hint]")].map((h) => {
              const root = h.closest("[data-kloq-root]");
              const hr = h.getBoundingClientRect(), rr = root.getBoundingClientRect();
              const cs = getComputedStyle(h);
              const btn = h.querySelector("button");
              return {
                h: Math.round(hr.height), w: Math.round(hr.width), rootH: Math.round(rr.height), share: +(hr.height / rr.height * 100).toFixed(1),
                bg: cs.backgroundColor, visibility: cs.visibility, atBottom: Math.abs(hr.bottom - rr.bottom) < 2,
                btn: btn ? `${Math.round(btn.getBoundingClientRect().width)}x${Math.round(btn.getBoundingClientRect().height)} ${getComputedStyle(btn).color}` : null,
                dismiss: !!h.querySelector('[aria-label*="ismiss"], [aria-label*="ide"]'),
                timeline: !!root.querySelector('[data-slot="timeline"]'),
              };
            }),
            docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
      } catch (err) {
        r.pages[u] = { fatal: String(err.message).split("\n")[0].slice(0, 200) };
      }
    }
    // /demo: the bar vs the event panel / sheet
    try {
      await go("/demo", "[data-kloq-root] [data-cal-event]");
      await shot("40-demo-hint-closed");
      const ev = await page.evaluate(() => {
        for (const b of document.querySelectorAll("[data-kloq-root] [data-cal-event]")) {
          const q = b.getBoundingClientRect();
          const x = q.left + q.width / 2, y = q.top + Math.min(q.height / 2, 12);
          if (q.height > 20 && y > 150 && y < innerHeight - 120 && document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y };
        }
        return null;
      });
      if (ev) {
        await page.mouse.click(ev.x, ev.y);
        await page.waitForTimeout(900);
        r.withPanel = await page.evaluate(() => {
          const h = document.querySelector("[data-dm-hint]");
          const p = document.querySelector("[data-event-panel]");
          const hr = h?.getBoundingClientRect(), pr = p?.getBoundingClientRect();
          return { sheet: p?.hasAttribute("data-sheet") ?? null, hintVisibility: h ? getComputedStyle(h).visibility : null, overlap: hr && pr ? Math.max(0, Math.min(hr.right, pr.right) - Math.max(hr.left, pr.left)) * Math.max(0, Math.min(hr.bottom, pr.bottom) - Math.max(hr.top, pr.top)) : null, hintTabbable: h ? h.querySelector("button").tabIndex : null };
        });
        await shot("41-demo-hint-with-event-panel");
      }
    } catch (err) {
      r.withPanelFatal = String(err.message).split("\n")[0].slice(0, 200);
    }
    await ctx.close();
    console.log("hint", tag, errors.length);
    save("hint", { [tag]: r });
  });
}

/* ───────────────────────────── hero: LAND-21 ───────────────────────────── */

async function probeHero() {
  const results = {};
  await pool(combos([768, 1024, 1440], { motion: true }), async ({ scheme, w, reduced }) => {
    if (reduced && scheme === "dark") return;
    const { ctx, page, errors, tag, shot, go } = await open(scheme, w, { reduced });
    const r = (results[tag] = { errors });
    try {
      await go("/");
      const btn = page.getByRole("button", { name: /design mode|⌥\s*D/i }).first();
      await btn.waitFor({ state: "visible", timeout: 90000 });
      await page.locator("[data-kloq-root] [data-cal-event]").first().waitFor({ state: "visible", timeout: 90000 });
      await page.waitForTimeout(800);
      const facts = () =>
        page.evaluate(() => {
          const rectOf = (r) => (r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } : null);
          const inter = (a, b) => (a && b ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y)) : 0);
          const p = document.querySelector("[data-dm-panel]");
          const root = p?.closest("[data-kloq-root]");
          const header = document.querySelector("body > header, header");
          const toggle = [...(root?.querySelectorAll("button[aria-pressed]") ?? [])].find((b) => /design mode|⌥/.test(b.textContent));
          const toolbar = toggle?.closest("[data-kloq-root] > div");
          const P = rectOf(p?.getBoundingClientRect()), R = rectOf(root?.getBoundingClientRect()), H = rectOf(header?.getBoundingClientRect()), T = rectOf(toggle?.getBoundingClientRect()), TB = rectOf(toolbar?.getBoundingClientRect());
          const frame = rectOf(document.querySelector("[data-design-overlay]")?.getBoundingClientRect());
          const outline = document.querySelector(".dm-inspect-outline");
          const O = outline && getComputedStyle(outline).visibility === "visible" ? rectOf(outline.getBoundingClientRect()) : null;
          // is the panel the top element across its own box?
          let covered = 0, pts = 0;
          if (p) for (let fx = 0.1; fx < 1; fx += 0.2) for (let fy = 0.1; fy < 1; fy += 0.2) { pts++; const t = document.elementFromPoint(P.x + P.w * fx, P.y + P.h * fy); if (!t || !p.contains(t)) covered++; }
          return {
            panel: P, root: R, header: H, headerPos: header ? getComputedStyle(header).position : null, toggle: T, toolbar: TB, frame,
            panelInRoot: P && R ? P.x >= R.x && P.r <= R.r && P.y >= R.y && P.b <= R.b : null,
            overHeader: inter(P, H), overToggle: inter(P, T), overToolbar: inter(P, TB), coveredPts: `${covered}/${pts}`,
            outline: O, outlineOverHeader: inter(O, H), outlineInRoot: O && R ? O.x >= R.x - 2 && O.r <= R.r + 2 && O.y >= R.y - 2 && O.b <= R.b + 2 : null,
            open: [...(p?.querySelectorAll("section > div > button[aria-expanded]") ?? [])].map((b) => `${b.textContent.trim().slice(0, 10)}:${b.getAttribute("aria-expanded")}`),
            inspectLabel: p?.querySelector("section")?.innerText.replace(/\s+/g, " ").slice(0, 80) ?? null,
            scrollY: Math.round(scrollY),
            docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
      await btn.click();
      await page.locator("[data-dm-panel]").waitFor({ state: "visible", timeout: 150000 });
      await page.waitForTimeout(400);
      r.opened = await facts();
      await shot("50-hero-dm-open");
      // inspector: over the site header, over hero copy, over an event
      const header = r.opened.header;
      await page.mouse.move(header.x + header.w / 2, header.y + header.h / 2);
      await page.waitForTimeout(250);
      r.hoverHeader = await facts();
      await page.mouse.move(r.opened.root.x + 40, Math.max(header.b + 6, r.opened.root.y - 30));
      await page.waitForTimeout(250);
      r.hoverAboveCalendar = await facts();
      const ev = await page.evaluate(() => {
        const p = document.querySelector("[data-dm-panel]");
        const root = p.closest("[data-kloq-root]");
        for (const b of root.querySelectorAll("[data-cal-event]")) {
          const q = b.getBoundingClientRect();
          const x = q.left + q.width / 2, y = q.top + Math.min(q.height / 2, 10);
          if (y > 0 && y < innerHeight && document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y };
        }
        return null;
      });
      if (ev) {
        await page.mouse.move(ev.x, ev.y);
        await page.waitForTimeout(300);
        r.hoverEvent = await facts();
        await shot("51-hero-dm-inspect-event");
      }
      // corners
      const move = page.getByRole("button", { name: "Move panel to the next corner" });
      r.corners = [];
      if (await move.count()) for (let i = 0; i < 4; i++) {
        await move.click();
        await page.waitForTimeout(250);
        const f = await facts();
        r.corners.push({ panel: f.panel, inRoot: f.panelInRoot, overHeader: f.overHeader, overToggle: f.overToggle, overToolbar: f.overToolbar, covered: f.coveredPts });
        await shot(`52-hero-dm-corner-${i}`);
      }
      // leave it top-right, then scroll the page so the calendar slides under the sticky header
      for (let i = 0; i < 4; i++) { const f = await facts(); if (f.panel.y < f.root.y + f.root.h / 2 && f.panel.x > f.root.x + f.root.w / 2) break; await move.click(); await page.waitForTimeout(200); }
      const root = (await facts()).root;
      await page.evaluate((y) => scrollBy(0, y), Math.round(root.y + 140));
      await page.waitForTimeout(500);
      r.scrolledUnderHeader = await facts();
      await shot("53-hero-dm-scrolled-under-header");
      // inspect an event sitting just under the header's bottom edge
      const ev2 = await page.evaluate(() => {
        const p = document.querySelector("[data-dm-panel]");
        const root = p.closest("[data-kloq-root]");
        const hb = document.querySelector("header").getBoundingClientRect().bottom;
        let best = null;
        for (const b of root.querySelectorAll("[data-cal-event]")) {
          const q = b.getBoundingClientRect();
          if (q.top < hb && q.bottom > hb + 14) {
            const x = q.left + q.width / 2, y = hb + 8;
            if (document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) { best = { x, y }; break; }
          }
        }
        return best;
      });
      if (ev2) {
        await page.mouse.move(ev2.x, ev2.y);
        await page.waitForTimeout(300);
        r.hoverEventUnderHeader = await facts();
        await shot("54-hero-dm-outline-under-header");
      } else r.hoverEventUnderHeader = "no event straddles the header edge";
      await page.keyboard.press("Alt+KeyD");
      await page.waitForTimeout(300);
      r.altDCloses = !(await page.locator("[data-dm-panel]").count());
    } catch (err) {
      r.fatal = String(err.message).split("\n")[0].slice(0, 300);
    }
    await ctx.close();
    console.log("hero", tag, r.fatal ?? "ok", errors.length);
    save("hero", { [tag]: r });
  });
}


/* ───────────────────────────── all-day bars, pointer vs keyboard, narrow bars, +N more ───────────────────────────── */

async function probeBars() {
  const results = {};
  await pool(combos([1440, 375]), async ({ scheme, w }) => {
    if (scheme === "dark" && w === 375) return;
    const { ctx, page, errors, tag, shot, go, center } = await open(scheme, w);
    const r = (results[tag] = { errors });
    try {
      await go("/docs/examples/shift-roster", "[data-cal-event]");
      await center();
      const read = (id) => page.evaluate((id) => {
        const b = document.querySelector(`[data-cal-event="${id}"]`);
        if (!b) return null;
        const q = b.getBoundingClientRect();
        return { time: b.querySelector('[data-slot="event-time"]').textContent, label: b.getAttribute("aria-label"), lane: b.closest('[data-slot="timeline-row"]').dataset.lane, x: Math.round(q.left), w: Math.round(q.width), free: b.hasAttribute("data-free") };
      }, id);
      const visibleAllDay = () => page.evaluate(() => {
        const tl = document.querySelector('[data-slot="timeline"]');
        const sr = tl.querySelector('[data-slot="timeline-scroll"]').getBoundingClientRect();
        const gr = tl.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
        for (const b of tl.querySelectorAll("[data-cal-event][data-free]")) {
          const q = b.getBoundingClientRect();
          const x = Math.max(q.left, gr.right) + 30, y = q.top + q.height / 2;
          if (x < Math.min(q.right, sr.right) - 60 && y < sr.bottom && document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { id: b.dataset.calEvent, x, y };
        }
        return null;
      });
      // scroll a few days in so an "off" bar is on screen
      const sc = page.locator('[data-slot="timeline-scroll"]').first();
      let t = await visibleAllDay();
      for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) { if (t) break; await sc.evaluate((el, f) => (el.scrollLeft = (el.scrollWidth - el.clientWidth) * f), f); await page.waitForTimeout(200); t = await visibleAllDay(); }
      r.allDay = { target: t };
      if (t) {
        r.allDay.before = await read(t.id);
        await page.mouse.click(t.x, t.y);
        await page.waitForTimeout(800);
        r.allDay.afterClick = await read(t.id);
        await shot("60-roster-allday-after-click");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
        r.allDay.afterEscape = await read(t.id);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        // pointer drag: one slot to the right
        const t2 = await visibleAllDay();
        if (t2) {
          const b0 = await read(t2.id);
          await page.mouse.move(t2.x, t2.y);
          await page.mouse.down();
          for (let i = 1; i <= 8; i++) { await page.mouse.move(t2.x + (70 * i) / 8, t2.y); await page.waitForTimeout(16); }
          const mid = await read(t2.id);
          await page.mouse.up();
          await page.waitForTimeout(700);
          const b1 = await read(t2.id);
          r.allDay.pointerDrag = { id: t2.id, before: b0, during: mid?.time, after: b1, live: await page.evaluate(() => [...document.querySelectorAll("[aria-live]")].map((l) => l.textContent.trim()).filter(Boolean)) };
          await shot("61-roster-allday-after-pointer-drag");
        }
        // keyboard on a (re-loaded) all-day bar reached with arrows
        await go("/docs/examples/shift-roster", "[data-cal-event]");
        await center();
        await page.locator('[data-cal-event="ada-0"]').focus();
        let cur = null;
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press("ArrowRight");
          await page.waitForTimeout(200);
          cur = await page.evaluate(() => document.activeElement?.dataset?.calEvent ?? null);
          if (/off/.test(cur ?? "")) break;
        }
        const k0 = await read(cur);
        await page.keyboard.press("Alt+ArrowRight");
        await page.waitForTimeout(500);
        const k1 = await read(cur);
        r.allDay.keyboardMove = { id: cur, before: k0, after: k1, live: await page.evaluate(() => [...document.querySelectorAll("[aria-live]")].map((l) => l.textContent.trim()).filter(Boolean)) };
      }

      // narrow bars on room booking: what survives in a short booking
      await go("/docs/examples/room-booking", "[data-cal-event]");
      await center();
      r.narrow = await page.evaluate(() => [...document.querySelectorAll('[data-slot="timeline"] [data-cal-event]')].map((b) => {
        const title = b.querySelector("span.truncate");
        const time = b.querySelector('[data-slot="event-time"]');
        const cs = getComputedStyle(title), ct = getComputedStyle(time);
        return { id: b.dataset.calEvent, w: Math.round(b.getBoundingClientRect().width), title: `${title.textContent} [${Math.round(title.getBoundingClientRect().width)}/${title.scrollWidth}]`, time: `${time.textContent} [${Math.round(time.getBoundingClientRect().width)}/${time.scrollWidth}]`, titleCut: title.scrollWidth > title.clientWidth + 1, timeCut: time.scrollWidth > time.clientWidth + 1, font: `${cs.fontSize}/${ct.fontSize}`, hasTitleAttr: b.hasAttribute("title") };
      }));
      await page.locator('[data-slot="timeline"]').first().screenshot({ path: `${OUT}/verify-62-room-bars-crop--${tag}.png` });

      // +N more: stack five bookings in the focus pod
      const row = page.locator('[data-slot="timeline-row"][data-lane="focus-pod"]');
      const rb = await row.boundingBox();
      const gb = await page.locator('[data-slot="resource-gutter"]').first().boundingBox();
      const x = Math.max(rb.x, gb.x + gb.width) + 30, y = rb.y + rb.height - 6;
      for (let i = 0; i < 5; i++) { await page.mouse.dblclick(x, y); await page.waitForTimeout(400); await settle(page); }
      await page.mouse.move(3, 3);
      r.more = await page.evaluate(() => {
        const more = document.querySelector('[data-slot="timeline"] [data-cal-more]');
        if (!more) return null;
        const q = more.getBoundingClientRect();
        const row = more.closest('[data-slot="timeline-row"]');
        const bars = [...row.querySelectorAll("[data-cal-event]")].map((b) => b.getBoundingClientRect());
        const stackRight = Math.max(...bars.filter((b) => b.width < 200).map((b) => b.right));
        const cx = q.left + q.width / 2, cy = q.top + q.height / 2;
        const hit = (dx, dy) => { const t = document.elementFromPoint(cx + dx, cy + dy); return !!t && more.contains(t); };
        const cs = getComputedStyle(more);
        return { text: more.textContent, name: more.getAttribute("aria-label"), w: Math.round(q.width), h: Math.round(q.height), left: Math.round(q.left), stackRight: Math.round(stackRight), gapFromStack: Math.round(q.left - stackRight), hit24: hit(0, -11) && hit(0, 11), tabIndex: more.tabIndex, font: cs.fontSize, color: cs.color, bg: cs.backgroundColor, overBar: bars.some((b) => b.left < q.right && b.right > q.left && b.top < q.bottom && b.bottom > q.top), slot: more.dataset.slot ?? null };
      });
      await shot("63-room-more-chip");
      const more = page.locator('[data-slot="timeline"] [data-cal-more]').first();
      if (await more.count()) {
        await more.focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(500);
        r.morePopover = await page.evaluate(() => {
          const pop = document.querySelector('[data-slot="popover-popup"]');
          if (!pop) return null;
          return { rows: [...pop.querySelectorAll("button")].map((b) => `${b.textContent.trim()} [${b.dataset.slot}] ${Math.round(b.getBoundingClientRect().height)}px`), heading: pop.querySelector("div div")?.textContent, focusInside: pop.contains(document.activeElement) };
        });
        await shot("64-room-more-popover");
        await page.keyboard.press("Escape");
      }
      // event context menu vs the calendar's
      const bar = await page.locator('[data-cal-event="rb-demo"]').boundingBox();
      await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2, { button: "right" });
      await page.waitForTimeout(500);
      r.eventMenu = await page.evaluate(() => {
        const pop = document.querySelector('[data-slot="context-menu-popup"]');
        const cs = pop ? getComputedStyle(pop) : null;
        return { items: [...document.querySelectorAll('[data-slot="context-menu-popup"] [role="menuitem"]')].map((e) => e.innerText.replace(/\s+/g, " ").trim().slice(0, 30)), popup: cs ? `${cs.borderRadius} ${cs.backgroundColor} ${cs.fontSize}` : null };
      });
      await shot("65-room-context-menu");
      await page.keyboard.press("Escape");
    } catch (err) {
      r.fatal = String(err.message).split("\n")[0].slice(0, 300);
    }
    await ctx.close();
    console.log("bars", tag, r.fatal ?? "ok", errors.length);
    save("bars", { [tag]: r });
  });
}

/* ───────────────────────────── design mode on a timeline: TLD-15 ───────────────────────────── */

async function probeDmTimeline() {
  const results = {};
  await pool(combos([1440, 375]), async ({ scheme, w }) => {
    if (scheme === "dark" && w === 375) return;
    const { ctx, page, errors, tag, shot, go, center } = await open(scheme, w);
    const r = (results[tag] = { errors });
    for (const ex of ["room-booking", "shift-roster"]) {
      const e = (r[ex] = {});
      try {
        await go(`/docs/examples/${ex}`, "[data-cal-event]");
        await center();
        e.hintPresent = await page.locator("[data-dm-hint]").count();
        if (!e.hintPresent) { e.note = "design mode is off on this page"; continue; }
        await openDM(page);
        e.keysAfterOpen = await page.evaluate(() => Object.keys(localStorage).filter((k) => /design/.test(k)));
        e.panel = await page.evaluate(panelFacts);
        e.panelOver = { toolbar: inter(e.panel.rect, e.panel.toolbar), hint: inter(e.panel.rect, e.panel.hint), inRoot: e.panel.rect.y >= e.panel.root.y && e.panel.rect.b <= e.panel.root.b && e.panel.rect.x >= e.panel.root.x && e.panel.rect.r <= e.panel.root.r };
        await shot(`70-${ex}-dm-open`);
        if (e.panel.collapsed) { await page.getByRole("button", { name: "Expand panel" }).click(); await page.waitForTimeout(250); }
        // move the panel out of the way of the first rows if it has a corner button
        const inspect = () => page.evaluate(() => {
          const rectOf = (r) => (r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } : null);
          const o = document.querySelector(".dm-inspect-outline");
          const vis = o && getComputedStyle(o).visibility === "visible";
          const sec = document.querySelector("[data-dm-panel] section");
          const gr = document.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
          const hr = document.querySelector('[data-slot="timeline-header"]').getBoundingClientRect();
          const O = vis ? rectOf(o.getBoundingClientRect()) : null;
          return { outline: O, kind: o?.dataset.kind ?? null, badge: o?.querySelector(".dm-inspect-badge")?.textContent ?? null, overGutterPx: O ? Math.max(0, Math.round(gr.right) - O.x) : 0, overHeaderPx: O ? Math.max(0, Math.round(hr.bottom) - O.y) : 0, section: sec?.innerText.replace(/\s+/g, " ").slice(0, 230) ?? null };
        });
        // an empty slot in the first lane
        const spot = await page.evaluate(() => {
          const tl = document.querySelector('[data-slot="timeline"]');
          const sr = tl.querySelector('[data-slot="timeline-scroll"]').getBoundingClientRect();
          const gr = tl.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
          for (const row of tl.querySelectorAll('[data-slot="timeline-row"]')) {
            const q = row.getBoundingClientRect();
            for (let x = gr.right + 20; x < sr.right - 20; x += 16) {
              const y = q.top + q.height - 8;
              const t = document.elementFromPoint(x, y);
              if (t && t.closest('[data-slot="timeline-row"]') === row && !t.closest("[data-cal-event]")) return { x, y, lane: row.dataset.lane, rowRect: [Math.round(q.left), Math.round(q.top), Math.round(q.height)], slotPx: Number(tl.querySelector('[data-slot="timeline-canvas"]').dataset.slotPx), slotMin: Number(tl.querySelector('[data-slot="timeline-canvas"]').dataset.slotMinutes) };
            }
          }
          return null;
        });
        e.slotSpot = spot;
        if (spot) {
          await page.mouse.move(spot.x, spot.y);
          await page.waitForTimeout(350);
          e.inspectSlot = await inspect();
          await shot(`71-${ex}-dm-inspect-slot`);
          // a slot whose left edge sits under the sticky gutter (scroll half a slot)
          const sc = page.locator('[data-slot="timeline-scroll"]').first();
          await sc.evaluate((el, px) => (el.scrollLeft = px), Math.round(spot.slotPx * 2.5));
          await page.waitForTimeout(250);
          const gx = await page.evaluate(() => document.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect().right);
          await page.mouse.move(gx + 4, spot.y);
          await page.waitForTimeout(350);
          e.inspectSlotAtGutterEdge = await inspect();
          await shot(`72-${ex}-dm-inspect-slot-at-gutter`);
          await sc.evaluate((el) => (el.scrollLeft = 0));
          await page.waitForTimeout(200);
        }
        const bar = await page.evaluate(() => {
          const gr = document.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
          for (const b of document.querySelectorAll('[data-slot="timeline"] [data-cal-event]')) {
            const q = b.getBoundingClientRect();
            const x = Math.max(q.left, gr.right) + 6, y = q.top + q.height / 2;
            if (document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y, id: b.dataset.calEvent, lane: b.closest('[data-slot="timeline-lane"]').getAttribute("aria-label"), rect: [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)] };
          }
          return null;
        });
        if (bar) {
          await page.mouse.move(bar.x, bar.y);
          await page.waitForTimeout(350);
          e.inspectBar = { bar, ...(await inspect()) };
          await shot(`73-${ex}-dm-inspect-bar`);
        }
        // the gutter and the header: generic element readout?
        const g0 = await page.locator('[data-slot="resource-gutter"]').first().boundingBox();
        await page.mouse.move(g0.x + 20, g0.y + g0.height / 2);
        await page.waitForTimeout(300);
        e.inspectGutter = await inspect();

        // snap lines
        const btn = page.locator("[data-dm-panel] section > div > button[aria-expanded]").filter({ hasText: "Overlays" }).first();
        if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
        await page.waitForTimeout(250);
        await page.locator("[data-dm-panel]").getByRole("switch", { name: "Snap lines" }).click();
        await page.waitForTimeout(400);
        const snap = () => page.evaluate(() => {
          const el = document.querySelector(".dm-snap-lines");
          if (!el) return null;
          const q = el.getBoundingClientRect();
          const tl = document.querySelector('[data-slot="timeline"]');
          const gr = tl.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
          const sr = tl.querySelector('[data-slot="timeline-scroll"]').getBoundingClientRect();
          const hr = tl.querySelector('[data-slot="timeline-header"]').getBoundingClientRect();
          const row = tl.querySelector('[data-slot="timeline-row"]').getBoundingClientRect();
          const cs = getComputedStyle(el);
          const slotPx = Number(tl.querySelector('[data-slot="timeline-canvas"]').dataset.slotPx);
          // where the first painted line is, against the real slot grid (row.left + k * slotPx)
          const pos = parseFloat(cs.backgroundPositionX);
          const firstLine = q.left + ((pos % slotPx) + slotPx) % slotPx;
          const off = ((firstLine - row.left) % slotPx + slotPx) % slotPx;
          return { display: cs.display, axis: el.dataset.axis, rect: [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)], gutterRight: Math.round(gr.right), scrollRight: Math.round(sr.right), headerBottom: Math.round(hr.bottom), bgSize: cs.backgroundSize, bgPos: cs.backgroundPosition, slotPx, misalignPx: +Math.min(off, slotPx - off).toFixed(2), coversHeaderPx: Math.max(0, Math.round(hr.bottom - q.top)) };
        });
        e.snap0 = await snap();
        await shot(`74-${ex}-dm-snap-lines`);
        await page.locator('[data-slot="timeline-scroll"]').first().evaluate((el) => (el.scrollLeft = 137));
        await page.waitForTimeout(400);
        e.snapScrolled = await snap();
        await shot(`75-${ex}-dm-snap-lines-scrolled`);
        await page.locator("[data-dm-panel]").getByRole("switch", { name: "Snap lines" }).click();
        await page.locator('[data-slot="timeline-scroll"]').first().evaluate((el) => (el.scrollLeft = 0));

        // motion readout during a drag
        const mbtn = page.locator("[data-dm-panel] section > div > button[aria-expanded]").filter({ hasText: "Motion" }).first();
        if ((await btn.getAttribute("aria-expanded")) === "true") await btn.click();
        if ((await mbtn.getAttribute("aria-expanded")) !== "true") await mbtn.click();
        await page.waitForTimeout(300);
        const bar2 = await page.evaluate(() => {
          const gr = document.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
          const p = document.querySelector("[data-dm-panel]").getBoundingClientRect();
          for (const b of document.querySelectorAll('[data-slot="timeline"] [data-cal-event]:not([data-free])')) {
            const q = b.getBoundingClientRect();
            const x = Math.max(q.left, gr.right) + 12, y = q.top + q.height / 2;
            if (x > q.right - 6) continue;
            if (x > p.left - 80 && y > p.top - 10) continue;
            if (document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y, id: b.dataset.calEvent };
          }
          return null;
        });
        if (bar2) {
          await page.mouse.move(bar2.x, bar2.y);
          await page.mouse.down();
          for (let i = 1; i <= 8; i++) { await page.mouse.move(bar2.x + (48 * i) / 8, bar2.y); await page.waitForTimeout(20); }
          await page.waitForTimeout(120);
          e.motion = await page.evaluate((id) => {
            const rows = Object.fromEntries([...document.querySelectorAll("[data-dm-panel] section")].find((s) => /Motion/.test(s.querySelector("button").textContent)).innerText.split("\n").reduce((acc, line, i, arr) => { if (["gesture", "time", "velocity", "peak", "frames"].includes(line)) acc.push([line, arr[i + 1]]); return acc; }, []));
            return { rows, barTime: document.querySelector(`[data-cal-event="${id}"] [data-slot="event-time"]`)?.textContent };
          }, bar2.id);
          await shot(`76-${ex}-dm-motion-during-drag`);
          await page.keyboard.press("Escape");
          await page.mouse.up();
        }
      } catch (err) {
        e.fatal = String(err.message).split("\n")[0].slice(0, 300);
      }
    }
    await ctx.close();
    console.log("dmtl", tag, r["room-booking"].fatal ?? "ok", r["shift-roster"].fatal ?? "ok", errors.length);
    save("dm-timeline", { [tag]: r });
  });
}


/* ───────────────────────────── focus rings in the panel, slow and visual ───────────────────────────── */

async function probeFocus() {
  const results = {};
  await pool(combos([1440, 375]), async ({ scheme, w }) => {
    const { ctx, page, errors, tag, go } = await open(scheme, w);
    const r = (results[tag] = { errors, stops: [] });
    try {
      await go("/demo", "[data-kloq-root] [data-cal-event]");
      await openDM(page);
      if (await page.getByRole("button", { name: "Expand panel" }).count()) await page.getByRole("button", { name: "Expand panel" }).click();
      await page.getByRole("button", { name: "Expand all sections" }).click();
      await page.waitForTimeout(400);
      await page.locator("[data-dm-panel] button").first().focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      const seen = new Set();
      for (let i = 0; i < 60; i++) {
        await page.waitForTimeout(260);
        const f = await page.evaluate(() => {
          const a = document.activeElement;
          if (!a?.closest?.("[data-dm-panel]")) return null;
          const hosts = [a, a.closest("[data-slot]"), a.parentElement, a.closest('[data-slot="slider-thumb"]'), a.closest('[data-slot="switch"]'), a.closest('[data-slot="segmented-control-item"]'), a.closest("label")].filter(Boolean);
          let ring = null;
          for (const el of hosts) {
            const c = getComputedStyle(el);
            if (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 1.5) { ring = `outline ${c.outlineWidth} ${c.outlineColor} offset ${c.outlineOffset} on ${el.dataset.slot ?? el.tagName}`; break; }
            const m = c.boxShadow.match(/0px 0px 0px ([1-9][\d.]*)px/);
            if (m) { ring = `ring ${m[1]}px on ${el.dataset.slot ?? el.tagName}`; break; }
          }
          const q = a.getBoundingClientRect();
          const body = a.closest("[data-dm-panel]").querySelector(":scope > div.overflow-y-auto")?.getBoundingClientRect();
          return { name: (a.getAttribute("aria-label") || a.textContent.trim() || (a.getAttribute("aria-labelledby") && document.getElementById(a.getAttribute("aria-labelledby"))?.textContent) || a.id || a.tagName).slice(0, 28), slot: a.dataset.slot ?? a.closest("[data-slot]")?.dataset.slot ?? a.tagName, ring, fv: a.matches(":focus-visible"), inView: !body || !a.closest("div.overflow-y-auto") || (q.bottom > body.top && q.top < body.bottom), size: `${Math.round(q.width)}x${Math.round(q.height)}` };
        });
        if (!f) break;
        r.stops.push(f);
        const key = `${f.slot}`;
        if (!seen.has(key) && seen.size < 7) {
          seen.add(key);
          await page.locator("[data-dm-panel]").screenshot({ path: `${OUT}/verify-35-dm-focus-${String(seen.size).padStart(2, "0")}-${key.replace(/[^a-z-]/gi, "")}--${tag}.png` });
        }
        await page.keyboard.press("Tab");
      }
      r.noRing = r.stops.filter((x) => !x.ring).map((x) => `${x.slot}:${x.name}`);
      r.outOfView = r.stops.filter((x) => !x.inView).map((x) => x.name);
    } catch (err) {
      r.fatal = String(err.message).split("\n")[0].slice(0, 300);
    }
    await ctx.close();
    console.log("focus", tag, r.fatal ?? "ok", r.stops.length, "noRing", JSON.stringify(r.noRing));
    save("focus", { [tag]: r });
  });
}


/* ───────────────────────────── hero at laptop heights + sticky-header interplay ───────────────────────────── */

async function probeHero2() {
  const results = {};
  const VPS = [[1024, 768], [1366, 768], [1280, 720], [1536, 864], [1440, 900], [768, 1024]];
  const jobs = [];
  for (const scheme of ["light", "dark"]) for (const [w, h] of VPS) { if (scheme === "dark" && w !== 1024 && w !== 1366) continue; jobs.push({ scheme, w, h }); }
  await pool(jobs, async ({ scheme, w, h }) => {
    SIZES[w] = h;
    const { ctx, page, errors, go } = await open(scheme, w);
    await page.setViewportSize({ width: w, height: h });
    const tag = `${scheme}-${w}x${h}`;
    const r = (results[tag] = { errors });
    const shot = (name) => page.screenshot({ path: `${OUT}/verify-${name}--${scheme}-${w}x${h}.png` });
    try {
      await go("/");
      const btn = page.getByRole("button", { name: /design mode|⌥\s*D/i }).first();
      await btn.waitFor({ state: "visible", timeout: 90000 });
      await page.locator("[data-kloq-root] [data-cal-event]").first().waitFor({ state: "visible", timeout: 90000 });
      await page.waitForTimeout(700);
      const facts = () => page.evaluate(() => {
        const rectOf = (r) => (r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } : null);
        const inter = (a, b) => (a && b ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y)) : 0);
        const p = document.querySelector("[data-dm-panel]");
        const root = p?.closest("[data-kloq-root]");
        const header = document.querySelector("header");
        const toggle = [...(root?.querySelectorAll("button[aria-pressed]") ?? [])].find((b) => /design mode|⌥/.test(b.textContent));
        let toolbar = toggle;
        while (toolbar && toolbar.parentElement !== root) toolbar = toolbar.parentElement;
        const P = rectOf(p?.getBoundingClientRect()), R = rectOf(root?.getBoundingClientRect()), H = rectOf(header?.getBoundingClientRect()), T = rectOf(toggle?.getBoundingClientRect()), TB = rectOf(toolbar?.getBoundingClientRect());
        const o = document.querySelector(".dm-inspect-outline");
        const O = o && getComputedStyle(o).visibility === "visible" ? rectOf(o.getBoundingClientRect()) : null;
        const topEl = P && P.h > 6 ? document.elementFromPoint(P.x + P.w / 2, P.y + 4) : null;
        return { panel: P, root: R, header: H, toggle: T, toolbar: TB, frame: rectOf(document.querySelector("[data-design-overlay]")?.getBoundingClientRect()), overHeader: inter(P, H), overToggle: inter(P, T), overToolbar: inter(P, TB), panelTopIs: topEl ? (p.contains(topEl) ? "panel" : topEl.closest("header") ? "site header" : topEl.tagName) : null, outline: O, outlineOverHeader: inter(O, H), headerZ: header ? getComputedStyle(header).zIndex : null, scrollY: Math.round(scrollY), bodyVisible: p ? !!p.querySelector(":scope > div.overflow-y-auto") && p.getBoundingClientRect().height > 80 : false };
      });
      await btn.click();
      await page.locator("[data-dm-panel]").waitFor({ state: "attached", timeout: 150000 });
      await page.waitForTimeout(500);
      r.opened = await facts();
      await shot("55-hero-dm-open");
      // bring the calendar fully under the sticky header and walk the corners
      await page.evaluate(() => { const root = document.querySelector("[data-dm-panel]").closest("[data-kloq-root]"); const hb = document.querySelector("header").getBoundingClientRect().bottom; scrollBy(0, root.getBoundingClientRect().top - hb - 8); });
      await page.waitForTimeout(500);
      r.calendarInView = await facts();
      const move = page.getByRole("button", { name: "Move panel to the next corner" });
      r.corners = [];
      if (await move.isVisible().catch(() => false)) for (let i = 0; i < 4; i++) {
        await move.click();
        await page.waitForTimeout(250);
        const f = await facts();
        r.corners.push({ panel: f.panel, overHeader: f.overHeader, overToggle: f.overToggle, overToolbar: f.overToolbar });
        if (i < 2) await shot(`56-hero-dm-corner-${i}`);
      }
      // top-right corner, then scroll the calendar's top edge above the viewport
      for (let i = 0; i < 4; i++) { const f = await facts(); if (f.panel.y < f.frame.y + f.frame.h / 2 - 20 && f.panel.x > f.frame.x + f.frame.w / 2) break; await move.click(); await page.waitForTimeout(200); }
      await page.evaluate(() => scrollBy(0, 160));
      await page.waitForTimeout(500);
      r.rootAboveViewport = await facts();
      await shot("57-hero-dm-top-corner-under-site-header");
      // an event straddling the header's bottom edge
      const ok = await page.evaluate(() => {
        const root = document.querySelector("[data-dm-panel]").closest("[data-kloq-root]");
        const hb = document.querySelector("header").getBoundingClientRect().bottom;
        const sc = root.querySelector("[data-cal-scroll]");
        for (const b of root.querySelectorAll("[data-cal-canvas] [data-cal-event]")) {
          const q = b.getBoundingClientRect();
          if (q.height < 28 || q.left > innerWidth / 2) continue;
          scrollBy(0, q.top - (hb - 12));
          return true;
        }
        return false;
      });
      await page.waitForTimeout(500);
      if (ok) {
        const pt = await page.evaluate(() => {
          const root = document.querySelector("[data-dm-panel]").closest("[data-kloq-root]");
          const hb = document.querySelector("header").getBoundingClientRect().bottom;
          for (const b of root.querySelectorAll("[data-cal-canvas] [data-cal-event]")) {
            const q = b.getBoundingClientRect();
            if (q.top < hb - 4 && q.bottom > hb + 8) { const x = q.left + q.width / 2, y = hb + 5; if (document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y, top: Math.round(q.top), hb: Math.round(hb) }; }
          }
          return null;
        });
        r.straddle = pt;
        if (pt) {
          await page.mouse.move(pt.x, pt.y);
          await page.waitForTimeout(350);
          r.outlineAtHeaderEdge = await facts();
          await shot("58-hero-dm-outline-at-site-header");
        }
      }
    } catch (err) {
      r.fatal = String(err.message).split("\n")[0].slice(0, 300);
    }
    await ctx.close();
    console.log("hero2", tag, r.fatal ?? "ok", errors.length);
    save("hero2", { [tag]: r });
  });
}


/* ───────────────────────────── perf: DOM size + who re-renders (dev-mode fiber walk) ───────────────────────────── */

const RENDER_HOOK = () => {
  window.__renders = {};
  window.__commits = 0;
  window.__track = false;
  const nameOf = (f) => {
    const t = f.type, e = f.elementType;
    return (t && (t.displayName || t.name)) || (e && (e.displayName || e.name)) || (e && e.type && (e.type.displayName || e.type.name)) || (t && t.render && (t.render.displayName || t.render.name)) || null;
  };
  const visit = (fiber) => {
    const alt = fiber.alternate;
    const tag = fiber.tag;
    if (tag === 0 || tag === 1 || tag === 11 || tag === 14 || tag === 15) {
      const rendered = alt ? (fiber.flags & 1) === 1 : true;
      if (rendered) {
        const n = nameOf(fiber);
        if (n) window.__renders[n] = (window.__renders[n] || 0) + 1;
      }
    }
    if (!alt || fiber.child !== alt.child) {
      let c = fiber.child;
      while (c) { visit(c); c = c.sibling; }
    }
  };
  const renderers = new Map();
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers, supportsFiber: true, isDisabled: false,
    inject(r) { const id = renderers.size + 1; renderers.set(id, r); return id; },
    onCommitFiberRoot(id, root) { window.__commits++; if (!window.__track) return; try { visit(root.current); } catch (e) { window.__renderErr = String(e); } },
    onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, setStrictMode() {}, checkDCE() {},
    on() {}, off() {}, emit() {}, sub() { return () => {}; },
  };
};

async function probePerf() {
  const results = {};
  const { ctx, page, errors, go, center } = await open("light", 1440, { init: RENDER_HOOK });
  const r = (results["light-1440"] = { errors });
  const KEEP = /^(Timeline|ResourceGutter|DesignMode|Overlay$|Panel$|InspectSection|InspectLayer|MotionSection|OverlaysSection|ThemeSection|NetworkSection|Telemetry|Section$|EventBlock|KloqApp|CalendarApp|Kloq$|EventOverflow|LazyOverlay|WeekGrid|DayColumn|TimeGutter|Nav$)/;
  const measure = async (label, fn, settleMs = 500) => {
    await page.evaluate(() => { window.__renders = {}; window.__commits = 0; window.__track = true; });
    await fn();
    await page.waitForTimeout(settleMs);
    const out = await page.evaluate(() => { window.__track = false; return { commits: window.__commits, renders: window.__renders, err: window.__renderErr ?? null }; });
    const kept = Object.fromEntries(Object.entries(out.renders).filter(([k]) => KEEP.test(k)).sort((a, b) => b[1] - a[1]));
    return { commits: out.commits, renders: kept, totalComponentsRendered: Object.values(out.renders).reduce((a, b) => a + b, 0), err: out.err };
  };
  try {
    for (const ex of ["shift-roster", "room-booking"]) {
      const e = (r[ex] = {});
      await go(`/docs/examples/${ex}`, "[data-cal-event]");
      await center();
      e.hookAlive = await page.evaluate(() => window.__commits);
      e.dom = await page.evaluate(() => {
        const tl = document.querySelector('[data-slot="timeline"]');
        return {
          nodes: tl.querySelectorAll("*").length,
          bars: tl.querySelectorAll("[data-cal-event]").length,
          nodesPerBar: tl.querySelector("[data-cal-event]").querySelectorAll("*").length + 1,
          lanes: tl.querySelectorAll('[data-slot="timeline-lane"]').length,
          majorRules: tl.querySelectorAll(".tl-slot-lines > div").length,
          headerNodes: tl.querySelector('[data-slot="timeline-header"]').querySelectorAll("*").length,
          offhourBands: tl.querySelectorAll(".cal-offhours").length,
          slotLinesBg: getComputedStyle(tl.querySelector(".tl-slot-lines")).backgroundImage.slice(0, 60),
          rootNodes: tl.closest("[data-kloq-root]").querySelectorAll("*").length,
        };
      });
      const bar = await page.evaluate(() => {
        const gr = document.querySelector('[data-slot="resource-gutter"]').getBoundingClientRect();
        for (const b of document.querySelectorAll('[data-slot="timeline"] [data-cal-event]:not([data-free])')) {
          const q = b.getBoundingClientRect();
          const x = Math.max(q.left, gr.right) + 14, y = q.top + q.height / 2;
          if (x < q.right - 20 && document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y, id: b.dataset.calEvent };
        }
        return null;
      });
      e.idle2s = await measure("idle", async () => page.waitForTimeout(2000), 100);
      e.hoverSweep = await measure("hover", async () => { for (let i = 0; i < 12; i++) { await page.mouse.move(bar.x + i * 30, bar.y + (i % 3) * 30); await page.waitForTimeout(20); } });
      e.dragNoDrop = await measure("drag", async () => { await page.mouse.move(bar.x, bar.y); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(bar.x + i * 6, bar.y); await page.waitForTimeout(16); } }, 200);
      e.dragDrop = await measure("drop", async () => { await page.mouse.up(); }, 700);
      await page.keyboard.press("Escape"); await page.waitForTimeout(400);
      await page.keyboard.press("Escape"); await page.waitForTimeout(300);
      e.clickSelect = await measure("click", async () => { await page.mouse.click(bar.x + 60, bar.y); }, 900);
      e.escape = await measure("escape", async () => { await page.keyboard.press("Escape"); }, 600);
      await page.keyboard.press("Escape"); await page.waitForTimeout(300);
      await page.locator(`[data-cal-event="${bar.id}"]`).focus();
      e.arrowRight = await measure("arrow", async () => { await page.keyboard.press("ArrowRight"); }, 500);
      e.arrowLeft = await measure("arrow", async () => { await page.keyboard.press("ArrowLeft"); }, 500);
      e.altMove = await measure("alt-move", async () => { await page.keyboard.press("Alt+ArrowRight"); }, 600);
      e.recolor = await measure("recolor", async () => { await page.keyboard.press("2"); }, 500);
      e.hscroll = await measure("scroll", async () => { await page.locator('[data-slot="timeline-scroll"]').first().evaluate((el) => (el.scrollLeft += 300)); }, 400);
      if (await page.locator("[data-dm-hint]").count()) {
        e.openDesignMode = await measure("dm-open", async () => { await page.locator("[data-dm-hint] button").click(); await page.locator("[data-dm-panel]").waitFor(); }, 600);
        e.dmHoverSweep = await measure("dm-hover", async () => { for (let i = 0; i < 12; i++) { await page.mouse.move(bar.x + i * 25, bar.y + (i % 4) * 40); await page.waitForTimeout(30); } }, 400);
        e.dmAltMove = await measure("dm-alt-move", async () => { await page.keyboard.press("Alt+ArrowLeft"); }, 600);
      }
    }
    // /demo: the hint and overlay against unrelated store changes
    const d = (r.demo = {});
    await go("/demo", "[data-kloq-root] [data-cal-event]");
    const ev = await page.evaluate(() => {
      for (const b of document.querySelectorAll("[data-kloq-root] [data-cal-canvas] [data-cal-event]")) {
        const q = b.getBoundingClientRect();
        const x = q.left + q.width / 2, y = q.top + Math.min(q.height / 2, 12);
        if (q.height > 24 && y > 160 && y < innerHeight - 160 && document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y, id: b.dataset.calEvent };
      }
      return null;
    });
    d.idle2s = await measure("idle", async () => page.waitForTimeout(2000), 100);
    d.select = await measure("select", async () => { await page.mouse.click(ev.x, ev.y); }, 900);
    d.escape = await measure("escape", async () => { await page.keyboard.press("Escape"); }, 600);
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    await page.locator(`[data-cal-event="${ev.id}"]`).focus();
    d.altArrowMove = await measure("move", async () => { await page.keyboard.press("Alt+ArrowDown"); }, 700);
    d.nextWeek = await measure("next", async () => { await page.getByRole("button", { name: /^Next/ }).first().click(); }, 900);
    d.openDesignMode = await measure("dm-open", async () => { await page.locator("[data-dm-hint] button").click(); await page.locator("[data-dm-panel]").waitFor(); }, 700);
    d.dmIdle2s = await measure("dm-idle", async () => page.waitForTimeout(2000), 100);
    d.dmNextWeek = await measure("dm-next", async () => { await page.getByRole("button", { name: /^Next/ }).first().click(); }, 900);
    d.dmHover = await measure("dm-hover", async () => { for (let i = 0; i < 12; i++) { await page.mouse.move(300 + i * 40, 300 + (i % 4) * 50); await page.waitForTimeout(30); } }, 400);
  } catch (err) {
    r.fatal = String(err.message).split("\n")[0].slice(0, 300);
  }
  await ctx.close();
  console.log("perf", r.fatal ?? "ok", errors.length);
  save("perf", results);
}

/* ───────────────────────────── storage: TLD-20 ───────────────────────────── */

async function probeStorage() {
  const results = {};
  const { ctx, page, errors, go, center } = await open("light", 1440);
  const r = (results["light-1440"] = { errors });
  const keys = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => /design|kloq/.test(k)).map((k) => [k, localStorage.getItem(k).slice(0, 90)])));
  try {
    await go("/demo", "[data-kloq-root] [data-cal-event]");
    r.demoBefore = Object.keys(await keys());
    await openDM(page);
    await page.locator("[data-dm-panel] section > div > button[aria-expanded]").filter({ hasText: "Overlays" }).first().click();
    await page.getByRole("button", { name: "Move panel to the next corner" }).click();
    await page.waitForTimeout(300);
    r.demoAfter = await keys();
    await page.reload({ waitUntil: "load" });
    await page.locator("[data-kloq-root] [data-cal-event]").first().waitFor({ timeout: 90000 });
    await page.waitForTimeout(1200);
    await openDM(page);
    r.demoRestored = await page.evaluate(() => ({ open: [...document.querySelectorAll("[data-dm-panel] section > div > button[aria-expanded]")].map((b) => `${b.textContent.trim().slice(0, 8)}:${b.getAttribute("aria-expanded")}`), left: Math.round(document.querySelector("[data-dm-panel]").getBoundingClientRect().left) }));
    // storage={false} host
    await go("/docs/examples/room-booking", "[data-cal-event]");
    await center();
    r.exampleBefore = await keys();
    await openDM(page);
    await page.locator("[data-dm-panel] section > div > button[aria-expanded]").filter({ hasText: "Theme" }).first().click();
    await page.getByRole("button", { name: "Move panel to the next corner" }).click();
    await page.waitForTimeout(300);
    r.exampleAfter = await keys();
    r.exampleState = await page.evaluate(() => ({ open: [...document.querySelectorAll("[data-dm-panel] section > div > button[aria-expanded]")].map((b) => `${b.textContent.trim().slice(0, 8)}:${b.getAttribute("aria-expanded")}`), left: Math.round(document.querySelector("[data-dm-panel]").getBoundingClientRect().left) }));
  } catch (err) {
    r.fatal = String(err.message).split("\n")[0].slice(0, 300);
  }
  await ctx.close();
  console.log("storage", r.fatal ?? "ok");
  save("storage", results);
}

/* ───────────────────────────── consistency with the calendar's week view ───────────────────────────── */

async function probeConsistency() {
  const results = {};
  await pool(combos([1440]), async ({ scheme, w }) => {
    const { ctx, page, errors, tag, shot, go, center } = await open(scheme, w);
    const r = (results[tag] = { errors });
    const blockFacts = (sel) => page.evaluate((sel) => {
      const b = document.querySelector(sel);
      if (!b) return null;
      const cs = getComputedStyle(b);
      const title = b.querySelector("span.truncate") ?? b.querySelector("span:not([aria-hidden])");
      const time = b.querySelector('[data-slot="event-time"]');
      const bar = b.querySelector('[data-slot="event-bar"]');
      return {
        radius: cs.borderRadius, padL: cs.paddingLeft, padR: cs.paddingRight, bg: cs.backgroundColor, h: Math.round(b.getBoundingClientRect().height),
        title: title ? `${getComputedStyle(title).fontSize}/${getComputedStyle(title).fontWeight}/${getComputedStyle(title).lineHeight}` : null,
        time: time ? `${getComputedStyle(time).fontSize}/${getComputedStyle(time).fontWeight}` : null,
        barW: bar ? getComputedStyle(bar).width : null, cursor: cs.cursor, transition: cs.transitionProperty + " " + cs.transitionDuration,
        shadow: cs.boxShadow.slice(0, 200),
      };
    }, sel);
    try {
      // calendar reference
      await go("/demo", "[data-kloq-root] [data-cal-event]");
      const ev = await page.evaluate(() => {
        for (const b of document.querySelectorAll("[data-kloq-root] [data-cal-canvas] [data-cal-event]")) {
          const q = b.getBoundingClientRect();
          const x = q.left + q.width / 2, y = q.top + Math.min(q.height / 2, 12);
          if (q.height > 40 && y > 160 && y < innerHeight - 200 && document.elementFromPoint(x, y)?.closest("[data-cal-event]") === b) return { x, y, id: b.dataset.calEvent };
        }
        return null;
      });
      const cal = (r.calendar = {});
      const csel = `[data-cal-event="${ev.id}"]`;
      cal.rest = await blockFacts(csel);
      cal.gutter = await page.evaluate(() => { const g = [...document.querySelectorAll("[data-kloq-root] span")].find((s) => /^\d{1,2} (AM|PM)$/.test(s.textContent.trim())); const c = g ? getComputedStyle(g) : null; return c ? `${g.textContent.trim()} ${c.fontSize}/${c.fontWeight}/${c.color}/tnum:${c.fontVariantNumeric}` : null; });
      cal.dayHeader = await page.evaluate(() => { const g = [...document.querySelectorAll("[data-kloq-root] *")].find((s) => s.children.length <= 2 && /^(Mon|Tue|Wed|Thu|Fri)\s*\d+$/.test(s.textContent.trim())); const c = g ? getComputedStyle(g) : null; return c ? `${g.textContent.trim()} ${c.fontSize}/${c.fontWeight}/${c.color}` : null; });
      cal.viewButton = await page.evaluate(() => [...document.querySelectorAll("[data-kloq-root] button")].map((b) => b.textContent.trim()).find((t) => /^(Week|Day|Month|Timeline|\d days)/.test(t)) ?? null);
      await page.mouse.move(ev.x, ev.y);
      await page.waitForTimeout(250);
      cal.hover = await blockFacts(csel);
      await page.mouse.click(ev.x, ev.y);
      await page.waitForTimeout(800);
      cal.selected = await blockFacts(csel);
      await shot("80-calendar-selected");
      await page.keyboard.press("Escape"); await page.waitForTimeout(400); await page.keyboard.press("Escape");
      await page.locator(csel).focus();
      await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
      await page.waitForTimeout(300);
      cal.focus = await blockFacts(csel);
      await page.mouse.click(ev.x, ev.y, { button: "right" });
      await page.waitForTimeout(500);
      cal.menu = await page.evaluate(() => { const pop = document.querySelector('[data-slot="context-menu-popup"]'); const cs = pop ? getComputedStyle(pop) : null; return { items: [...document.querySelectorAll('[data-slot="context-menu-popup"] [role="menuitem"]')].map((e) => e.innerText.replace(/\s+/g, " ").trim().slice(0, 30)), popup: cs ? `${cs.borderRadius} ${cs.backgroundColor} ${cs.fontSize} minw:${cs.minWidth}` : null }; });
      await shot("81-calendar-context-menu");
      await page.keyboard.press("Escape");
      cal.now = await page.evaluate(() => { const n = document.querySelector('[data-kloq-root] .bg-\\(--kloq-now\\)'); return n ? getComputedStyle(n).backgroundColor : null; });
      // cut: where does focus go, what is announced (compare with the timeline)
      await page.locator(csel).focus();
      await page.keyboard.press("ArrowDown"); await page.waitForTimeout(250);
      await page.keyboard.press("ControlOrMeta+c"); await page.waitForTimeout(250);
      const liveC = await page.evaluate(() => [...document.querySelectorAll("[aria-live]")].map((l) => l.textContent.trim()).filter(Boolean));
      await page.keyboard.press("ControlOrMeta+x"); await page.waitForTimeout(500);
      cal.cut = await page.evaluate(() => ({ active: document.activeElement?.dataset?.calEvent ?? document.activeElement?.tagName, live: [...document.querySelectorAll("[aria-live]")].map((l) => l.textContent.trim()).filter(Boolean) }));
      cal.copyLive = liveC;

      // timeline
      for (const ex of ["room-booking", "shift-roster"]) {
        const t = (r[ex] = {});
        await go(`/docs/examples/${ex}`, "[data-cal-event]");
        await center();
        const id = ex === "room-booking" ? "rb-focus" : "ada-0";
        const tsel = `[data-cal-event="${id}"]`;
        t.rest = await blockFacts(tsel);
        t.axisTick = await page.evaluate(() => { const g = document.querySelector('[data-slot="timeline-ticks"] span'); const c = getComputedStyle(g); return `${g.textContent.trim()} ${c.fontSize}/${c.fontWeight}/${c.color}/tnum:${c.fontVariantNumeric}`; });
        t.dayTier = await page.evaluate(() => { const g = document.querySelector('[data-slot="timeline-days"] span'); if (!g) return null; const c = getComputedStyle(g); return `${g.textContent.trim()} ${c.fontSize}/${c.fontWeight}/${c.color}`; });
        t.gutterLabel = await page.evaluate(() => { const g = document.querySelector('[data-slot="resource-gutter"] span'); const c = getComputedStyle(g); const s = g.nextElementSibling ? getComputedStyle(g.nextElementSibling) : null; return `${c.fontSize}/${c.fontWeight} + ${s ? `${s.fontSize}/${s.color}` : "-"}`; });
        t.viewButton = await page.evaluate(() => [...document.querySelector('[data-slot="timeline"]').closest("[data-kloq-root]").querySelectorAll("button")].map((b) => b.textContent.trim()).find((x) => /^(Week|Day|Month|Timeline|\d days)/.test(x)) ?? null);
        const bb = await page.locator(tsel).boundingBox();
        const gb = await page.locator('[data-slot="resource-gutter"]').first().boundingBox();
        const px = Math.max(bb.x, gb.x + gb.width) + 16, py = bb.y + bb.height / 2;
        await page.mouse.move(px, py);
        await page.waitForTimeout(250);
        t.hover = await blockFacts(tsel);
        await page.mouse.click(px, py);
        await page.waitForTimeout(800);
        t.selected = await blockFacts(tsel);
        await shot(`82-${ex}-selected`);
        await page.keyboard.press("Escape"); await page.waitForTimeout(400); await page.keyboard.press("Escape");
        await page.locator(tsel).focus();
        await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
        await page.waitForTimeout(300);
        t.focus = await blockFacts(tsel);
        if (ex === "room-booking") {
          await page.mouse.click(px, py, { button: "right" });
          await page.waitForTimeout(500);
          t.menu = await page.evaluate(() => { const pop = document.querySelector('[data-slot="context-menu-popup"]'); const cs = pop ? getComputedStyle(pop) : null; return { items: [...document.querySelectorAll('[data-slot="context-menu-popup"] [role="menuitem"]')].map((e) => e.innerText.replace(/\s+/g, " ").trim().slice(0, 30)), popup: cs ? `${cs.borderRadius} ${cs.backgroundColor} ${cs.fontSize} minw:${cs.minWidth}` : null }; });
          await shot("83-room-context-menu");
          await page.keyboard.press("Escape");
          // the view switcher
          const vb = page.locator('[data-slot="timeline"]').first().locator("xpath=ancestor::*[@data-kloq-root][1]").getByRole("button", { name: /Timeline/ }).first();
          if (await vb.count()) {
            await vb.click();
            await page.waitForTimeout(500);
            t.viewMenu = await page.evaluate(() => [...document.querySelectorAll('[role="menuitemradio"], [role="option"], [role="menuitem"]')].map((e) => `${e.textContent.trim().slice(0, 16)}${e.getAttribute("aria-checked") === "true" || e.hasAttribute("data-selected") || e.getAttribute("aria-selected") === "true" ? " ✓" : ""}`));
            await shot("84-room-view-menu");
            await page.keyboard.press("Escape");
          }
        }
        t.now = await page.evaluate(() => { const n = document.querySelector('[data-slot="timeline-now"] span[aria-hidden]'); return n ? getComputedStyle(n).backgroundColor : null; });
      }
    } catch (err) {
      r.fatal = String(err.message).split("\n")[0].slice(0, 300);
    }
    await ctx.close();
    console.log("consistency", tag, r.fatal ?? "ok", errors.length);
    save("consistency", { [tag]: r });
  });
}


/* ───────────────────────────── extras: bulk ⌥-move, paste placement, all-day toggle, inspect badge ───────────────────────────── */

async function probeExtras() {
  const { ctx, page, errors, shot, go, center } = await open("light", 1440);
  const r = { errors };
  try {
    await go("/docs/examples/room-booking", "[data-cal-event]");
    await center();
    const labels = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-slot="timeline"] [data-cal-event]')].map((x) => [x.dataset.calEvent.slice(0, 14), `${x.closest('[data-slot="timeline-row"]').dataset.lane}: ${x.getAttribute("aria-label")}`])));
    const live = () => page.evaluate(() => [...document.querySelectorAll("[aria-live]")].map((l) => l.textContent.trim()).filter(Boolean));
    await page.locator('[data-cal-event="rb-budget"]').focus();
    await page.keyboard.press("ArrowRight"); await page.waitForTimeout(250);
    await page.keyboard.press("Shift+ArrowRight"); await page.waitForTimeout(250);
    const before = await labels();
    await page.keyboard.press("Alt+ArrowRight"); await page.waitForTimeout(500);
    const after = await labels();
    r.bulkAltMove = { selectedBefore: Object.values(before).filter((v) => /selected$/.test(v)), changed: Object.keys(after).filter((k) => after[k] !== before[k]).map((k) => `${before[k]} -> ${after[k]}`), live: await live() };
    await shot("27-room-booking-bulk-alt-move");
    await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    await page.locator('[data-cal-event="rb-demo"]').focus();
    await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(200);
    await page.keyboard.press("ArrowRight"); await page.waitForTimeout(200);
    const b0 = await labels();
    await page.keyboard.press("ControlOrMeta+c"); await page.waitForTimeout(200);
    const liveCopy = await live();
    await page.keyboard.press("ControlOrMeta+v"); await page.waitForTimeout(600);
    const b1 = await labels();
    r.paste = { source: b0["rb-demo"], pasted: Object.keys(b1).filter((k) => !(k in b0)).map((k) => b1[k]), liveAfterCopy: liveCopy, liveAfterPaste: await live() };
    await shot("28-room-booking-paste");

    // the event panel's pressed "All day" toggle on an editable all-day booking (overlays' component, opened from the roster)
    await go("/docs/examples/shift-roster", "[data-cal-event]");
    await center();
    const chip = page.locator('[data-cal-event="chloe-off-0"]');
    const bb = await chip.boundingBox();
    await page.mouse.click(bb.x + 200, bb.y + bb.height / 2);
    await page.waitForTimeout(1200);
    await shot("86-roster-allday-toggle-in-event-panel");
    r.allDayToggle = await page.evaluate(() => [...(document.querySelector("[data-event-panel]")?.querySelectorAll('[data-slot="toggle"]') ?? [])].map((t) => { const c = getComputedStyle(t); return { text: t.textContent.trim(), pressed: t.getAttribute("aria-pressed"), color: c.color, bg: c.backgroundColor }; }));
    await page.keyboard.press("Escape");

    // inspect badge computed style
    await go("/demo", "[data-kloq-root] [data-cal-event]");
    await openDM(page);
    const ev = await page.locator("[data-kloq-root] [data-cal-canvas] [data-cal-event]").first().boundingBox();
    await page.mouse.move(ev.x + ev.width / 2, ev.y + 8);
    await page.waitForTimeout(400);
    r.badge = await page.evaluate(() => { const b = document.querySelector(".dm-inspect-badge"); const c = getComputedStyle(b); return { color: c.color, bg: c.backgroundColor, font: c.fontSize, padding: c.padding }; });
  } catch (err) {
    r.fatal = String(err.message).split("\n")[0].slice(0, 300);
  }
  await ctx.close();
  console.log("extras", r.fatal ?? "ok");
  save("extras", { "light-1440": r });
}

/*__MORE__*/

const run = { layout: probeLayout, select: probeSelect, keys: probeKeys, panel: probePanel, hint: probeHint, hero: probeHero, bars: probeBars, dmtl: probeDmTimeline, focus: probeFocus, hero2: probeHero2, perf: probePerf, storage: probeStorage, consistency: probeConsistency, extras: probeExtras };
for (const p of PROBES) {
  if (!run[p]) { console.log("unknown probe", p); continue; }
  await run[p]();
}
await browser.close();
