import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The calendar in a right-to-left page, on the demo in the translations docs. The week runs from
 * the right, so every gesture here moves towards the left to reach a later day.
 */

test.use({ viewport: { width: 1400, height: 1100 } });

const MOD = process.platform === "darwin" ? "Meta" : "Control";

async function open(page: Page) {
  await page.goto("/docs/translations");
  const frame = page.locator("[data-rtl-demo]");
  await frame.locator("[data-kloq-live-page] [data-cal-event]").first().waitFor({ state: "visible" });
  await frame.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(300);
  return frame;
}

/** The day-of-month of each header, from the inline start, with its box. */
const headers = (frame: Locator) =>
  frame.locator("[data-kloq-live-page] [data-cal-day-header]").evaluateAll((els) =>
    els.map((h) => {
      const b = h.getBoundingClientRect();
      return { x: b.x, width: b.width, day: Number(h.textContent?.match(/\d+/)?.[0]) };
    }),
  );

/** The day-of-month of the column under client `x`. */
async function dayAt(frame: Locator, x: number) {
  return (await headers(frame)).find((h) => x >= h.x && x < h.x + h.width)?.day;
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

test.describe("right to left", () => {
  test("the week starts on the right, with the gutter beside it", async ({ page }) => {
    const frame = await open(page);
    const days = await headers(frame);
    expect(days[0].x).toBeGreaterThan(days[6].x);
    const canvas = (await frame.locator("[data-kloq-live-page] [data-cal-canvas]").boundingBox())!;
    const lane = (await frame.locator("[data-kloq-live-page] [data-pager-gutter]").last().boundingBox())!;
    expect(lane.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
  });

  test("a swipe towards the left pages to the next week, and the row comes to rest on it", async ({ page }) => {
    const frame = await open(page);
    const before = (await headers(frame))[0].day;
    await frame.locator("[data-pager-root] .group\\/pager").evaluate((row) => {
      const width = row.querySelector("[data-pager-snap]")!.getBoundingClientRect().width;
      row.dispatchEvent(new WheelEvent("wheel", { deltaX: -7, bubbles: true }));
      row.scrollBy({ left: -7 * width, behavior: "smooth" });
    });
    await expect.poll(async () => (await headers(frame))[0].day).not.toBe(before);
    await expect
      .poll(() =>
        frame.locator("[data-pager-root] .group\\/pager").evaluate((row) => {
          const live = row.querySelector("[data-kloq-live-page]")!.getBoundingClientRect();
          return Math.round(live.right - row.getBoundingClientRect().right);
        }),
      )
      .toBe(0);
  });

  test("the previous chevron points right and the next one left", async ({ page }) => {
    const frame = await open(page);
    const previous = frame.getByRole("button", { name: /^Previous week/ });
    const next = frame.getByRole("button", { name: /^Next week/ });
    expect((await previous.boundingBox())!.x).toBeGreaterThan((await next.boundingBox())!.x);
    // left and right chevrons, turned around by CSS
    await expect(previous.locator("svg")).toHaveClass(/chevron-left/);
    await expect(previous.locator("svg")).toHaveCSS("rotate", "180deg");
    await expect(next.locator("svg")).toHaveClass(/chevron-right/);
    await expect(next.locator("svg")).toHaveCSS("rotate", "180deg");
  });

  test("a live switch of direction turns the week and the chevrons around", async ({ page }) => {
    const frame = await open(page);
    const row = frame.locator("[data-pager-row]");
    const live = frame.locator("[data-kloq-live-page]");
    const previous = frame.getByRole("button", { name: /^Previous week/ }).locator("svg");
    await frame.getByText("Left to right", { exact: true }).click();
    await expect.poll(async () => (await headers(frame))[0].x < (await headers(frame))[6].x).toBe(true);
    await expect(previous).toHaveCSS("rotate", "none");
    await frame.getByText("Right to left", { exact: true }).click();
    await expect.poll(async () => (await headers(frame))[0].x > (await headers(frame))[6].x).toBe(true);
    await expect(previous).toHaveCSS("rotate", "180deg");
    // the live page still fills the row
    await expect.poll(async () => Math.round((await live.boundingBox())!.x - (await row.boundingBox())!.x)).toBe(0);
  });

  test("a dragged event lands on the day under the pointer", async ({ page }) => {
    const frame = await open(page);
    const block = frame.locator('[data-kloq-live-page] [data-cal-canvas] [data-cal-event^="seed-deep"]');
    const box = (await block.boundingBox())!;
    const from = await dayAt(frame, box.x + box.width / 2);
    const column = (await headers(frame))[0].width;
    await drag(page, { x: box.x + box.width / 2, y: box.y + 10 }, { x: box.x + box.width / 2 - column, y: box.y + 10 });
    await expect.poll(async () => {
      const b = (await block.boundingBox())!;
      return dayAt(frame, b.x + b.width / 2);
    }).toBe(from! + 1);
  });

  test("an all-day drag spans the days under the pointer, and a chip's left handle is its end", async ({ page }) => {
    const frame = await open(page);
    const lane = (await frame.locator("[data-kloq-live-page] [data-cal-lane]").boundingBox())!;
    const days = await headers(frame);
    const y = lane.y + lane.height - 6;
    const chips = frame.locator("[data-kloq-live-page] [data-cal-lane] [data-cal-event]");
    const existing = await chips.evaluateAll((els) => els.map((el) => el.getAttribute("data-cal-event")));
    await drag(page, { x: days[0].x + days[0].width / 2, y }, { x: days[1].x + days[1].width / 2, y });
    await page.getByRole("button", { name: /^(Create event|Done)/ }).first().click();

    const id = (await chips.evaluateAll((els) => els.map((el) => el.getAttribute("data-cal-event")))).find(
      (chip) => !existing.includes(chip),
    )!;
    const chip = frame.locator(`[data-kloq-live-page] [data-cal-lane] [data-cal-event="${id}"]`);
    const box = (await chip.boundingBox())!;
    // Monday and Tuesday: the two rightmost columns
    expect(Math.round(box.x + box.width)).toBeGreaterThan(Math.round(days[0].x + days[0].width) - 6);
    expect(box.x).toBeLessThan(days[1].x + 6);

    await drag(page, { x: box.x + 1, y: box.y + box.height / 2 }, { x: box.x + 1 - days[0].width, y: box.y + box.height / 2 });
    // it grew to the left, onto Wednesday, and its start stayed on Monday
    await expect.poll(async () => (await chip.boundingBox())!.x).toBeLessThan(days[2].x + 6);
    expect(Math.round((await chip.boundingBox())!.x + (await chip.boundingBox())!.width)).toBe(Math.round(box.x + box.width));
  });

  test("a marquee selects the events in the mirrored columns", async ({ page }) => {
    const frame = await open(page);
    const standups = frame.locator('[data-kloq-live-page] [data-cal-canvas] [data-cal-event^="seed-standup"]');
    await standups.first().evaluate((el) => el.scrollIntoView({ block: "center" }));
    const first = (await standups.nth(0).boundingBox())!;
    const second = (await standups.nth(1).boundingBox())!;
    await page.keyboard.down(MOD);
    await drag(page, { x: first.x + first.width - 4, y: first.y - 6 }, { x: second.x + 20, y: second.y + second.height + 6 });
    await page.keyboard.up(MOD);
    await expect(frame.locator("[data-kloq-live-page] [data-cal-event][aria-pressed=true]")).toHaveCount(2);
  });

  test("← steps a day on and → a day back", async ({ page }) => {
    const frame = await open(page);
    const block = frame.locator('[data-kloq-live-page] [data-cal-canvas] [data-cal-event^="seed-deep"]');
    const day = async () => {
      const b = (await block.boundingBox())!;
      return dayAt(frame, b.x + b.width / 2);
    };
    const from = await day();
    await block.click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Alt+ArrowLeft");
    await expect.poll(day).toBe(from! + 1);
    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(day).toBe(from);
  });

  test("month chips sit under their own day", async ({ page }) => {
    const frame = await open(page);
    await frame.getByRole("button", { name: "Calendar view" }).click();
    await page.getByRole("menuitemradio", { name: /^Month/ }).click();
    const chip = frame.locator('button[data-cal-event^="seed-standup#"]').first();
    await chip.waitFor({ state: "visible" });
    const date = Number((await chip.getAttribute("data-cal-event"))!.match(/-(\d\d)T/)![1]);
    const box = (await chip.boundingBox())!;
    const cellDate = await frame.locator("[data-month-day]").evaluateAll(
      (cells, { x, y }) => {
        const cell = cells.find((c) => {
          const b = c.getBoundingClientRect();
          return x >= b.left && x < b.right && y >= b.top && y < b.bottom;
        });
        return Number(cell?.querySelector("[data-month-open]")?.textContent);
      },
      { x: box.x + box.width / 2, y: box.y + 2 },
    );
    expect(cellDate).toBe(date);
  });
});
