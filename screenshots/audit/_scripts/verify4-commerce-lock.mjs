// Round-4 fixer probe: routes to the pricing invite the auditor's script does not drive.
//   PART=views,touch,create,copy,undo,palette,welcome node screenshots/audit/_scripts/verify4-commerce-lock.mjs
// Never reaches Stripe, Cal.com or email: /api/checkout, /api/waitlist and non-GET /registry/* are intercepted.

import { chromium } from "@playwright/test";
import { encryptOverrides } from "flags";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.env.KLOQ_URL ?? "http://localhost:3217";
const OUT = path.join(ROOT, "screenshots/audit/round-4/commerce");
const PARTS = (process.env.PART ?? "views,touch,create,copy,undo,palette").split(",");
const MOD = process.platform === "darwin" ? "Meta" : "Control";
fs.mkdirSync(OUT, { recursive: true });

const secret = /^FLAGS_SECRET=(.*)$/m.exec(fs.readFileSync(path.join(ROOT, ".env.local"), "utf8"))[1].trim().replace(/^["']|["']$/g, "");
const off = await encryptOverrides({ waitlist: false }, secret);
const browser = await chromium.launch();
const out = {};
const blocked = [];

async function open({ w = 1440, h = 900, touch = false, clock = new Date(2026, 9, 14, 15, 20, 0), motion = "no-preference" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, reducedMotion: motion });
  await ctx.addCookies([{ name: "vercel-flag-overrides", value: off, domain: "localhost", path: "/" }]);
  await ctx.route("**/api/checkout**", (r) => { blocked.push(r.request().url()); return r.fulfill({ status: 204, body: "" }); });
  await ctx.route("**/api/waitlist**", (r) => r.fulfill({ status: 599, body: "{}" }));
  await ctx.route("**/registry/**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  await ctx.clock.setFixedTime(clock);
  const page = await ctx.newPage();
  for (let i = 0; ; i++) {
    try { await page.goto(`${BASE}/pricing`, { waitUntil: "load", timeout: 120000 }); break; } catch (e) { if (i === 2) throw e; await page.waitForTimeout(3000); }
  }
  if (new URL(page.url()).pathname !== "/pricing") throw new Error("flag override failed");
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
  await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
  await page.evaluate(() => document.querySelector("[data-slot=invite]").scrollIntoView({ block: "center" }));
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    window.__said = [];
    const seen = new WeakMap();
    const scan = () => { for (const n of document.querySelectorAll("[aria-live], [role=status], [role=alert]")) { if (n.closest("[data-slot=invite] > div:last-child")) continue; const t = n.textContent.trim(); if (t && seen.get(n) !== t) { seen.set(n, t); window.__said.push(t.slice(0, 140)); } else if (!t) seen.delete(n); } };
    new MutationObserver(scan).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  return { ctx, page };
}

const state = (page) => page.evaluate(() => {
  const box = document.querySelector("[data-slot=invite-calendar]");
  const b = box.getBoundingClientRect();
  return {
    events: [...box.querySelectorAll("[data-cal-event]")].map((e) => { const r = e.getBoundingClientRect(); return { id: e.getAttribute("data-cal-event").slice(0, 14), l: Math.round(r.left - b.left), t: Math.round(r.top - b.top), w: Math.round(r.width), h: Math.round(r.height), text: e.innerText.replace(/\s+/g, " ").slice(0, 80) }; }),
    said: window.__said.splice(0),
    card: document.querySelector("[data-slot=invite] dl")?.innerText.replace(/\s+/g, " ").match(/You · \w+/)?.[0],
    dialog: document.querySelector("[role=dialog]")?.innerText.replace(/\s+/g, " ").slice(0, 160) ?? null,
    menu: (() => { const m = document.querySelector("[role=menu]"); return m ? [...m.querySelectorAll("[role^=menuitem]")].map((i) => `${i.innerText.replace(/\s+/g, " ").trim()}${i.getAttribute("aria-disabled") === "true" || i.hasAttribute("data-disabled") ? " (disabled)" : ""}`) : null; })(),
  };
});
const invite = (page) => page.locator("[data-slot=invite-calendar] [data-cal-event^='kloq-source']").first();
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `lock-${name}.png`) });
const select = async (page, loc) => {
  await loc.click({ position: { x: 6, y: 4 } });
  await page.waitForTimeout(500);
  if (await page.locator("[role=dialog]").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
  await loc.focus();
};
const part = async (name, fn) => {
  if (!PARTS.includes(name)) return;
  try { await fn(); } catch (e) { out[`${name}-error`] = String(e).slice(0, 300); }
  fs.writeFileSync(path.join(OUT, "lock-probe.json"), JSON.stringify(out, null, 1));
};
const esc = async (page) => { for (let i = 0; i < 2; i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(200); } };
const drag = async (page, box, dx, dy) => {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(box.x + box.width / 2 + (dx * i) / 12, box.y + box.height / 2 + (dy * i) / 12); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(1200);
};

await part("views", async () => {
  const { ctx, page } = await open();
  const o = (out.views = {});
  for (const [key, name] of [["m", "month"], ["w", "week"], ["a", "agenda"], ["y", "year"], ["d", "day"]]) {
    await esc(page);
    await page.locator("[data-slot=invite-calendar]").click({ position: { x: 40, y: 200 } });
    await esc(page);
    await page.keyboard.press(key);
    await page.waitForTimeout(1200);
    const v = (o[name] = { initial: await state(page) });
    if (!(await invite(page).count())) { v.note = "invite not rendered as an event node in this view"; await shot(page, `view-${name}`); continue; }
    const box = await invite(page).boundingBox();
    await drag(page, box, name === "month" ? 200 : 60, name === "month" ? 60 : 90);
    v.afterDrag = await state(page);
    await esc(page);
    await invite(page).focus().catch(() => {});
    for (const k of ["Delete", "Backspace", "Alt+ArrowDown", "Alt+ArrowRight", "Alt+Shift+ArrowDown", `${MOD}+x`, "1", "2"]) { await page.keyboard.press(k); await page.waitForTimeout(250); }
    await page.waitForTimeout(500);
    v.afterKeys = await state(page);
    await esc(page);
    await invite(page).click({ button: "right", force: true }).catch(() => {});
    await page.waitForTimeout(500);
    v.menu = (await state(page)).menu;
    await shot(page, `view-${name}`);
    await esc(page);
  }
  await ctx.close();
});

await part("touch", async () => {
  const { ctx, page } = await open({ w: 375, h: 812, touch: true });
  const o = (out.touch = { initial: await state(page) });
  const box = await invite(page).boundingBox();
  const cdp = await ctx.newCDPSession(page);
  const pt = (x, y) => [{ x, y, id: 1 }];
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(x, y) });
  await page.waitForTimeout(800);
  for (let i = 1; i <= 10; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(x, y + i * 8) }); await page.waitForTimeout(30); }
  o.midLongPressDrag = await state(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(1200);
  o.afterLongPressDrag = await state(page);
  await shot(page, "touch-after-long-press-drag");
  await ctx.close();
});

await part("create", async () => {
  for (const [label, clock] of [["1520", new Date(2026, 9, 14, 15, 20, 0)], ["1000", new Date(2026, 9, 14, 10, 0, 0)], ["2230", new Date(2026, 9, 14, 22, 30, 0)]]) {
    const { ctx, page } = await open({ clock });
    const o = (out[`create-${label}`] = {});
    await page.locator("[data-slot=invite-calendar]").click({ position: { x: 40, y: 200 } });
    await esc(page);
    await page.keyboard.press("c");
    await page.waitForTimeout(1200);
    o.afterC = await state(page);
    await shot(page, `create-${label}`);
    await esc(page);
    await ctx.close();
  }
});

await part("copy", async () => {
  const { ctx, page } = await open();
  const o = (out.copy = {});
  await select(page, invite(page));
  await page.keyboard.press(`${MOD}+d`);
  await page.waitForTimeout(900);
  o.afterDuplicate = await state(page);
  const copy = page.locator("[data-slot=invite-calendar] [data-cal-event]:not([data-cal-event^='kloq-source'])").first();
  await esc(page);
  await copy.click({ position: { x: 6, y: 4 } });
  await page.waitForTimeout(900);
  o.copyPanel = await page.evaluate(() => { const d = document.querySelector("[role=dialog]"); return d ? [...d.querySelectorAll("button, input, textarea, [role=radio]")].map((b) => (b.getAttribute("aria-label") || b.innerText || b.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 30)) : null; });
  await shot(page, "copy-panel");
  const yes = page.locator("[role=dialog] [role=radio]", { hasText: /^Yes$/ }).first();
  if (await yes.count()) { await yes.click(); await page.waitForTimeout(500); o.afterCopyRsvpYes = await state(page); }
  await esc(page);
  const cb = await copy.boundingBox();
  await drag(page, cb, 0, 60);
  o.afterCopyDrag = await state(page);
  await esc(page);
  await select(page, copy);
  await page.keyboard.press("Delete");
  await page.waitForTimeout(900);
  o.afterCopyDelete = await state(page);
  await page.keyboard.press(`${MOD}+z`);
  await page.waitForTimeout(700);
  o.afterUndo = await state(page);
  await ctx.close();
});

await part("undo", async () => {
  const { ctx, page } = await open();
  const o = (out.undo = {});
  await select(page, invite(page));
  await page.keyboard.press(`${MOD}+z`);
  await page.waitForTimeout(500);
  await page.keyboard.press(`${MOD}+Shift+z`);
  await page.waitForTimeout(500);
  o.pristine = await state(page);
  await ctx.close();
});

await part("palette", async () => {
  const { ctx, page } = await open();
  const o = (out.palette = {});
  await select(page, invite(page));
  await page.keyboard.press(`${MOD}+k`);
  await page.waitForTimeout(800);
  o.options = await page.locator("[role=option]").evaluateAll((os) => os.map((x) => x.innerText.replace(/\s+/g, " ").trim().slice(0, 50)));
  await shot(page, "palette");
  for (const q of ["move", "delete", "reset", "lunch tomorrow 9am", "kloq"]) {
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.type(q);
    await page.waitForTimeout(500);
    o[`query ${q}`] = await page.locator("[role=option]").evaluateAll((os) => os.map((x) => x.innerText.replace(/\s+/g, " ").trim().slice(0, 60)));
  }
  await esc(page);
  o.after = await state(page);
  await ctx.close();
});

out.blocked = blocked;
fs.writeFileSync(path.join(OUT, "lock-probe.json"), JSON.stringify(out, null, 1));
await browser.close();
console.log("done", Object.keys(out).join(","));
