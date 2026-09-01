import { expect, test } from "@playwright/test";

test.describe("waitlist", () => {
  test("the page renders the form and every link resolves", async ({ page, request }) => {
    await page.goto("/waitlist");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("calendar");
    await expect(page.getByRole("button", { name: "Join waitlist" })).toBeVisible();
    const hrefs = new Set(
      await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("#")[0])),
    );
    for (const href of hrefs) {
      const res = await request.get(href);
      expect(res.status(), href).toBeLessThan(400);
    }
  });

  test("the proxy validates, honeypots, and rate-limits before it ever calls Cal.com", async ({ request }) => {
    const post = (data: unknown) => request.post("/api/waitlist", { data, headers: { "x-real-ip": "203.0.113.7" } });

    expect((await post({ email: "nope" })).status()).toBe(400);
    expect((await post({ email: "bot@example.com", website: "http://spam" })).status()).toBe(202);

    const seen: number[] = [];
    for (let i = 0; i < 6; i++) seen.push((await post({ email: `p${i}@example.com`, name: "P" })).status());
    // five attempts per IP per window; the sixth is refused. Each earlier one is
    // 503 (no Cal.com key locally) or 202 (key present) — never a crash.
    expect(seen.slice(0, 5).every((s) => s === 503 || s === 202)).toBe(true);
    expect(seen[5]).toBe(429);
  });
});
