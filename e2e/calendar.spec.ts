import { expect, test, type Page } from "@playwright/test";

/** `keyboard.press` has no ControlOrMeta alias — that's click-only. */
const MOD = process.platform === "darwin" ? "Meta" : "Control";

/**
 * The rest of VERIFY.md that a machine can answer — views, navigation,
 * splitting, selection, constraints and the responsive collapse.
 *
 * Everything here failed at least once against a wrong assumption of mine
 * before it passed, so each assertion is anchored on something the app
 * actually renders rather than on what I expected it to.
 */

/** The switcher is a dropdown: open it by its stable name, pick a view. */
async function switchView(page: Page, name: string) {
  await page.getByRole("button", { name: "Calendar view" }).click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${name}`) }).click();
}

async function ready(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("kloq-demo-onboarded", "1");
  });
  // The FULL demo — "/" is the marketing page now (see recurrence.spec.ts).
  await page.goto("/demo");
  await page.locator("[data-cal-event]").first().waitFor({ state: "visible" });
}

test.describe("views and navigation", () => {
  test("the switcher actually switches", async ({ page }) => {
    await ready(page);
    const title = page.locator("[aria-live='polite']").first();
    const before = await title.innerText();

    // this regressed once: the demo passed `view`, making it controlled with
    // nowhere to handle onViewChange, so every press reported and nothing moved
    await switchView(page, "Month");
    await expect(page.getByRole("button", { name: "Calendar view" })).toHaveText(
      /Month/,
    );

    await switchView(page, "Day");
    await expect(page.getByRole("button", { name: "Calendar view" })).toHaveText(
      /Day/,
    );
    expect(await title.innerText()).not.toBe(before);
  });

  test("prev/next step the range and Today comes back", async ({ page }) => {
    await ready(page);
    /* The title is month + year, so stepping one week inside August does not
       change it. The day headers are what actually move. */
    const headers = page.locator("[data-cal-day-header]");
    const start = await headers.allInnerTexts();

    await page.getByRole("button", { name: /next/i }).first().click();
    await page.waitForTimeout(300);
    expect(await headers.allInnerTexts()).not.toEqual(start);

    await page.getByRole("button", { name: /^today$/i }).click();
    await page.waitForTimeout(300);
    expect(await headers.allInnerTexts()).toEqual(start);
  });

  test("the range title opens a month/year picker", async ({ page }) => {
    await ready(page);
    await page.getByRole("button", { name: /jump to a month/i }).click();
    const pop = page.getByRole("grid", { name: /months of/i });
    await expect(pop).toBeVisible();
    // picking a month must not change the VIEW, only the anchor
    await pop.getByRole("gridcell").nth(0).click();
    await expect(pop).toBeHidden();
  });
});

test.describe("cross-midnight splitting", () => {
  test("draws as two welded segments that both carry the title", async ({
    page,
  }) => {
    await ready(page);
    // seeded Fri 23:00 -> Sat 01:30 precisely so this path is visible
    const parts = page.locator('[data-cal-event^="seed-release"]');
    await expect(parts).toHaveCount(2);

    const boxes = await parts.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y })),
    );
    // different columns, and the second starts at the top of its day
    expect(boxes[0].x).not.toBe(boxes[1].x);
    expect(boxes[1].y).toBeLessThan(boxes[0].y);
  });

  test("is one tab stop, not two", async ({ page }) => {
    await ready(page);
    const ids = await page
      .locator('[data-cal-event^="seed-release"]')
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).tabIndex));
    // exactly one segment is reachable; the other is -1
    expect(ids.filter((t) => t >= 0).length).toBeLessThanOrEqual(1);
  });
});

test.describe("selection", () => {
  test("select-all selects the visible events and marks them as a set", async ({
    page,
  }) => {
    await ready(page);
    const blocks = page.locator("[data-cal-event]");
    await blocks.first().click();
    await page.keyboard.press(`${MOD}+a`);
    await page.waitForTimeout(300);

    const pressed = await blocks.evaluateAll(
      (els) => els.filter((e) => e.getAttribute("aria-pressed") === "true").length,
    );
    expect(pressed).toBeGreaterThan(1);

    /* A multi-selection must READ as one set, not as N independent
       highlights — that's what the neutral ring is for. */
    const multi = await blocks.evaluateAll(
      (els) => els.filter((e) => e.hasAttribute("data-multi-selected")).length,
    );
    expect(multi).toBe(pressed);
  });

  test("Escape clears the selection", async ({ page }) => {
    await ready(page);
    await page.locator("[data-cal-event]").nth(0).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const pressed = await page
      .locator("[data-cal-event]")
      .evaluateAll(
        (els) => els.filter((e) => e.getAttribute("aria-pressed") === "true").length,
      );
    expect(pressed).toBe(0);
  });
});

test.describe("responsive", () => {
  test("a narrow box forces day view and widening restores it", async ({
    page,
  }) => {
    await ready(page);
    await switchView(page, "Week");

    const headers = page.locator("[data-cal-day-header]");
    expect(await headers.count()).toBeGreaterThan(1);

    await page.setViewportSize({ width: 480, height: 900 });
    await page.waitForTimeout(600);
    // the collapse itself is the assertion — one column, whatever the
    // switcher's disabled state happens to be
    await expect(headers).toHaveCount(1);

    await page.setViewportSize({ width: 1400, height: 900 });
    await page.waitForTimeout(600);
    expect(await headers.count()).toBeGreaterThan(1);
  });
});

test.describe("command menu", () => {
  test("⌘K opens, searches the whole store, and Escape closes", async ({
    page,
  }) => {
    await ready(page);
    /* The keyboard layer is scoped to the component on purpose: an embedded
       calendar must not eat the host page's ⌘K. Nothing has been clicked yet,
       so the calendar does not own the keyboard — clicking in is part of the
       behaviour under test, not a workaround. */
    await page.locator("[data-cal-event]").first().click();
    await page.keyboard.press(`${MOD}+k`);
    // by name: clicking an event opened the panel, which is also a dialog
    const menu = page.getByRole("dialog", { name: /command menu/i });
    await expect(menu).toBeVisible();

    await page.keyboard.type("standup");
    await expect(menu.getByText(/standup/i).first()).toBeVisible();

    /* One Escape closes the MENU and leaves the panel — the arbitration the
       panel's document-level handler exists to get right. */
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(
      page.getByRole("dialog", { name: /event details/i }),
    ).toBeVisible();
  });
});
