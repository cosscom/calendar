import { expect, test } from "@playwright/test";

test.describe("pricing page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/pricing");
    test.skip(page.url().endsWith("/waitlist"), "waitlist flag is on: /pricing redirects");
  });

  test("the invite is a real calendar event; the card's RSVP buys, defers, or declines", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/pricing");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("invite");
    await expect(page.locator("[data-kloq-root] [data-cal-event]").first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("You · pending")).toBeVisible();

    await page.getByRole("button", { name: /Maybe — try the demo first/ }).click();
    await expect(page.getByText("Fair enough.")).toBeVisible();
    await page.getByRole("button", { name: "change answer" }).click();

    await page.getByRole("button", { name: /Yes — license the source/ }).click();
    await expect(page.getByText("You're in.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Continue to checkout" })).toBeVisible();
    await expect(page.getByText("You · accepted")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("what lands is counted from the registry index", async ({ page, request }) => {
    await page.goto("/pricing");
    const res = await request.get("/r/registry.json");
    const index = (await res.json()) as { items: { name: string; files: unknown[] }[] };
    const item = index.items.find((i) => i.name === "kloq")!;
    await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${item.files.length} files\\.`) })).toBeVisible();
  });

  test("every link resolves", async ({ page, request }) => {
    await page.goto("/pricing");
    const hrefs = new Set(
      await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("#")[0])),
    );
    for (const href of hrefs) {
      const res = await request.get(href);
      expect(res.status(), href).toBeLessThan(400);
    }
  });
});

test("the source payload is token-gated", async ({ request }) => {
  const res = await request.get("/r/kloq.json");
  expect(res.ok()).toBe(false);
  const body = (await res.json()) as { message: string };
  expect(body.message).toBeTruthy();
});
