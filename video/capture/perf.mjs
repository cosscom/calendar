// Real-clock measurement: frame intervals while scrolling and switching views
// with 10k events. No screenshots, no fake timers — numbers only.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
const BASE = process.env.KLOQ_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => localStorage.setItem("kloq-demo-onboarded", "1"));
const count = Number(process.argv[2] ?? 10000);
await page.goto(`${BASE}/demo?events=${count}`, { waitUntil: "networkidle" });
await page.locator("[data-cal-event]").first().waitFor();
await page.waitForTimeout(1500);
await page.evaluate(() => {
  window.__frames = [];
  let last = performance.now();
  const loop = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
await page.mouse.click(1100, 650);
await page.mouse.move(640, 400);
for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, 20); await page.waitForTimeout(16); }
for (const k of ["m", "a", "y", "w"]) { await page.keyboard.press(k); await page.waitForTimeout(700); }
const frames = await page.evaluate(() => window.__frames.slice(1));
const sorted = [...frames].sort((a, b) => a - b);
const p = (q) => sorted[Math.floor(sorted.length * q)];
const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
const out = { count, frames: frames.length, avgMs: +avg.toFixed(2), p50Ms: +p(0.5).toFixed(2), p95Ms: +p(0.95).toFixed(2), maxMs: +Math.max(...frames).toFixed(1), fps: +(1000 / avg).toFixed(1) };
console.log(out);
writeFileSync("video/src/markers/perf.json", JSON.stringify(out, null, 1));
await browser.close();
