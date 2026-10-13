import { chromium } from "@playwright/test";
import { encryptOverrides } from "flags";
import fs from "node:fs";
const secret = /^FLAGS_SECRET=(.*)$/m.exec(fs.readFileSync("/Users/sean/personal/chrono/.env.local", "utf8"))[1].trim().replace(/^["']|["']$/g, "");
const off = await encryptOverrides({ waitlist: false }, secret);
const browser = await chromium.launch();
for (const w of (process.env.WIDTHS ?? "375,1440").split(",").map(Number)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: "reduce" });
  await ctx.addCookies([{ name: "vercel-flag-overrides", value: off, domain: "localhost", path: "/" }]);
  await ctx.route("**/api/checkout**", (r) => r.fulfill({ status: 204, body: "" }));
  await ctx.clock.setFixedTime(new Date(2026, 9, 14, 15, 20, 0));
  const page = await ctx.newPage();
  await page.goto("http://localhost:3217/pricing", { waitUntil: "load", timeout: 120000 });
  await page.locator("[data-slot=invite-calendar] [data-cal-event]").first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1000);
  const html = await page.evaluate(() => {
    const box = document.querySelector("[data-slot=invite-calendar]");
    const b = box.getBoundingClientRect();
    const lines = [];
    const walk = (el, depth) => {
      if (depth > 14) return;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      if (r.top - b.top > 125 && !el.closest("[data-cal-event]") && depth > 6) return;
      const s = getComputedStyle(el);
      const attrs = [...el.attributes].filter((a) => /^(data-|role|aria-label)/.test(a.name)).map((a) => `${a.name}=${a.value.slice(0, 24)}`).join(" ");
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join("").slice(0, 30);
      lines.push(`${" ".repeat(depth)}<${el.tagName.toLowerCase()} ${attrs}> [${Math.round(r.left - b.left)},${Math.round(r.top - b.top)} ${Math.round(r.width * 10) / 10}x${Math.round(r.height * 10) / 10}] ${own ? `"${own}" ` : ""}cls="${(el.getAttribute("class") ?? "").slice(0, 200)}" br=${s.borderRadius} bw=${s.borderWidth} bg=${s.backgroundColor.slice(0, 40)} pad=${s.padding}`);
      for (const c of el.children) walk(c, depth + 1);
    };
    walk(box, 0);
    return lines.join("\n");
  });
  fs.writeFileSync(`/private/tmp/claude-501/-Users-sean-personal-chrono/df51ec57-e25d-4917-b4fa-ddddcb5ba4d2/scratchpad/live-dom-${w}.txt`, html);
  await ctx.close();
}
await browser.close();
