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

  test("the try-list and every section heading are present, in order", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("list", { name: "Things to try" }).getByRole("listitem")).toHaveCount(4);
    const h2s = await page.locator("h2").allTextContents();
    // section 06 reads differently while the waitlist flag is on
    const install = /^(Free on npm\. License the source\.|Two ways in\. Both on the way\.)$/;
    expect(h2s.map((t) => t.trim()).map((t) => (install.test(t) ? "install" : t))).toEqual([
      "Every drag has a spring.",
      "Write it in English.",
      "Everything has a key.",
      "Ten thousand events. Nine milliseconds a frame.",
      "Six views. Nineteen themes. One component.",
      "install",
      "Put it on your calendar.",
    ]);
  });

  test("the spring lab draws the engine's curves", async ({ page }) => {
    await page.goto("/");
    // the card's own text is its accessible name — the verb is an sr-only prefix
    const cards = page.getByRole("button", { name: /^Play the / });
    await expect(cards).toHaveCount(3);
    await expect(cards.first().locator("svg path")).toHaveAttribute("d", /^M.*L/);
  });

  test("quick add: the real ⌘K field parses what you type", async ({ page }) => {
    await page.goto("/");
    const section = page.locator("main > section").nth(2);
    const field = section.getByLabel("Quick add an event");
    await field.fill("lunch with sam tomorrow 1pm at Padella");
    // the package's own preview line: title stripped of every consumed phrase, then the when
    await expect(section.locator("span", { hasText: /^lunch with sam$/ })).toBeVisible();
    await expect(section.getByText("Padella", { exact: true })).toBeVisible();
    await field.press("Enter");
    await expect(section.getByText(/created — lunch with sam/)).toBeVisible();
  });

  test("keyboard: clicking a modifier switches the layer", async ({ page }) => {
    await page.goto("/");
    const bindings = page.getByRole("list", { name: "Bindings" });
    await expect(bindings).toContainText("Back to today");
    await page.getByRole("button", { name: "⌘ layer" }).first().click();
    await expect(bindings).toContainText("Command menu");
    await page.getByRole("tab", { name: "⌥⇧⌘" }).click();
    await expect(bindings).toContainText("Grow / shrink from the start");
  });

  test("the specimen switches views, and themes only itself through the theme prop", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Month" }).click();
    await expect(page.getByRole("tab", { name: "Month" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Dracula" }).click();
    await expect(page.getByRole("button", { name: "Dracula" })).toHaveAttribute("aria-pressed", "true");
    // scoped: the calendar root AND its body-level portal container carry the theme…
    const themed = page.locator('[data-kloq-root][data-kloq-theme="dracula"]');
    await expect(themed).toHaveCount(2);
    // …pinned to the theme's own dark origin, while the page keeps its own look
    await expect(themed.first()).toHaveClass(/dark/);
    expect(await page.locator("html").getAttribute("data-kloq-theme")).toBeNull();
    await page.reload();
    // nothing persisted: a demo choice is not a site setting
    expect(await page.locator("html").getAttribute("data-kloq-theme")).toBeNull();
    await expect(page.locator("[data-kloq-theme]")).toHaveCount(0);
  });

  test("hero: the design-mode button opens the real inspector", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-kloq-root] [data-cal-event]").first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /design mode/ }).first().click();
    await expect(page.locator("[data-design-overlay]")).toBeVisible();
  });

  test("install: npm by default, the registry a tab away, both copyable, a live calendar", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/#install");
    const section = page.locator("#install");
    await expect(section.locator("[data-install-command]")).toHaveText(/npm install kloq$/);
    await expect(section.locator("[data-install-step]")).toHaveCount(3);
    await section.getByRole("button", { name: "Copy install command" }).click();
    await expect(section.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("npm install kloq");
    await section.getByRole("tab", { name: /^Source/ }).click();
    await expect(section.locator("[data-install-command]")).toHaveText(/npx shadcn@latest add @kloq\/kloq$/);
    await expect(section.locator("[data-install-step]")).toHaveCount(4);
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
    expect(height).toBeLessThan(13_000);
    await ctx.close();
  });
});
