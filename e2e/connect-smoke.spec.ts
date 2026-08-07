import { expect, test, type Page } from "@playwright/test";

/**
 * As far as a machine can drive onboarding + the Google connect flow without
 * a Google login. Google-dependent assertions skip themselves when the server
 * has no client configured (the buttons don't render then).
 */

async function signUp(page: Page) {
  await page.goto("/sign-up");
  await page.getByLabel(/name/i).fill("Probe");
  await page.getByLabel(/email/i).fill(`probe+${Date.now()}@kloq.test`);
  await page.getByLabel(/password/i).first().fill("probe-password-1");
  await page.getByRole("button", { name: /sign up|create/i }).click();
  await page.waitForURL(/\/welcome/);
}

test("signup lands on onboarding; skipping completes it durably", async ({
  page,
}) => {
  await signUp(page);
  await expect(page.getByRole("heading", { name: /welcome/i })).toBeVisible();

  // Skip lands on the set-up screen; "Open my calendar" is what completes.
  await page
    .getByRole("button", { name: /skip for now|get started/i })
    .click();
  await expect(page.getByRole("heading", { name: /you're set/i })).toBeVisible();
  await page.getByRole("button", { name: "Open my calendar" }).click();
  await page.waitForURL(/\/calendar/);

  // Completion is server-side: revisiting /welcome bounces straight back.
  await page.goto("/welcome");
  await page.waitForURL(/\/calendar/);
});

test("onboarding connect redirects to Google consent with calendar scopes", async ({
  page,
}) => {
  await signUp(page);

  const connect = page.getByRole("button", { name: "Connect Google Calendar" });
  test.skip(
    (await connect.count()) === 0,
    "Google client not configured on this machine",
  );
  await connect.click();

  await page.waitForURL(/accounts\.google\.com/, { timeout: 15_000 });
  const url = new URL(page.url());
  const scope = url.searchParams.get("scope") ?? "";
  expect(scope).toContain("calendar.readonly");
  expect(scope).toContain("calendar.events");
  expect(url.searchParams.get("access_type")).toBe("offline");
  expect(url.searchParams.get("prompt")).toContain("consent");
});

test("settings is reachable from the calendar and manages connections", async ({
  page,
}) => {
  await signUp(page);
  await page.getByRole("button", { name: /skip for now|get started/i }).click();
  // The set-up screen (if present) completes via "Open my calendar".
  const open = page.getByRole("button", { name: "Open my calendar" });
  if (await open.count()) await open.click();
  await page.waitForURL(/\/calendar/);

  await page.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL(/\/settings/);

  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByText(/@kloq\.test/)).toBeVisible();
  // the provisioned calendar is listed and is the default
  await expect(page.getByText("Default", { exact: true })).toBeVisible();

  const connect = page.getByRole("button", { name: "Connect Google Calendar" });
  test.skip(
    (await connect.count()) === 0,
    "Google client not configured on this machine",
  );
  await expect(connect).toBeVisible();
});
