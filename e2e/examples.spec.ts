import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The customization examples that change how the calendar looks or what it is made of. Each one
 * swaps something under a running calendar, so the checks are that the swap lands and that the
 * engine still works afterwards.
 */

test.use({ viewport: { width: 1400, height: 1000 } });

async function open(page: Page, slug: string) {
  await page.goto(`/docs/examples/${slug}`);
  const frame = page.locator(`[data-example="${slug}"]`);
  await frame.locator("[data-cal-event]").first().waitFor({ state: "visible" });
  // center it, and let the scroll settle, so mouse coordinates land on-screen
  await frame.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(100);
  return frame;
}

const root = (frame: Locator) => frame.locator("[data-kloq-root]").first();

test("theme gallery: every theme is scoped to its own calendar, and they share their events", async ({ page }) => {
  const frame = await open(page, "theme-gallery");
  const roots = frame.locator("[data-kloq-root]");

  // the coss family: seven calendars, each stamped with its own theme, none of it on the page
  await expect(roots).toHaveCount(7);
  await expect(roots.nth(1)).toHaveAttribute("data-kloq-theme", "midnight");
  await expect(roots.nth(2)).toHaveAttribute("data-kloq-theme", "paper");
  await expect(page.locator("html")).not.toHaveAttribute("data-kloq-theme", /.+/);

  await frame.getByText("Dark", { exact: true }).click();
  for (const root of await roots.all()) await expect(root).toHaveClass(/\bdark\b/);
  // "Auto" hands the scheme back: the prop goes, and so does the pinned class
  await frame.getByText("Auto", { exact: true }).click();
  await expect(roots.first()).not.toHaveClass(/\b(dark|light)\b/);
  await page.waitForTimeout(500);

  // an hour down in one theme is an hour down in the next
  const block = roots.nth(0).locator('[data-cal-event="theme-2"]');
  const twin = roots.nth(1).locator('[data-cal-event="theme-2"]');
  await expect(twin).toHaveAttribute("aria-label", /12 PM/);
  const box = (await block.boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 20, { steps: 4 });
  await page.mouse.move(x, box.y + 10 + box.height, { steps: 12 });
  await page.mouse.up();
  await expect(twin).toHaveAttribute("aria-label", /1 PM/);
});

const SKINS = [
  { label: "Poster", id: "poster" },
  { label: "Almanac", id: "almanac" },
  { label: "Transit", id: "transit" },
];

test("swap components: the frame opens on a skin, not on the stock look", async ({ page }) => {
  const frame = await open(page, "swap-components");
  await expect(root(frame)).toHaveAttribute("data-kloq-theme", "poster");
});

for (const skin of SKINS) {
  test(`swap components: ${skin.label} takes its own tokens and still drags`, async ({ page }) => {
    const frame = await open(page, "swap-components");
    await frame.getByText(skin.label, { exact: true }).click();

    await expect(root(frame)).toHaveAttribute("data-kloq-theme", skin.id);
    // the skin's own theme block applied: `--skin-accent` is defined nowhere else
    await expect
      .poll(() => root(frame).evaluate((el) => getComputedStyle(el).getPropertyValue("--skin-accent").trim()))
      .not.toBe("");
    // a theme change lands through a crossfade, and the page takes no input until it ends
    await page.waitForTimeout(500);

    const block = frame.locator('[data-cal-event="skin-1"]');
    // a skin's block answers the pointer before it is pressed
    const resting = await block.evaluate((el) => getComputedStyle(el).backgroundColor);
    await block.hover();
    await expect.poll(() => block.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(resting);

    // one hour down, held by the block's own node: the engine found it through the skin's markup
    const before = await block.getAttribute("aria-label");
    const box = (await block.boundingBox())!;
    const perMinute = box.height / 150; // "Deep work" is two and a half hours
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(x, box.y + 50, { steps: 4 });
    await page.mouse.move(x, box.y + 30 + 60 * perMinute, { steps: 12 });
    // mid-drag the engine rewrites the time the skin rendered
    await expect(block.locator('[data-slot="event-time"]')).toContainText("11");
    await page.mouse.up();

    await expect(block).not.toHaveAttribute("aria-label", before!);
    await expect(block).toHaveAttribute("aria-label", /Deep work, \w+, 11/);
  });
}

test("compose pieces: a piece mounts when it is ticked", async ({ page }) => {
  const frame = await open(page, "compose-pieces");
  const readout = frame.locator("[data-readout]");
  await expect(readout).toHaveText("plugins = [cossParts]");

  // the core alone selects an event and opens no editor
  const panel = page.getByRole("dialog", { name: /event details/i });
  await frame.locator("[data-cal-event]").first().click();
  await expect(frame.locator('[data-cal-event][aria-pressed="true"]')).toHaveCount(1);
  await expect(panel).toHaveCount(0);

  await frame.getByRole("checkbox", { name: "event-panel", exact: true }).click();
  await expect(readout).toHaveText("plugins = [cossParts, eventPanel]");
  await expect(frame.locator("[data-hint]")).toHaveText("event-panel: click an event to edit it");
  await frame.locator("[data-cal-event]").nth(1).click();
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  await frame.getByRole("checkbox", { name: "status-bar", exact: true }).click();
  await expect(frame.getByText(/\d+ events · \d+ days? on screen/)).toBeVisible();
});
