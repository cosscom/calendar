// Round-4 fixer probe (COM-45): the server-painted invite frame against the live calendar that replaces it.
//   WIDTHS=320,375,768,1024,1440 SCHEMES=light node screenshots/audit/_scripts/verify4-commerce-frame.mjs
// GET /pricing only; /api/checkout is intercepted.

import { chromium } from "@playwright/test";
import { encryptOverrides } from "flags";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-4/commerce");
const WIDTHS = (process.env.WIDTHS ?? "320,375,768,1024,1440").split(",").map(Number);
const SCHEMES = (process.env.SCHEMES ?? "light").split(",");
fs.mkdirSync(OUT, { recursive: true });

const secret = /^FLAGS_SECRET=(.*)$/m.exec(fs.readFileSync(path.join(ROOT, ".env.local"), "utf8"))[1].trim().replace(/^["']|["']$/g, "");
const off = await encryptOverrides({ waitlist: false }, secret);
const browser = await chromium.launch();

const collect = () => {
  const box = document.querySelector("[data-slot=invite-calendar]");
  const b = box.getBoundingClientRect();
  const rel = (r) => ({ x: +(r.left - b.left).toFixed(1), y: +(r.top - b.top).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) });
  const texts = [];
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim();
    if (!t) continue;
    const el = n.parentElement;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none") continue;
    if (el.closest(".sr-only, [aria-live]")) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    texts.push({ t: t.slice(0, 40), ...rel(r), fs: s.fontSize, fw: s.fontWeight, ff: s.fontFamily.split(",")[0].slice(0, 16), color: s.color });
  }
  const rules = [];
  for (const el of box.querySelectorAll("*")) {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || s.visibility === "hidden") continue;
    for (const side of ["Top", "Bottom", "Left", "Right"]) {
      if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none" && !/rgba\(0, 0, 0, 0\)|transparent/.test(s[`border${side}Color`])) {
        const q = rel(r);
        rules.push(side === "Top" ? { o: "h", at: q.y, from: q.x, to: +(q.x + q.w).toFixed(1) } : side === "Bottom" ? { o: "h", at: +(q.y + q.h - 1).toFixed(1), from: q.x, to: +(q.x + q.w).toFixed(1) } : side === "Left" ? { o: "v", at: q.x, from: q.y, to: +(q.y + q.h).toFixed(1) } : { o: "v", at: +(q.x + q.w - 1).toFixed(1), from: q.y, to: +(q.y + q.h).toFixed(1) });
      }
    }
  }
  const icons = [...box.querySelectorAll("svg")].filter((v) => v.getBoundingClientRect().width).map((v) => rel(v.getBoundingClientRect()));
  const ev = box.querySelector("[data-cal-event], [class*=emerald]");
  return { box: { w: +b.width.toFixed(1), h: +b.height.toFixed(1) }, texts, rules, icons, event: ev ? rel(ev.getBoundingClientRect()) : null };
};

async function ctxFor(w, scheme, js) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme, javaScriptEnabled: js, reducedMotion: "reduce" });
  await ctx.addCookies([{ name: "vercel-flag-overrides", value: off, domain: "localhost", path: "/" }]);
  await ctx.route("**/api/checkout**", (r) => r.fulfill({ status: 204, body: "" }));
  if (js) {
    await ctx.clock.setFixedTime(new Date(2026, 9, 14, 15, 20, 0));
    await ctx.addInitScript((s) => { try { localStorage.setItem("kloq-scheme", s); } catch {} }, scheme);
  }
  return ctx;
}

const out = {};
for (const scheme of SCHEMES) {
  for (const w of WIDTHS) {
    const key = `${scheme}-${w}`;
    const a = await ctxFor(w, scheme, false);
    const fp = await a.newPage();
    await fp.goto(`${BASE}/pricing`, { waitUntil: "load", timeout: 120000 });
    await fp.waitForTimeout(600);
    const frame = await fp.evaluate(collect);
    await fp.locator("[data-slot=invite-calendar]").screenshot({ path: path.join(OUT, `frame-nojs--${key}.png`) });
    await a.close();

    const l = await ctxFor(w, scheme, true);
    const lp = await l.newPage();
    await lp.goto(`${BASE}/pricing`, { waitUntil: "load", timeout: 120000 });
    await lp.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
    await lp.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
    await lp.waitForTimeout(1500);
    const live = await lp.evaluate(collect);
    await lp.locator("[data-slot=invite-calendar]").screenshot({ path: path.join(OUT, `frame-live--${key}.png`) });
    await l.close();
    out[key] = { frame, live };
    fs.writeFileSync(path.join(OUT, "frame-vs-live.json"), JSON.stringify(out, null, 1));
    console.log(key, "frame", frame.box, "live", live.box);
  }
}
await browser.close();
