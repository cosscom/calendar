import { expect, test, type Page } from "@playwright/test";

const MOD = process.platform === "darwin" ? "Meta" : "Control";

// Headless pointer gestures (dblclick-create) occasionally miss under load;
// the retry covers the gesture, not the undo/persistence logic under test.
test.describe.configure({ retries: 2 });

/**
 * The authed app on server persistence: create → undo → redo → reload.
 * Undo/redo here is HOST-side history (controlled mode), so this covers the
 * inverse-change stack and its server round-trip, not the component's
 * built-in history.
 */

async function freshCalendar(page: Page) {
  await page.goto("/sign-up");
  await page.getByLabel(/name/i).fill("Probe");
  await page.getByLabel(/email/i).fill(`probe+${Date.now()}@kloq.test`);
  await page.getByLabel(/password/i).first().fill("probe-password-1");
  await page.getByRole("button", { name: /sign up|create/i }).click();
  await page.waitForURL(/\/welcome/);
  await page.getByRole("button", { name: /skip for now|get started/i }).click();
  // The set-up screen (if present) completes via "Open my calendar".
  const open = page.getByRole("button", { name: "Open my calendar" });
  if (await open.count()) await open.click();
  await page.waitForURL(/\/calendar/);
  await page.locator('[data-craft="intent-threshold"]').first().waitFor();
}

/** A canvas point that is actually on screen (the 24h canvas overflows). */
async function visiblePoint(page: Page) {
  const canvas = page.locator('[data-craft="intent-threshold"]').first();
  const box = (await canvas.boundingBox())!;
  const viewport = page.viewportSize()!;
  const x = Math.min(box.x + box.width * 0.55, viewport.width - 10);
  const top = Math.max(box.y, 0);
  const bottom = Math.min(box.y + box.height, viewport.height);
  return { x, y: top + (bottom - top) * 0.5 };
}

test("create, undo removes it on the server, redo restores it", async ({
  page,
}) => {
  await freshCalendar(page);
  const blocks = page.locator("[data-cal-event]");
  // Onboarding seeds a starter event that can land a beat after first paint —
  // let the store settle before taking the baseline.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  const before = await blocks.count();

  // quick-create: double-click an empty slot
  const point = await visiblePoint(page);
  await page.mouse.dblclick(point.x, point.y);
  await expect(blocks).toHaveCount(before + 1);
  // Quick-created events are PROVISIONAL (Escape would discard); confirm.
  await page.keyboard.press("Meta+Enter");
  await expect(blocks).toHaveCount(before + 1);

  // undo → gone, redo → back (history is session-local, so no reloads yet)
  await page.keyboard.press(`${MOD}+z`);
  await expect(blocks).toHaveCount(before);
  await page.keyboard.press(`${MOD}+Shift+z`);
  await expect(blocks).toHaveCount(before + 1);

  // the redone create must have landed server-side
  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.locator('[data-craft="intent-threshold"]').first().waitFor();
  await expect(page.locator("[data-cal-event]")).toHaveCount(before + 1);

  // and a fresh undo of nothing (stacks died with the reload) is a no-op
  await page.keyboard.press(`${MOD}+z`);
  await expect(page.locator("[data-cal-event]")).toHaveCount(before + 1);
});

test("the panel survives the create landing and the title commit sticks", async ({
  page,
}) => {
  await freshCalendar(page);
  await page.waitForLoadState("networkidle");

  const point = await visiblePoint(page);
  await page.mouse.dblclick(point.x, point.y);

  /* The create action resolves server-side while the panel is open. It used
     to rewrite the temp id to the server id, which unmounted the panel under
     the user's cursor — so wait out the round-trip, then assert the panel is
     still there and typing still works. */
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  const panel = page.getByRole("dialog", { name: /event details/i });
  await expect(panel).toBeVisible();

  const title = panel.getByLabel("Event title");
  await title.fill("Standup");
  await page.keyboard.press("Meta+Enter");

  await page.reload();
  await page.locator('[data-craft="intent-threshold"]').first().waitFor();
  await expect(
    page.locator("[data-cal-event]", { hasText: "Standup" }),
  ).toBeVisible();
});
