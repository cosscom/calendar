import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The appointment book block, on its docs page (the sample business is a salon). The sample day is written around the current time,
 * so nothing here asserts a clock time: only who is where, and what the chart says back.
 */

test.use({ viewport: { width: 1400, height: 1000 } });

const SLUG = "appointment-book";

async function open(page: Page) {
  await page.goto(`/docs/examples/${SLUG}`);
  const frame = page.locator(`[data-example="${SLUG}"]`);
  await frame.locator("[data-cal-event]").first().waitFor({ state: "visible" });
  // center it, and let the scroll settle, so mouse coordinates land on-screen
  await frame.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(100);
  return frame;
}

const bar = (frame: Locator, client: string) => frame.locator(`[data-cal-event][aria-label^="${client},"]`);
const notice = (frame: Locator) => frame.locator('[data-slot="book-notice"]');

/** Drag a client's bar straight down or up onto another chair's row. */
async function moveToChair(page: Page, frame: Locator, client: string, chair: number) {
  const from = (await bar(frame, client).boundingBox())!;
  const row = (await frame.locator(`[data-lane="chair-${chair}"]`).boundingBox())!;
  const x = from.x + 8;
  const y = from.y + from.height / 2;
  const to = row.y + row.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x, y + ((to - y) * i) / steps);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

test("appointment book: the finder lays openings into the rows, and taking one books it", async ({ page }) => {
  const frame = await open(page);
  const before = await frame.locator("[data-cal-event]").count();
  await expect(frame.locator("[data-opening]")).toHaveCount(0);

  await frame.getByRole("button", { name: "Find a slot" }).click();
  // the keyboard lands on the service, which opens on a wash and blow-dry
  await expect(frame.getByRole("button", { name: "Next service" })).toBeFocused();
  await expect(frame.getByRole("group", { name: "Service" })).toContainText("Wash and blow-dry");

  // two styling chairs are free for it, and the one that leaves the smaller gap is marked
  const openings = frame.locator("[data-opening]");
  await expect(openings).toHaveCount(2);
  await expect(frame.locator('[data-opening="chair-6"]')).toHaveAccessibleName(
    /^Best fit\. Book Wash and blow-dry at Chair 6 with Chloé/,
  );
  // a chair that does not do the service steps back
  await expect(bar(frame, "Okafor")).toHaveCSS("opacity", "0.4");

  await frame.locator('[data-opening="chair-6"]').click();
  // answered: the finder closes, the walk-in is on the sheet and holds the focus
  await expect(frame.getByRole("group", { name: "Find a slot" })).toHaveCount(0);
  await expect(frame.locator("[data-cal-event]")).toHaveCount(before + 1);
  await expect(
    frame.locator('[data-cal-event][aria-label^="Walk-in, Wash and blow-dry, Chair 6 with Chloé"]'),
  ).toBeFocused();
  await expect(notice(frame)).toContainText("Booked a wash and blow-dry at chair 6 with Chloé");
  await expect(bar(frame, "Okafor")).toHaveCSS("opacity", "1");
});

test("appointment book: with nothing free the finder offers the next opening", async ({ page }) => {
  const frame = await open(page);
  await frame.getByRole("button", { name: "Find a slot" }).click();
  // back to the first service: every barber is busy right now
  for (let i = 0; i < 4; i++) await frame.getByRole("button", { name: "Previous service" }).click();
  await expect(frame.getByRole("group", { name: "Service" })).toContainText("Beard trim");
  await expect(frame.locator("[data-opening]")).toHaveCount(0);
  await expect(frame.getByText("No chair for a beard trim right now.")).toBeVisible();

  await frame.getByRole("button", { name: /^Show .*chair 2$/ }).click();
  // the button that was pressed is gone with the old time: the opening it asked for takes the focus
  await expect(frame.locator('[data-opening="chair-2"]')).toBeFocused();
  // Escape leaves the finder and hands focus back to the button that opened it
  await page.keyboard.press("Escape");
  await expect(frame.getByRole("button", { name: "Find a slot" })).toBeFocused();
});

test("appointment book: a drop that breaks a rule springs back and says why", async ({ page }) => {
  const frame = await open(page);
  const haddad = bar(frame, "Haddad");
  await expect(haddad).toHaveAccessibleName(/Chair 1 with Ade/);

  // nobody works chair 4 today
  await moveToChair(page, frame, "Haddad", 4);
  await expect(notice(frame)).toHaveText("Nobody is on chair 4 today.");
  await expect(haddad).toHaveAccessibleName(/Chair 1 with Ade/);

  // a skin fade is not done at a colour station
  await page.waitForTimeout(500);
  await moveToChair(page, frame, "Haddad", 12);
  await expect(notice(frame)).toHaveText("Chair 12 is a colour station. Skin fade needs a barber chair.");
  await expect(haddad).toHaveAccessibleName(/Chair 1 with Ade/);

  // a move that breaks nothing lands, and the refusal is gone
  await page.waitForTimeout(500);
  await moveToChair(page, frame, "Sørensen", 2);
  await expect(bar(frame, "Sørensen")).toHaveAccessibleName(/Chair 2 with Marcus/);
  await expect(notice(frame)).toHaveText("");
});

test("appointment book: a late client is checked in from the bar under the chart", async ({ page }) => {
  const frame = await open(page);
  const petrov = bar(frame, "Petrov");
  await expect(petrov).toHaveAttribute("data-status", "late");

  await petrov.focus();
  await page.keyboard.press("Enter");
  await frame.getByRole("button", { name: "Check in" }).click();
  await expect(petrov).toHaveAttribute("data-status", "in-chair");
  // the one action follows the status
  await expect(frame.getByRole("button", { name: "Finish", exact: true })).toBeVisible();
});

test("appointment book: the registry serves the block as source, with imports pointed at the copied pieces", async ({
  request,
}) => {
  const res = await request.get(`/r/${SLUG}.json`);
  expect(res.ok()).toBe(true);
  const item = await res.json();
  expect(item.type).toBe("registry:block");
  expect(item.files.map((f: { target: string }) => f.target)).toEqual([
    "components/kloq-blocks/appointment-book/appointment-book.tsx",
    "components/kloq-blocks/appointment-book/chart.tsx",
    "components/kloq-blocks/appointment-book/use-book.tsx",
    "components/kloq-blocks/appointment-book/salon.ts",
  ]);
  // three pieces of kloq and the app's own button: not the whole calendar
  expect(item.registryDependencies.map((d: string) => d.split("/").pop())).toEqual([
    "core.json",
    "parts.json",
    "timeline-view.json",
    "button",
  ]);
  const source = item.files.map((f: { content: string }) => f.content).join("\n");
  expect(source).toContain('from "@/components/kloq/core"');
  expect(source).toContain('from "@/components/kloq/timeline"');
  expect(source).not.toContain("@kloq/kloq");
});
