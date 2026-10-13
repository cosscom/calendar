import { expect, test } from "@playwright/test";
import { canOverrideFlags, setWaitlist } from "./flag-override";

test.describe("waitlist", () => {
  test.beforeEach(async ({ context, page, baseURL }) => {
    if (canOverrideFlags) await setWaitlist(context, true, baseURL!);
    await page.goto("/waitlist");
    test.skip(new URL(page.url()).pathname !== "/waitlist", "the waitlist flag is off on this server and cannot be overridden");
  });

  test("the page renders the form and every link resolves", async ({ page, request }) => {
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

  test("the form validates inline, ties a rejected address to its field, and moves focus to the result", async ({ page }) => {
    let reply: { status: number; body: object } = { status: 400, body: { error: "That email doesn't look right." } };
    let calls = 0;
    await page.route("**/api/waitlist", (route) => {
      calls++;
      return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
    });
    await page.goto("/waitlist");
    const submit = page.getByRole("button", { name: "Join waitlist" });
    const email = page.getByLabel("Work email");

    await submit.click();
    await expect(page.getByText("Tell us what to call you.")).toBeVisible();
    await expect(page.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
    expect(calls).toBe(0);

    await page.getByLabel("Name").fill("Ada");
    await email.fill("ada@example.invalid");
    await submit.click();
    await expect(page.getByText("That email doesn't look right.")).toBeVisible();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toBeFocused();

    reply = { status: 202, body: { ok: true } };
    await email.fill("ada@example.com");
    await submit.click();
    const done = page.getByRole("status").filter({ hasText: "You’re on the list." });
    await expect(done).toBeFocused();
    await expect(done).toBeInViewport({ ratio: 1 });
    expect(calls).toBe(2);
  });

  test("while the waitlist is open the compare pages name no price and send their CTA to the waitlist", async ({ page }) => {
    for (const path of ["/compare", "/compare/fullcalendar", "/compare/react-big-calendar", "/compare/schedule-x"]) {
      await page.goto(path);
      const main = page.getByRole("main");
      await expect(main.getByRole("link", { name: "Join waitlist" }).first()).toHaveAttribute("href", "/waitlist");
      await expect(main).not.toContainText("$299");
      await expect(main).not.toContainText(/free on npm/i);
    }
  });
});

test.describe("selling", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    test.skip(!canOverrideFlags, "FLAGS_SECRET is not available, so the waitlist flag cannot be turned off");
    await setWaitlist(context, false, baseURL!);
  });

  test("/waitlist steps aside for /pricing", async ({ page }) => {
    await page.route("**/api/checkout**", (route) => route.fulfill({ status: 204, body: "" }));
    await page.goto("/waitlist");
    test.skip(new URL(page.url()).pathname === "/waitlist", "this server did not accept the flag override");
    await expect(page).toHaveURL(/\/pricing$/);
  });

  test("the compare pages name the price and send their CTA to the install docs", async ({ page }) => {
    await page.goto("/compare/fullcalendar");
    const main = page.getByRole("main");
    test.skip((await main.getByRole("link", { name: "Join waitlist" }).count()) > 0, "this server did not accept the flag override");
    await expect(main.getByRole("link", { name: "Install free from npm" }).first()).toHaveAttribute("href", "/docs/installation");
    await expect(main).toContainText("$299 once, per team");
  });
});

/*
 * Every request here is answered before the route reaches its rate limiter or Cal.com, whatever
 * keys the server holds. The limiter has no test at this level: a request that gets as far as
 * the limiter is also forwarded to Cal.com wherever CAL_API_KEY is set.
 */
test("the proxy turns away bad input and bots before anything upstream", async ({ request }) => {
  const post = (data: unknown) => request.post("/api/waitlist", { data });

  const malformed = await request.post("/api/waitlist", { data: "{not json", headers: { "content-type": "text/plain" } });
  expect(malformed.status()).toBe(400);

  const invalid = await post({ email: "nope", name: "Ada" });
  expect(invalid.status()).toBe(400);
  expect(((await invalid.json()) as { error: string }).error).toBeTruthy();
  expect((await post({ name: "No address" })).status()).toBe(400);

  const trapped = await post({ email: "bot@example.com", website: "http://spam" });
  expect(trapped.status()).toBe(202);
  expect(await trapped.json()).toEqual({ ok: true });
});
