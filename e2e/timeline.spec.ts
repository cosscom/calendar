import { expect, test, type Page } from "@playwright/test";

/**
 * The resource timeline against the room-booking docs example — the gestures
 * that only ever broke in a real browser, not in jsdom. Mouse coordinates go
 * stale if anything scrolls: `ready` centers the timeline once, and ruler
 * reads happen after the last auto-scrolling locator action.
 */

test.use({ viewport: { width: 1600, height: 1000 } });

async function ready(page: Page) {
  await page.goto("/docs/examples/room-booking");
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible" });
  // the example lazy-loads below the fold; center it so mouse coordinates land on-screen
  await page
    .locator('[data-slot="timeline"]')
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(100);
  // The example centers its current time on mount. Begin gesture tests at the
  // left edge so 9 AM is not covered by the sticky resource gutter.
  await page.locator('[data-slot="timeline-scroll"]').evaluate((el) => (el.scrollLeft = 0));
}

/** x for a wall-clock minute-of-day, measured off the 9:00–11:00 Budget review bar. */
async function ruler(page: Page) {
  const box = (await page.locator('[data-cal-event="rb-budget"]').boundingBox())!;
  const pxPerMin = box.width / 120;
  return (min: number) => box.x + (min - 9 * 60) * pxPerMin;
}

function row(page: Page, lane: string) {
  return page.locator(`[data-slot="timeline-row"][data-lane="${lane}"]`);
}

/** y inside a lane's row, as a fraction of its height (0 top … 1 bottom). */
async function rowY(page: Page, lane: string, fraction: number) {
  const box = (await row(page, lane).boundingBox())!;
  return box.y + box.height * fraction;
}

/** A real gesture: several intermediate moves — a single jump never exercises the rAF loop. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      from.x + ((to.x - from.x) * i) / steps,
      from.y + ((to.y - from.y) * i) / steps,
    );
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

/** Close the quick-create panel with a gutter click — Escape would DISCARD the new booking
 * ("Escape abandons; a drag-created event is discarded rather than left untitled", use-panel-keys.ts). */
async function settle(page: Page) {
  await page.locator('[data-slot="resource-gutter"]').last().click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

const timeOf = (lane: ReturnType<typeof row>, filter: RegExp) =>
  lane.locator("[data-cal-event]").filter({ hasText: filter }).locator('[data-slot="event-time"]');

test.describe("rendering", () => {
  test("four rooms, each booking a bar on its room's row", async ({ page }) => {
    await ready(page);
    await expect(page.locator('[data-slot="timeline-row"]')).toHaveCount(4);
    await expect(page.locator("[data-cal-event]")).toHaveCount(7);
    // the gutter label, not the surrounding docs prose
    const surface = page.locator('[data-slot="timeline"]');
    await expect(surface.getByText("Boardroom", { exact: true })).toBeVisible();
    await expect(row(page, "boardroom").getByText("Budget review")).toBeVisible();
  });
});

test.describe("drag gestures", () => {
  test("drag on empty canvas creates a booking snapped to the 30-minute step", async ({ page }) => {
    await ready(page);
    const x = await ruler(page);
    const y = await rowY(page, "sunroom", 0.3);
    const bars = row(page, "sunroom").locator("[data-cal-event]");
    await expect(bars).toHaveCount(1); // 1:1: Priya

    // 9:07 → 10:22, both off-grid on purpose: the committed span must snap
    await drag(page, { x: x(9 * 60 + 7), y }, { x: x(10 * 60 + 22), y });
    await settle(page);

    await expect(bars).toHaveCount(2);
    const label = timeOf(row(page, "sunroom"), /10:30/);
    await expect(label).toContainText("9 AM");
    await expect(label).toContainText("10:30 AM");
  });

  test("dragging a bar onto another row changes both its time and its room", async ({ page }) => {
    await ready(page);
    const x = await ruler(page);
    const demo = page.locator('[data-cal-event="rb-demo"]'); // Product demo, Studio 1–2 PM
    const before = await demo.locator('[data-slot="event-time"]').innerText();
    const box = (await demo.boundingBox())!;

    await drag(
      page,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      { x: x(9 * 60 + 30), y: await rowY(page, "focus-pod", 0.5) },
    );

    // reassigned via the LaneAdapter: same bar, different row
    await expect(row(page, "focus-pod").locator('[data-cal-event="rb-demo"]')).toHaveCount(1);
    await expect(row(page, "studio").locator('[data-cal-event="rb-demo"]')).toHaveCount(0);
    // grabbed dead centre of a one-hour bar dropped at 9:30 → 9:00–10:00
    const label = demo.locator('[data-slot="event-time"]');
    await expect(label).not.toHaveText(before);
    await expect(label).toContainText("9 AM");
    await expect(label).toContainText("10 AM");
  });

  test("dragging the end edge resizes without moving the start", async ({ page }) => {
    await ready(page);
    const x = await ruler(page);
    const y = await rowY(page, "sunroom", 0.3);
    await page.mouse.dblclick(x(9 * 60 + 7), y); // 9:00–9:30
    await settle(page);

    // "9 AM" survives the resize (9 AM – 9:30 AM -> 9 AM – 10:30 AM); an end-time filter would go stale
    const bar = row(page, "sunroom").locator("[data-cal-event]").filter({ hasText: /9 AM/ });
    // the edge zone straddles the boundary — grab just INSIDE the bar, or the press lands on the row
    const barBox = (await bar.boundingBox())!;
    await drag(
      page,
      { x: barBox.x + barBox.width - 2, y: barBox.y + barBox.height / 2 },
      { x: x(10 * 60 + 30), y: barBox.y + barBox.height / 2 },
    );

    const label = bar.locator('[data-slot="event-time"]');
    await expect(label).toContainText("9 AM");
    await expect(label).toContainText("10:30 AM");
  });
});

test.describe("clicks the drag engine must not swallow", () => {
  test("double-click on empty track creates a default 30-minute booking", async ({ page }) => {
    await ready(page);
    const x = await ruler(page);
    const bars = row(page, "sunroom").locator("[data-cal-event]");
    await expect(bars).toHaveCount(1);

    await page.mouse.dblclick(x(9 * 60 + 7), await rowY(page, "sunroom", 0.3));
    await settle(page);

    await expect(bars).toHaveCount(2);
    const label = timeOf(row(page, "sunroom"), /9:30/);
    await expect(label).toContainText("9 AM");
    await expect(label).toContainText("9:30 AM");
  });

  test("an over-full lane collapses into +N more, and the popover opens on click", async ({ page }) => {
    await ready(page);
    const x = await ruler(page);
    const sunroom = row(page, "sunroom");

    // three 9:00–9:30 bookings stack the row to its cap of 3…
    for (let i = 0; i < 3; i++) {
      await page.mouse.dblclick(x(9 * 60 + 7), await rowY(page, "sunroom", 0.85));
      await settle(page);
    }
    // …then the 2 PM booking dragged into the pile makes a fourth overlap
    const priya = page.locator('[data-cal-event="rb-1on1"]');
    const pb = (await priya.boundingBox())!;
    await drag(
      page,
      { x: pb.x + pb.width / 2, y: pb.y + pb.height / 2 },
      { x: x(9 * 60 + 15), y: pb.y + pb.height / 2 },
    );

    const more = sunroom.locator("[data-cal-more]");
    await expect(more).toBeVisible();
    await expect(more).toHaveText(/\+\d+ more/);

    // the click that used to be swallowed by pointer capture
    await more.click();
    await expect(page.getByText(/\d more booking/)).toBeVisible();
  });

  test("right-click opens the context menu — slot menu on empty track, event menu on a bar", async ({ page }) => {
    await ready(page);
    // ruler-driven part first: locator clicks below may auto-scroll and stale the coordinates
    const x = await ruler(page);
    const bars = row(page, "sunroom").locator("[data-cal-event]");
    await page.mouse.click(x(10 * 60 + 7), await rowY(page, "sunroom", 0.3), { button: "right" });
    await page.getByRole("menuitem", { name: /New booking here/ }).click();
    await settle(page);
    await expect(bars).toHaveCount(2);
    await expect(timeOf(row(page, "sunroom"), /10:30/)).toContainText("10 AM");

    await page.locator('[data-cal-event="rb-budget"]').click({ button: "right" });
    for (const item of ["Edit", "Duplicate", "Delete"]) {
      await expect(page.getByRole("menuitem", { name: new RegExp(item) })).toBeVisible();
    }
    await page.keyboard.press("Escape");
  });
});

test.describe("the event panel", () => {
  test("clicking a bar opens its panel beside the bar, not at the viewport origin", async ({ page }) => {
    await ready(page);
    const bar = page.locator('[data-cal-event="rb-budget"]');
    await bar.click();

    const panel = page.getByRole("dialog");
    await expect(panel).toBeVisible();
    // boxes read after the click so both live in the same, settled scroll position
    const barBox = (await bar.boundingBox())!;
    const box = (await panel.boundingBox())!;
    // anchored: the bar's right edge plus use-anchored-panel's 10px GAP, or mirrored to its left —
    // the regression put it at (0, 0), and a sloppier distance bound also let "slammed to x=0" pass
    const besideRight = Math.abs(box.x - (barBox.x + barBox.width + 10)) < 16;
    const besideLeft = Math.abs(barBox.x - 10 - (box.x + box.width)) < 16;
    expect(besideRight || besideLeft).toBe(true);
    // vertically on-screen (the anchor top, clamped to the viewport when the panel would overflow)
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(1000);
  });
});

test.describe("scrolling", () => {
  const scroller = (page: Page) => page.locator('[data-slot="timeline-scroll"]');

  test("the header and the gutter stay with the grid, and the end of the track still takes a booking", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await ready(page);
    const gutter = page.locator('[data-slot="resource-gutter"]').first();
    const label = page.locator('[data-slot="timeline-ticks"] span').first();
    const bar = page.locator('[data-cal-event="rb-budget"]');
    const before = {
      gutter: (await gutter.boundingBox())!.x,
      label: (await label.boundingBox())!.x,
      bar: (await bar.boundingBox())!.x,
    };

    await scroller(page).evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await page.waitForTimeout(100);
    const scrolled = await scroller(page).evaluate((el) => el.scrollLeft);
    expect(scrolled).toBeGreaterThan(100);

    // the tick labels travel with the bars; the sticky gutter does not move
    expect(before.label - (await label.boundingBox())!.x).toBeCloseTo(scrolled, 0);
    expect(before.bar - (await bar.boundingBox())!.x).toBeCloseTo(scrolled, 0);
    expect((await gutter.boundingBox())!.x).toBeCloseTo(before.gutter, 0);

    // the last hour of the window: a row is still under the pointer, and both create gestures land.
    // Re-centre first: a late hydration scroll reset would leave the rows below the fold.
    await page.locator('[data-slot="timeline"]').evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(100);
    const box = (await scroller(page).boundingBox())!;
    const bars = row(page, "focus-pod").locator("[data-cal-event]");
    const count = await bars.count();
    const y = await rowY(page, "focus-pod", 0.5);
    await page.mouse.dblclick(box.x + box.width - 30, y);
    await settle(page);
    await expect(bars).toHaveCount(count + 1);

    const y2 = await rowY(page, "studio", 0.5);
    const studio = row(page, "studio").locator("[data-cal-event]");
    const studioCount = await studio.count();
    await drag(page, { x: box.x + box.width - 150, y: y2 }, { x: box.x + box.width - 40, y: y2 });
    await settle(page);
    await expect(studio).toHaveCount(studioCount + 1);
  });

  test("a bar scrolled under the gutter is hidden by it, not drawn over it", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await ready(page);
    await scroller(page).evaluate((el) => (el.scrollLeft = 200));
    await page.locator('[data-slot="timeline"]').evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(100);
    const g = (await page.locator('[data-slot="resource-gutter"]').last().boundingBox())!;
    const top = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest("[data-slot]")?.getAttribute("data-slot"),
      [g.x + g.width - 8, g.y + 10],
    );
    expect(top).toBe("resource-gutter");
  });
});

test.describe("a week of lanes", () => {
  test("a mid-week bar selects and opens its editor", async ({ page }) => {
    await page.goto("/docs/examples/shift-roster");
    const tl = page.locator('[data-slot="timeline"]');
    await tl.locator("[data-cal-event]").first().waitFor({ state: "visible" });
    await tl.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const sc = page.locator('[data-slot="timeline-scroll"]');
    await sc.evaluate((el) => (el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2));
    await page.waitForTimeout(100);

    // the header names the day and the hours, not one "12:00 AM" per day
    await expect(page.locator('[data-slot="timeline-days"]')).toContainText(/Wed|Thu/);
    await expect(page.locator('[data-slot="timeline-ticks"]')).toContainText("8 AM");

    const box = (await sc.boundingBox())!;
    const bars = tl.locator("[data-cal-event]");
    let target = -1;
    for (let i = 0; i < (await bars.count()); i++) {
      const b = await bars.nth(i).boundingBox();
      if (b && b.width < 500 && b.x > box.x + 180 && b.x + 60 < box.x + box.width) {
        target = i;
        break;
      }
    }
    expect(target).toBeGreaterThanOrEqual(0);
    const bar = bars.nth(target);
    const bb = (await bar.boundingBox())!;
    await page.mouse.click(bb.x + 20, bb.y + bb.height / 2);
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(bar).toHaveAttribute("data-selected", "true");
  });
});

test.describe("keyboard", () => {
  test("arrows walk a lane and change lanes; ⌥ arrows move and reassign", async ({ page }) => {
    await ready(page);
    const budget = page.locator('[data-cal-event="rb-budget"]');
    await budget.focus();

    // → the next booking on the Boardroom row
    await page.keyboard.press("ArrowRight");
    const next = page.locator("[data-cal-event]:focus");
    await expect(next).not.toHaveAttribute("data-cal-event", "rb-budget");
    await expect(row(page, "boardroom").locator("[data-cal-event]:focus")).toHaveCount(1);

    await page.keyboard.press("ArrowLeft");
    await expect(budget).toBeFocused();

    // ↓ the nearest booking one lane down
    await page.keyboard.press("ArrowDown");
    await expect(row(page, "studio").locator("[data-cal-event]:focus")).toHaveCount(1);
    await page.keyboard.press("ArrowUp");
    await expect(budget).toBeFocused();

    // ⌥→ one 30-minute slot later; ⌥↓ onto the Studio row
    const label = budget.locator('[data-slot="event-time"]');
    await page.keyboard.press("Alt+ArrowRight");
    await expect(label).toContainText("9:30 AM");
    await page.keyboard.press("Alt+ArrowDown");
    await expect(row(page, "studio").locator('[data-cal-event="rb-budget"]')).toHaveCount(1);
    await expect(row(page, "studio").locator('[data-cal-event="rb-budget"]')).toBeFocused();

    // ⌥⇧→ grows the end by a slot
    await page.keyboard.press("Alt+Shift+ArrowRight");
    await expect(label).toContainText("12 PM");
  });

  test("Enter opens, Escape backs out, a digit recolors, the create key books, Delete removes", async ({ page }) => {
    await ready(page);
    const demo = page.locator('[data-cal-event="rb-demo"]');
    await demo.focus();
    await page.keyboard.press("ArrowLeft"); // selects the bar to its left on the Studio row
    await page.keyboard.press("ArrowRight");
    await expect(demo).toHaveAttribute("data-selected", "true");

    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(demo).toHaveAttribute("data-selected", "true");

    const before = await demo.getAttribute("class");
    await page.keyboard.press("3");
    await expect(demo).not.toHaveClass(before!);

    const studio = row(page, "studio").locator("[data-cal-event]");
    const count = await studio.count();
    await page.keyboard.press("c");
    await expect(studio).toHaveCount(count + 1);
    await settle(page);

    await demo.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await expect(demo).toHaveAttribute("data-selected", "true");
    await page.keyboard.press("Delete");
    await expect(demo).toHaveCount(0);
  });
});
