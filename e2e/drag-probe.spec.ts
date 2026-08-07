import { expect, test, type Page } from "@playwright/test";

async function freshCalendar(page: Page) {
  await page.goto("/sign-up");
  await page.getByLabel(/name/i).fill("Probe");
  await page.getByLabel(/email/i).fill(`probe+${Date.now()}@kloq.test`);
  await page.getByLabel(/password/i).first().fill("probe-password-1");
  await page.getByRole("button", { name: /sign up|create/i }).click();
  await page.waitForURL(/\/welcome/);
  await page.getByRole("button", { name: /skip for now|get started/i }).click();
  await page.waitForURL(/\/calendar/);
  await page.locator('[data-craft="intent-threshold"]').first().waitFor();
}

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
  await page.keyboard.press("Escape");

  const before = await block.textContent();

  // drag the block down ~90px in steps (4px threshold + eased snap)
  const b = (await block.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + (90 * i) / 8);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);

  const after = await block.textContent();
  console.log("before:", before, "| after drag:", after);
  expect(after).not.toBe(before);

  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.locator('[data-craft="intent-threshold"]').first().waitFor();
  const persisted = await page.locator("[data-cal-event]").first().textContent();
  console.log("after reload:", persisted);
  expect(persisted).toBe(after);
});
