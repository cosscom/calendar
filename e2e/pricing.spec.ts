import { expect, test } from "@playwright/test";
import { canOverrideFlags, setWaitlist } from "./flag-override";

test.describe("pricing page", () => {
  test.beforeEach(async ({ context, page, baseURL }) => {
    test.skip(!canOverrideFlags, "FLAGS_SECRET is not available, so the waitlist flag cannot be turned off");
    await setWaitlist(context, false, baseURL!);
    // nothing in this file may mint a Stripe session
    await page.route("**/api/checkout**", (route) => route.fulfill({ status: 204, body: "" }));
    await page.goto("/pricing");
    test.skip(new URL(page.url()).pathname !== "/pricing", "this server did not accept the flag override");
  });

  test("the invite is a real calendar event; the card's RSVP buys, defers, or declines", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/pricing");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("invite");
    await expect(page.locator("[data-kloq-root] [data-cal-event]").first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("You · pending")).toBeVisible();

    await page.getByRole("button", { name: /Maybe — try the demo/ }).click();
    await expect(page.getByText("Fair enough.")).toBeVisible();
    await page.getByRole("button", { name: "change answer" }).click();

    await page.getByRole("button", { name: /Yes — license the source/ }).click();
    await expect(page.getByText("You're in.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Continue to checkout" })).toBeVisible();
    await expect(page.getByText("You · accepted")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("deleting the invite from its panel does not strand the card", async ({ page }) => {
    const invite = page.locator("[data-kloq-root] [data-cal-event]").first();
    await invite.click();
    await page.getByRole("button", { name: "Delete event" }).click();
    await page.keyboard.press("Escape");
    await expect(invite).toBeVisible();

    await page.getByRole("button", { name: /Yes — license the source/ }).click();
    await expect(page.getByText("You're in.")).toBeVisible();
  });

  test("what lands is counted from the registry index", async ({ page, request }) => {
    const res = await request.get("/r/registry.json");
    const index = (await res.json()) as { items: { name: string; files: unknown[] }[] };
    const item = index.items.find((i) => i.name === "kloq")!;
    await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${item.files.length} files\\.`) })).toBeVisible();
  });

  test("every link resolves", async ({ page, request }) => {
    const hrefs = new Set(
      await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("#")[0])),
    );
    // following the checkout link would mint a Stripe session
    expect(hrefs.delete("/api/checkout")).toBe(true);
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
