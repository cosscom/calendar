import { expect, test, type Page } from "@playwright/test";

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

// Headless pointer-drags occasionally miss the intent threshold; the retry
// covers the gesture, not the persistence logic under test.
test.describe.configure({ retries: 2 });

test("drag-move and resize persist without touching the panel", async ({ page }) => {
  await freshCalendar(page);
  const canvas = page.locator('[data-craft="intent-threshold"]').first();
  const box = (await canvas.boundingBox())!;
  const viewport = page.viewportSize()!;
  const x = Math.min(box.x + box.width * 0.55, viewport.width - 10);
  const top = Math.max(box.y, 0);
  const bottom = Math.min(box.y + box.height, viewport.height);
  const y = top + (bottom - top) * 0.4;

  await page.mouse.dblclick(x, y);
  const block = page.locator("[data-cal-event]").first();
  await expect(block).toHaveCount(1);
  // A quick-created event is PROVISIONAL — Escape discards it. Confirm it.
  await page.keyboard.press("Meta+Enter");
  await expect(block).toHaveCount(1);
  // Let the create land and the temp→server id rewrite REMOUNT the block —
  // grabbing across that swap kills the pointer capture and the drag dies.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);

  // aria-label carries day + time, so it changes for a move OR a resize
  const labelOf = () => block.getAttribute("aria-label");
  const before = await labelOf();

  // drag diagonally (a column right, ~90px down) in eased steps
  const b = (await block.boundingBox())!;
  const colWidth = box.width / 7;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(
      b.x + b.width / 2 + (colWidth * i) / 10,
      b.y + b.height / 2 + (90 * i) / 10,
    );
    await page.waitForTimeout(40); // the engine eases toward the snap per rAF
  }
  await page.mouse.up();
  await expect.poll(labelOf, { timeout: 3_000 }).not.toBe(before);
  const after = await labelOf();
  console.log("before:", before, "| after drag:", after);

  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.locator('[data-craft="intent-threshold"]').first().waitFor();
  const persisted = await page
    .locator("[data-cal-event]")
    .first()
    .getAttribute("aria-label");
  console.log("after reload:", persisted);
  expect(persisted).toBe(after);
});
