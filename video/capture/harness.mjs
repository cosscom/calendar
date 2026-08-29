// Deterministic frame capture of the real kloq demo.
// Fakes rAF/timers/performance via Playwright's clock, freezes the document
// timeline (CDP Animation.setPlaybackRate 0) and seeks every WAAPI animation
// by hand, so each screenshot is one exact frame regardless of wall time.
import { chromium } from "@playwright/test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

export const FPS = 30;
export const BASE = process.env.KLOQ_URL ?? "http://localhost:3000";
const OUT_ROOT = path.resolve("video/public/captures");
const MARKER_ROOT = path.resolve("video/src/markers");
export const MOD = process.platform === "darwin" ? "Meta" : "Control";

export async function openSession({
  name,
  url = "/demo",
  width = 1280,
  height = 720,
  theme,
  scheme = "dark",
  time = new Date("2026-08-26T09:30:00"),
  prefs,
  deviceScaleFactor = 2,
  onboarded = true,
  /** a view key to press before recording: "3" (3-day), "d", "w"… */
  view,
}) {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor,
    colorScheme: scheme,
    reducedMotion: "no-preference",
    locale: "en-US",
    timezoneId: "Europe/London",
  });
  const page = await ctx.newPage();
  await page.addInitScript(
    ({ theme, scheme, prefs, onboarded }) => {
      if (onboarded) localStorage.setItem("kloq-demo-onboarded", "1");
      localStorage.setItem("kloq-scheme", scheme);
      if (theme) localStorage.setItem("kloq-theme", theme);
      else localStorage.removeItem("kloq-theme");
      if (prefs) localStorage.setItem("kloq-demo-preferences", JSON.stringify(prefs));
    },
    { theme, scheme, prefs, onboarded },
  );
  await page.clock.install({ time });
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible" });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.clock.pauseAt(new Date(time.getTime() + 60_000));
  await page.clock.runFor(500);
  if (view) {
    await page.mouse.click(width - 40, height * 0.6);
    await page.clock.runFor(300);
    await page.keyboard.press(view);
    await page.clock.runFor(900);
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    await page.clock.runFor(300);
  }

  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
  await page.evaluate(() => {
    const seen = new WeakMap();
    window.__stepAnimations = (dt) => {
      for (const a of document.getAnimations()) {
        if (a.playState === "finished") continue;
        let t = seen.get(a) ?? 0;
        t += dt;
        seen.set(a, t);
        try {
          a.currentTime = t;
        } catch {}
      }
    };
  });

  const dir = path.join(OUT_ROOT, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let n = 0;
  let scale = 1;
  const markers = [];
  const pointer = []; // per recorded frame: [x, y, down] in CSS px
  let down = false;

  const step = async (dt) => {
    await page.evaluate((dt) => window.__stepAnimations(dt), dt);
    await page.clock.runFor(dt);
  };

  const api = {
    page,
    cdp,
    dir,
    get frame() {
      return n;
    },
    /** 1 = real time; 4 = 4x slow motion */
    slowmo(s) {
      scale = s;
    },
    /** let `ms` of app time pass without recording */
    async advance(ms) {
      for (let t = 0; t < ms; t += 16) await step(16);
    },
    async tick(count = 1) {
      for (let i = 0; i < count; i++) {
        const dt = 1000 / FPS / scale;
        await step(dt);
        await page.screenshot({
          path: path.join(dir, `${String(n).padStart(4, "0")}.png`),
          type: "png",
          animations: "allow",
          caret: "hide",
        });
        pointer.push([Math.round(api.mouse.x), Math.round(api.mouse.y), down ? 1 : 0]);
        n++;
      }
    },
    async hold(seconds) {
      await api.tick(Math.round(seconds * FPS));
    },
    mark(label, extra = {}) {
      markers.push({ frame: n, label, ...extra });
    },
    async glide(x0, y0, x1, y1, seconds, ease = smooth) {
      const frames = Math.max(1, Math.round(seconds * FPS));
      for (let i = 1; i <= frames; i++) {
        const t = ease(i / frames);
        await page.mouse.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
        await api.tick();
      }
    },
    /** glide from wherever the mouse is (tracked) */
    async glideTo(x1, y1, seconds, ease) {
      await api.glide(api.mouse.x, api.mouse.y, x1, y1, seconds, ease);
    },
    mouse: { x: 0, y: 0 },
    async moveTo(x, y) {
      await page.mouse.move(x, y);
    },
    async key(chord, label, extra = {}) {
      api.mark(label ?? chord, { keys: chord.split("+"), ...extra });
      await page.keyboard.press(chord);
      await api.tick(2);
    },
    async type(text, cps = 18) {
      for (const ch of text) {
        await page.keyboard.type(ch);
        await api.tick(Math.max(1, Math.round(FPS / cps)));
      }
    },
    /** week-grid geometry, viewport coords */
    async grid() {
      const canvas = page.locator('[data-craft="intent-threshold"]').first();
      const box = await canvas.boundingBox();
      const cols = await page.locator("[data-cal-day-header]").count();
      const colW = box.width / (cols || 7);
      const pxPerMin = box.height / (24 * 60);
      return {
        box,
        cols: cols || 7,
        colW,
        pxPerMin,
        hourH: pxPerMin * 60,
        at: (day, hour, fx = 0.5) => ({
          x: box.x + colW * (day + fx),
          y: box.y + hour * 60 * pxPerMin,
        }),
      };
    },
    async close() {
      await browser.close();
      writeFileSync(
        path.join(MARKER_ROOT, `${name}.json`),
        JSON.stringify({ frames: n, viewport: { width, height, dpr: deviceScaleFactor }, markers, pointer }),
      );
      encode(name, dir);
    },
  };
  // track the pointer so glideTo works and the cursor can be drawn in post
  const rawMove = page.mouse.move.bind(page.mouse);
  page.mouse.move = async (x, y, o) => {
    api.mouse.x = x;
    api.mouse.y = y;
    return rawMove(x, y, o);
  };
  const rawClick = page.mouse.click.bind(page.mouse);
  page.mouse.click = async (x, y, o) => {
    api.mouse.x = x;
    api.mouse.y = y;
    return rawClick(x, y, o);
  };
  const rawDown = page.mouse.down.bind(page.mouse);
  const rawUp = page.mouse.up.bind(page.mouse);
  page.mouse.down = async (o) => {
    down = true;
    return rawDown(o);
  };
  page.mouse.up = async (o) => {
    down = false;
    return rawUp(o);
  };
  return api;
}

export const smooth = (t) => t * t * (3 - 2 * t);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeIn = (t) => t * t * t;
export const linear = (t) => t;

export function encode(name, dir) {
  const out = path.join(OUT_ROOT, `${name}.mp4`);
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error",
    "-framerate", String(FPS),
    "-i", path.join(dir, "%04d.png"),
    "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-level", "5.1",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    out,
  ]);
  rmSync(dir, { recursive: true, force: true });
  console.log("wrote", out);
}

export async function center(locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error("no box for " + locator);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
}

/** a plain click on empty grid so the calendar owns the keyboard */
export async function focusGrid(s) {
  const g = await s.grid();
  const p = g.at(g.cols - 1, 11.5);
  await s.page.mouse.click(p.x, p.y);
  await s.advance(300);
}

export const ev = (s, id) => s.page.locator(`[data-cal-event="${id}"]`).first();
