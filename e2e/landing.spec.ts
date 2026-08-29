import { expect, test } from "@playwright/test";

test.describe("landing page", () => {
  test("hero: headline, both CTAs, and the live calendar replaces its frame", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("micro-perfection");
    await expect(page.getByRole("link", { name: "Install it" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Try the live demo" }).first()).toBeVisible();
    // the lazy calendar arrives and is interactive (the toolbar's Today button is the tell)
    await expect(page.locator("[data-kloq-root] [data-cal-event]").first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: "Today" }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the facts strip and every section heading are present, in order", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("list", { name: "What's in the box" }).getByRole("listitem")).toHaveCount(9);
    const h2s = await page.locator("h2").allTextContents();
    expect(h2s.map((t) => t.trim())).toEqual([
      "Serious about the little things.",
      "The same calendar, in your product.",
      "Your day, to the minute.",
      "Put it on your calendar.",
    ]);
  });

  test("feature cards are visible once scrolled to (no reveal trap)", async ({ page }) => {
    await page.goto("/");
    const card = page.locator("main section").nth(1).getByRole("listitem").first();
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeVisible();
    await expect.poll(async () => Number(await card.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.9);
  });

  test("install section: copyable command, three steps, a live calendar", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/#install");
    const section = page.locator("#install");
    await expect(section.locator("[data-install-command]")).toHaveText("npx shadcn@latest add @kloq/kloq");
    await section.getByRole("button", { name: "Copy install command" }).click();
    await expect(section.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("npx shadcn@latest add @kloq/kloq");
    await expect(section.getByRole("list").first().getByRole("listitem")).toHaveCount(3);
    await expect(section.locator("[data-kloq-root] [data-cal-event]").first()).toBeVisible({ timeout: 10_000 });
  });

  test("every link on the page resolves", async ({ page, request }) => {
    await page.goto("/");
    const hrefs = new Set(
      await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("#")[0])),
    );
    for (const href of hrefs) {
      const res = await request.get(href);
      expect(res.status(), href).toBeLessThan(400);
    }
  });

  test("scheme toggle flips dark mode and persists across reload", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    const wasDark = await html.evaluate((el) => el.classList.contains("dark"));
    await page.getByRole("button", { name: wasDark ? "Switch to light" : "Switch to dark" }).click();
    await expect(html).toHaveClass(wasDark ? /^(?!.*\bdark\b)/ : /\bdark\b/);
    await page.reload();
    expect(await html.evaluate((el) => el.classList.contains("dark"))).toBe(!wasDark);
  });

  test("phone: the hero is a day view with events on it", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.locator("[data-kloq-root] [data-cal-event]").first()).toBeVisible({ timeout: 10_000 });
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(height).toBeLessThan(9000);
    await ctx.close();
  });
});
