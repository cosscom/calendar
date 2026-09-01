import { chromium } from "playwright";

const base = process.env.BASE ?? "http://localhost:3001";
const out = process.env.OUT ?? "/private/tmp/claude-501/-Users-sean-personal-chrono/0f89cabf-f8b3-45ef-b898-c58319e642f4/scratchpad";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (m) => { if (m.type() === "error") console.log("console.error:", m.text().slice(0, 300)); });
page.on("pageerror", (e) => console.log("pageerror:", String(e).slice(0, 300)));

await page.goto(`${base}/auth/login`, { waitUntil: "domcontentloaded", timeout: 240000 });
await page.fill('input[name="email"]', "pro@example.com");
await page.fill('input[name="password"]', "pro");
await page.click('button[type="submit"]');
await page.waitForURL((u) => !u.pathname.includes("/auth/login"), { timeout: 240000 });
console.log("logged in:", page.url());

await page.goto(`${base}/availability/troubleshoot?troubleshooterLayout=week_view`, { waitUntil: "domcontentloaded", timeout: 240000 });
await page.waitForFunction(
  () => document.querySelector('[data-testid="troubleshooter-week-view"] [data-cal-canvas]') && !document.querySelector('[data-testid="troubleshooter-main-loading"]'),
  null,
  { timeout: 240000, polling: 500 }
);
await page.waitForTimeout(4000);
console.log("skeleton:", await page.locator('[data-testid="troubleshooter-main-loading"]').count());
await page.screenshot({ path: `${out}/week.png` });
const counts = {
  blocks: await page.locator('[data-cal-canvas] [data-testid]').count(),
  chips: await page.locator('[data-cal-lane] [data-testid]').count(),
  hatch: await page.locator("[data-cal-blocked]").count(),
};
console.log("counts", JSON.stringify(counts));
const block = page.locator('[data-cal-event]').first();
if (await block.count()) {
  await block.click();
  await page.waitForTimeout(800);
  console.log("popover:", await page.locator('[data-testid="troubleshooter-busy-popover"]').count());
  await page.screenshot({ path: `${out}/popover.png` });
}
await page.emulateMedia({ colorScheme: "dark" });
await page.evaluate(() => document.documentElement.classList.add("dark"));
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/dark.png` });
await browser.close();
