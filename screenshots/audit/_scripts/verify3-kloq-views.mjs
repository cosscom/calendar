// Round-3 independent re-audit probe for area `kloq-views`.
//
//   ONLY=<group>[,<group>] node screenshots/audit/_scripts/verify3-kloq-views.mjs
//   groups: hydration, frame, phone, keys, toolbar, examples, touch, themes, narrow, morph, panel, sweep, misc, perf
//   → screenshots/audit/round-3/kloq-views/verify-NN-…--<scheme>-<width>.png
//   → screenshots/audit/round-3/kloq-views/verify-report.json  (each group merges its own key)
//
// Read-only against the shared dev server; writes only verify-* files.

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../..");
const OUT = path.resolve(HERE, "../round-3/kloq-views");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
// one file per process, merged by `ONLY=merge` into verify-report.json
const REPORT = path.join(OUT, ONLY && !ONLY.has("merge") ? `verify-report.${[...ONLY].join("+")}.json` : "verify-report.json");
const FRAMES = process.env.FRAMES_DIR ?? path.join(OUT, "verify-frames");
const want = (g) => !ONLY || ONLY.has(g);

const report = {};
const save = () => {
  const disk = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, "utf8")) : {};
  fs.writeFileSync(REPORT, JSON.stringify({ ...disk, ...report }, null, 1));
};

// newest source mtime: a load that overlaps an edit by another agent can hot-reload mid-hydration
const SRC_DIRS = ["packages/kloq/src", "src", "content"].map((d) => path.join(REPO, d));
function newestSource() {
  let newest = 0;
  let file = "";
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const m = fs.statSync(p).mtimeMs;
        if (m > newest) {
          newest = m;
          file = p;
        }
      }
    }
  };
  for (const d of SRC_DIRS) if (fs.existsSync(d)) walk(d);
  return { newest, file: path.relative(REPO, file) };
}
/** Wraps a load: `overlap` is the file edited during (or within 4s before) it, else null. */
async function guarded(fn) {
  const t0 = Date.now();
  const out = await fn();
  const n = newestSource();
  return { out, overlap: n.newest >= t0 - 4000 ? n.file : null };
}

const browser = await chromium.launch();
const fixedNow = new Date();
fixedNow.setHours(10, 30, 0, 0);

async function open({
  scheme = "light",
  width = 1440,
  height,
  theme,
  url = "/demo",
  touch = false,
  dpr,
  onboarded = true,
  js = true,
  locale,
  timezoneId,
  reducedMotion = "reduce",
  fixTime = true,
  now,
  init,
  wait = true,
  waitUntil = "domcontentloaded",
  storage,
}) {
  const h = height ?? (width <= 400 ? 812 : width <= 768 ? 1024 : width === 1024 ? 768 : 900);
  const ctx = await browser.newContext({
    viewport: { width, height: h },
    deviceScaleFactor: dpr ?? (touch ? 2 : 1),
    hasTouch: touch,
    isMobile: touch,
    colorScheme: scheme,
    reducedMotion,
    javaScriptEnabled: js,
    ...(locale ? { locale } : {}),
    ...(timezoneId ? { timezoneId } : {}),
  });
  const page = await ctx.newPage();
  const errors = [];
  const warnings = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 700));
    else if (m.type() === "warning") warnings.push(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 700)}`));
  if (fixTime && js) await page.clock.setFixedTime(now ?? fixedNow);
  if (js)
    await page.addInitScript(
      ({ scheme, theme, onboarded, storage }) => {
        try {
          if (onboarded) localStorage.setItem("kloq-demo-onboarded", "1");
          localStorage.setItem("kloq-scheme", scheme);
          if (theme) localStorage.setItem("kloq-theme", theme);
          localStorage.removeItem("kloq:design-panel:v1");
          for (const [k, v] of Object.entries(storage ?? {})) localStorage.setItem(k, v);
        } catch {}
      },
      { scheme, theme, onboarded, storage },
    );
  if (init) await init(page, ctx);
  await page.goto(`${BASE}${url}`, { timeout: 180_000, waitUntil });
  if (wait && js) {
    await page
      .waitForSelector("[data-cal-canvas], [data-month-day], [data-year-day], [data-agenda-day]", { timeout: 120_000 })
      .catch(() => {});
    if (url.startsWith("/demo") && onboarded)
      await page.waitForSelector("[data-cal-event]", { timeout: 180_000 }).catch(() => errors.push("verify: no [data-cal-event] after 180s"));
    if (/[?&]events=/.test(url))
      await page.getByText(/events in store|loaded/).first().waitFor({ timeout: 120_000 }).catch(() => errors.push("verify: stress label never appeared"));
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await page.waitForTimeout(900);
  }
  const tag = `${scheme}-${width}`;
  const shot = async (name, opts = {}) => {
    const file = `verify-${name}--${tag}.png`;
    await page.screenshot({ path: path.join(OUT, file), ...opts });
    return file;
  };
  const focusCalendar = () => page.locator("[data-kloq-root] h1").first().click({ force: true }).catch(() => {});
  const key = async (k, pause = 500) => {
    await focusCalendar();
    await page.keyboard.press(k);
    await page.waitForTimeout(pause);
  };
  return { page, ctx, shot, key, tag, errors, warnings, focusCalendar, close: () => ctx.close() };
}

const isHydration = (t) => /hydrat|didn't match|did not match|server rendered HTML/i.test(t);

const hydrated = (page, sel = "[data-kloq-root]") =>
  page
    .waitForFunction(
      (sel) => {
        const el = document.querySelector(sel);
        return !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber") || k.startsWith("__reactProps"));
      },
      sel,
      { timeout: 180_000 },
    )
    .catch(() => {});

/** Every calendar on the page: what it says the date is, against the browser's own clock. */
const calendarsState = () => {
  const today = new Date();
  const out = [];
  for (const root of document.querySelectorAll("[data-kloq-root]:not([data-kloq-portal])")) {
    if (root.parentElement?.closest("[data-kloq-root]:not(body):not(html)") && root.tagName !== "DIV") continue;
    const region = root.querySelector(':scope > [role="region"]');
    if (!region) continue;
    const heads = [...region.querySelectorAll("[data-cal-day-header]")];
    const canvasEl = region.querySelector("[data-cal-canvas]");
    const pill = heads.find((h) => h.querySelector(".bg-primary"));
    const nowDot = region.querySelector('[class*="kloq-now"]');
    const nowLine = nowDot?.closest(".absolute");
    const canvas = canvasEl?.getBoundingClientRect();
    const dates = heads.map((h) => Number(h.querySelector(".size-5")?.textContent ?? NaN));
    const monthToday = region.querySelector('[data-month-day] [aria-current="date"], [data-month-open][aria-current="date"]');
    out.push({
      label: region.getAttribute("aria-label"),
      headers: heads.map((h) => h.innerText.replace(/\s+/g, " ").trim()).join(" | "),
      pill: pill ? Number(pill.querySelector(".size-5")?.textContent) : null,
      todayShown: dates.includes(today.getDate()),
      nowLineCol: nowLine && canvas ? Math.round(((nowLine.getBoundingClientRect().left - canvas.left) / canvas.width) * heads.length) : null,
      nowLineDate: nowLine && canvas ? dates[Math.round(((nowLine.getBoundingClientRect().left - canvas.left) / canvas.width) * heads.length)] : null,
      title: root.querySelector('button[aria-label*="jump to a month"]')?.textContent ?? null,
      monthToday: monthToday?.textContent?.trim() ?? null,
      firstColumn: canvasEl?.querySelector('[role="list"]')?.getAttribute("aria-label")?.split(",").slice(0, 2).join(",") ?? null,
      events: region.querySelectorAll("[data-cal-event]").length,
      firstHour: region.querySelector("[data-cal-scroll] .text-2xs, [data-cal-scroll] span")?.textContent ?? null,
    });
  }
  return {
    clientToday: today.toDateString(),
    clientDate: today.getDate(),
    lang: navigator.language,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    calendars: out,
  };
};

const VIEWS = [["w", "week"], ["3", "3day"], ["d", "day"], ["m", "month"], ["y", "year"], ["a", "agenda"]];

const nav = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: Math.round(r.left * 10) / 10,
        y: Math.round(r.top * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
        font: `${cs.fontSize}/${cs.fontWeight}`,
        text: (el.textContent || "").trim().slice(0, 40),
        clipped: el.scrollWidth > el.clientWidth + 1 || [...el.querySelectorAll("*")].some((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).textOverflow === "ellipsis"),
      };
    };
    const bar = document.querySelector("[data-kloq-root] header");
    const reset = [...(bar?.querySelectorAll("button") ?? [])].find((b) => /Reset/.test(b.textContent));
    return {
      prev: box(document.querySelector('button[aria-label^="Previous"]')),
      next: box(document.querySelector('button[aria-label^="Next"]')),
      today: box([...(bar?.querySelectorAll("button") ?? [])].find((b) => b.textContent.trim() === "Today")),
      title: box(document.querySelector('button[aria-label*="jump to a month"]')),
      switcher: box(document.querySelector('button[aria-label$="calendar view"]')),
      reset: reset ? { ...box(reset), visible: reset.getBoundingClientRect().width > 0 } : null,
      toolbarH: bar ? Math.round(bar.getBoundingClientRect().height) : null,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });

// every visible text node in `root`: effective colour over the composited background
const contrastSweep = (rootSel) => {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const paint = (c) => {
    cx.fillStyle = "#000";
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
  };
  const lum = ([r, g, b]) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const root = document.querySelector(rootSel) ?? document.body;
  const seen = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    if (el.closest(".sr-only, [hidden], [aria-hidden='true'].invisible, .invisible")) continue;
    if (r.width <= 1 && r.height <= 1) continue;
    let opacity = 1;
    const chain = [];
    for (let n = el; n; n = n.parentElement) {
      chain.unshift(n);
      opacity *= Number(getComputedStyle(n).opacity);
    }
    if (opacity === 0) continue;
    cx.clearRect(0, 0, 1, 1);
    paint(document.documentElement.classList.contains("dark") ? "#000" : "#fff");
    for (const n of chain) {
      const st = getComputedStyle(n);
      paint(st.backgroundColor);
    }
    const bg = [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    cx.globalAlpha = opacity;
    paint(cs.color);
    cx.globalAlpha = 1;
    const fg = [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    const ratio = Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
    const cls = (el.getAttribute("class") || "").split(/\s+/).filter((c) => /^(text-|bg-|font-)/.test(c)).join(" ");
    const sig = `${el.tagName.toLowerCase()}|${cls}|${cs.fontSize}|${el.closest("[data-cal-event]") ? "in-event" : ""}|${el.closest("[data-year-day]") ? "year-day" : ""}`;
    const prev = seen.get(sig);
    if (!prev || ratio < prev.ratio)
      seen.set(sig, { sig, ratio, fg: fg.join(","), bg: bg.join(","), fontSize: cs.fontSize, weight: cs.fontWeight, text: t.textContent.trim().slice(0, 24), n: (prev?.n ?? 0) + 1 });
    else prev.n++;
  }
  return [...seen.values()].sort((a, b) => a.ratio - b.ratio);
};

const setTheme = (page, theme, dark) =>
  page.evaluate(
    ({ theme, dark }) => {
      const d = document.documentElement;
      if (theme && theme !== "coss") d.setAttribute("data-kloq-theme", theme);
      else d.removeAttribute("data-kloq-theme");
      d.classList.toggle("dark", dark);
    },
    { theme, dark },
  );

const vitalsInit = async (page) => {
  await page.addInitScript(() => {
    window.__v = { cls: 0, shifts: [], lcp: 0, lcpEl: null, fcp: 0 };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__v.cls += e.value;
        window.__v.shifts.push({
          t: Math.round(e.startTime),
          v: Math.round(e.value * 10000) / 10000,
          src: (e.sources || []).slice(0, 3).map((s) => (s.node?.nodeName || "?") + "." + (s.node?.className?.toString?.().slice(0, 50) || "") + ` ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)} h${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)}`),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__v.lcp = Math.round(e.startTime);
        window.__v.lcpEl = (e.element?.tagName || "?") + ":" + (e.element?.textContent || "").trim().slice(0, 30);
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__v.fcp = Math.round(e.startTime);
    }).observe({ type: "paint", buffered: true });
  });
};

// ───────────────────────────────────────────────────────────────── hydration (VIEW-37)
if (want("hydration")) {
  const R = (report.hydration = { cases: [], serverHtml: {} });
  const urls = [
    "/demo",
    "/docs/constraints",
    "/docs/playground",
    "/docs",
    "/docs/views",
    "/",
    "/docs/examples/multi-timezone",
    "/docs/examples/conference-agenda",
    "/docs/examples/linked-calendars",
    "/docs/examples/url-state",
  ];
  const day = 86400000;
  const cases = [
    // [label, context, +days, server-local hour]: the hour is picked so the browser's calendar day
    // differs from the server's (Tokyo / Kiritimati are already tomorrow at 22:00, Los Angeles still yesterday at 02:00)
    ["control", {}, 0, 10],
    ["plus9d", {}, 9, 10],
    ["plus40d", {}, 40, 10],
    ["tokyo", { timezoneId: "Asia/Tokyo" }, 0, 22],
    ["kiritimati", { timezoneId: "Pacific/Kiritimati" }, 0, 22],
    ["losangeles", { timezoneId: "America/Los_Angeles" }, 0, 2],
    ["fr-FR", { locale: "fr-FR", timezoneId: "Europe/Paris" }, 0, 10],
    ["ja-JP", { locale: "ja-JP", timezoneId: "Asia/Tokyo" }, 0, 22],
  ];
  const onlyUrl = process.env.URLS ? process.env.URLS.split(",") : null;
  const onlyCase = process.env.CASES ? process.env.CASES.split(",") : null;
  const repeat = Number(process.env.REPEAT ?? 1);

  // the server's own markup, no browser
  for (const url of urls) {
    const html = await (await fetch(`${BASE}${url}`)).text();
    const body = html.slice(html.indexOf("<body")).replace(/<script[\s\S]*?<\/script>/g, "");
    R.serverHtml[url] = {
      dayHeaders: (body.match(/data-cal-day-header/g) || []).length,
      events: (body.match(/data-cal-event=/g) || []).length,
      regionLabels: [...body.matchAll(/role="region"[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]),
      titles: [...body.matchAll(/aria-label="([^"]*) — jump to a month"/g)].map((m) => m[1]),
      suppress: /suppresshydrationwarning/i.test(body),
    };
  }
  save();

  for (const url of urls) {
    if (onlyUrl && !onlyUrl.includes(url)) continue;
    for (const [label, opts, plus, hour] of cases) {
      if (onlyCase && !onlyCase.includes(label)) continue;
      for (let i = 0; i < repeat; i++) {
        const { out, overlap } = await guarded(async () => {
          const at = new Date(Date.now() + plus * day);
          at.setHours(hour, 30, 0, 0);
          const s = await open({ url, ...opts, now: at, wait: false, reducedMotion: "no-preference" });
          await s.page.waitForSelector("[data-kloq-root] [role=region]", { timeout: 180_000 }).catch(() => {});
          await hydrated(s.page, "[data-kloq-root] [role=region]");
          await s.page.waitForTimeout(3500);
          await s.page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
          const st = await s.page.evaluate(calendarsState).catch((e) => ({ err: String(e) }));
          if (i === 0 && (url === "/demo" || url === "/docs/constraints" || url === "/docs/examples/conference-agenda")) {
            const name = `80-hydration-${url.replace(/^\//, "").replace(/\//g, "-") || "home"}-${label}`;
            if (url === "/demo") await s.shot(name, { clip: { x: 0, y: 0, width: 1440, height: 400 } });
            else {
              const reg = s.page.locator("[data-kloq-root]:not([data-kloq-portal]):has(> [role=region])").first();
              await reg.scrollIntoViewIfNeeded().catch(() => {});
              await reg.screenshot({ path: path.join(OUT, `verify-${name}--light-1440.png`) }).catch(() => {});
            }
          }
          const errs = s.errors.slice();
          await s.close();
          return { st, errs };
        });
        R.cases.push({
          url,
          case: label,
          run: i,
          overlap,
          hydrationErrors: out.errs.filter(isHydration).map((e) => e.slice(0, 500)),
          otherErrors: out.errs.filter((e) => !isHydration(e)).map((e) => e.slice(0, 200)).slice(0, 3),
          ...out.st,
        });
        save();
      }
    }
  }
}

// ───────────────────────────────────────────────────────────────── frame + phone (VIEW-37 trade, VIEW-38)
/** Geometry of every calendar on the page: enough to diff the neutral frame against what replaces it. */
const frameState = () => {
  const r = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
  };
  return [...document.querySelectorAll("[data-kloq-root]:not([data-kloq-portal])")]
    .filter((root) => root.querySelector(':scope > [role="region"]'))
    .map((root) => {
      const region = root.querySelector(':scope > [role="region"]');
      const bar = root.querySelector(":scope > header, :scope header");
      const scroll = region.querySelector("[data-cal-scroll]");
      const hidden = [...root.querySelectorAll("*")].filter((el) => {
        const cs = getComputedStyle(el);
        return cs.visibility === "hidden" && !el.closest("[aria-hidden='true']") && el.getBoundingClientRect().width > 40;
      }).length;
      return {
        root: r(root),
        bar: r(bar),
        barButtons: bar ? [...bar.querySelectorAll("button, a")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => `${(b.getAttribute("aria-label") || b.textContent || "").trim().slice(0, 28)}@${Math.round(b.getBoundingClientRect().left)},${Math.round(b.getBoundingClientRect().top)}w${Math.round(b.getBoundingClientRect().width)}`) : [],
        region: r(region),
        regionLabel: region.getAttribute("aria-label"),
        children: [...region.children].map((c) => `${c.tagName.toLowerCase()}${c.getAttribute("aria-hidden") ? "[hidden]" : ""}:${r(c)?.slice(1).join(",")}`),
        scroll: r(scroll),
        scrollTop: scroll ? Math.round(scroll.scrollTop) : null,
        scrollHeight: scroll ? scroll.scrollHeight : null,
        hourLabels: scroll ? scroll.innerText.replace(/\s+/g, " ").trim().slice(0, 40) : null,
        text: region.innerText.replace(/\s+/g, " ").trim().length,
        dayHeaders: region.querySelectorAll("[data-cal-day-header]").length,
        events: region.querySelectorAll("[data-cal-event]").length,
        hiddenBoxes: hidden,
      };
    });
};

/** Load with every script held, record the pre-hydration frame, release, record each painted frame, then the settled state. */
async function prePost({ url, width, height, scheme = "light", touch = false, name, target, reducedMotion = "no-preference", storage }) {
  const held = [];
  let release = false;
  const s = await open({
    url, width, height, scheme, touch, wait: false, fixTime: false, waitUntil: "commit", reducedMotion, storage,
    init: async (page) => {
      await vitalsInit(page);
      await page.route("**/*.js*", async (route) => {
        if (release) return route.continue();
        held.push(route);
      });
    },
  });
  const { page } = s;
  await page.waitForSelector("[data-kloq-root] [role=region]", { timeout: 120_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const scrollTo = async () => {
    if (!target) return;
    await page.evaluate((i) => {
      const roots = [...document.querySelectorAll("[data-kloq-root]:not([data-kloq-portal])")].filter((r) => r.querySelector(':scope > [role="region"]'));
      roots[i]?.scrollIntoView({ block: "center" });
    }, target.index ?? 0);
  };
  await scrollTo();
  await page.waitForTimeout(300);
  const pre = await page.evaluate(frameState).catch((e) => ({ err: String(e) }));
  const preCls = await page.evaluate(() => window.__v?.cls ?? null).catch(() => null);
  const preShot = await s.shot(`${name}-a-frame`, {});
  // record what is painted from here on
  const dir = path.join(FRAMES, `${name}--${scheme}-${width}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await s.ctx.newCDPSession(page);
  const frames = [];
  const t0 = Date.now();
  cdp.on("Page.screencastFrame", (f) => {
    if (frames.length < 60) {
      const file = path.join(dir, `${String(frames.length).padStart(2, "0")}-${Date.now() - t0}ms.jpg`);
      fs.writeFileSync(file, Buffer.from(f.data, "base64"));
      frames.push(path.basename(file));
    }
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, everyNthFrame: 1 });
  release = true;
  for (const r of held) await r.continue().catch(() => {});
  await hydrated(page, "[data-kloq-root] [role=region]");
  await page.waitForTimeout(4500);
  await cdp.send("Page.stopScreencast").catch(() => {});
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
  const post = await page.evaluate(frameState).catch((e) => ({ err: String(e) }));
  const v = await page.evaluate(() => window.__v).catch(() => null);
  const postShot = await s.shot(`${name}-b-hydrated`, {});
  const errs = s.errors.slice();
  await s.close();
  return {
    url, width, scheme, touch, heldScripts: held.length, pre, post, preCls,
    cls: v ? Math.round(v.cls * 10000) / 10000 : null,
    shifts: v?.shifts?.slice(0, 10), frames: frames.length, framesDir: path.relative(OUT, dir), preShot, postShot,
    hydrationErrors: errs.filter(isHydration).map((e) => e.slice(0, 300)),
  };
}

if (want("frame")) {
  const R = (report.frame = { nojs: [], prePost: [] });
  // JS disabled: what the visitor is left with
  for (const [width, height, touch] of [[390, 844, true], [1440, 900, false]]) {
    for (const scheme of ["light", "dark"]) {
      const s = await open({ scheme, width, height, touch, js: false, wait: false, waitUntil: "load" });
      await s.page.waitForTimeout(1500);
      const st = await s.page.evaluate(frameState).catch((e) => ({ err: String(e) }));
      const file = await s.shot("81-frame-nojs-demo", {});
      R.nojs.push({ width, scheme, file, st });
      await s.close();
      save();
    }
  }
  const plan = [
    { url: "/demo", width: 1440, name: "82-prepost-demo" },
    { url: "/demo", width: 390, height: 844, touch: true, name: "82-prepost-demo" },
    { url: "/demo", width: 320, height: 568, touch: true, name: "82-prepost-demo" },
    { url: "/docs/examples/linked-calendars", width: 1440, name: "82-prepost-linked-month-day", target: { index: 0 } },
    { url: "/docs/examples/conference-agenda", width: 1440, name: "82-prepost-conference-dated", target: { index: 0 } },
    { url: "/docs/examples/room-booking", width: 1440, name: "82-prepost-room-timeline", target: { index: 0 } },
    { url: "/docs/examples/multi-timezone", width: 1440, name: "82-prepost-multitz", target: { index: 0 } },
    { url: "/docs/examples/multi-timezone", width: 390, height: 844, touch: true, name: "82-prepost-multitz", target: { index: 0 } },
    { url: "/docs/views", width: 1440, name: "82-prepost-docs-views", target: { index: 0 } },
    { url: "/docs", width: 390, height: 844, touch: true, name: "82-prepost-docs-home", target: { index: 0 } },
    { url: "/", width: 1440, name: "82-prepost-landing", target: { index: 0 } },
    { url: "/", width: 390, height: 844, touch: true, name: "82-prepost-landing", target: { index: 0 } },
    // a returning demo visitor whose saved preferences differ from the server's defaults
    { url: "/demo", width: 1440, name: "82-prepost-demo-prefs-fr", storage: { "kloq-demo-preferences": JSON.stringify({ language: "fr-FR", showWeekends: false, weekStartsOn: 0 }) } },
  ];
  for (const p of plan) {
    const { out, overlap } = await guarded(() => prePost(p));
    R.prePost.push({ ...out, overlap });
    save();
  }
}

if (want("phone")) {
  const R = (report.phone = { vitals: [] });
  for (const [width, height] of [[390, 844], [320, 568], [1440, 900]]) {
    for (let i = 0; i < 3; i++) {
      const { out, overlap } = await guarded(async () => {
        const s = await open({
          scheme: "light", width, height, touch: width < 500, wait: false, fixTime: false, reducedMotion: "no-preference",
          init: vitalsInit,
        });
        await s.page.waitForSelector("[data-cal-canvas]", { timeout: 90_000 }).catch(() => {});
        await s.page.waitForSelector("[data-cal-event]", { timeout: 90_000 }).catch(() => {});
        await s.page.waitForTimeout(4000);
        const v = await s.page.evaluate(() => ({
          ...window.__v,
          cls: Math.round(window.__v.cls * 10000) / 10000,
          shifts: window.__v.shifts.slice(0, 8),
          view: document.querySelector('button[aria-label$="calendar view"]')?.textContent?.trim(),
          toolbarH: Math.round(document.querySelector("[data-kloq-root] header").getBoundingClientRect().height),
          columns: document.querySelectorAll("[data-cal-day-header]").length,
          hiddenRegion: getComputedStyle(document.querySelector("[role=region]")).visibility,
        }));
        const errs = s.errors.filter(isHydration);
        await s.close();
        return { width, run: i, ...v, hydrationErrors: errs.map((e) => e.slice(0, 200)) };
      });
      R.vitals.push({ ...out, overlap });
      save();
    }
  }
}

// ── GROUPS-END
save();
await browser.close();
