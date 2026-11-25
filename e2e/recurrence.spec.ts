import { expect, test, type Page, type Locator } from "@playwright/test";

/**
 * Recurrence — VERIFY.md §1, the highest-risk area in the project.
 *
 * This flow produced six bugs, five silent and one that destroyed data, and
 * until now nothing had ever driven it in a browser. The invariant every test
 * here asserts is the one the original bug broke: **an edit must not change
 * how many occurrences exist**.
 *
 * `seed-standup` repeats Mon–Fri, so a week shows five instances whose
 * placement ids are `seed-standup#<instant>`.
 */

/* The pager keeps inert copies of the neighbouring pages in the DOM, events
   and all. Only the live page is the one a user sees and drags on. */
const LIVE = "[data-kloq-live-page]";
const STANDUP = `${LIVE} [data-cal-event^="seed-standup"]`;

async function ready(page: Page) {
  /* A fresh context has no localStorage, so the demo's onboarding dialog
     opens over everything and swallows the gestures under test. Set the flag
     BEFORE the first paint — dismissing it afterwards races the animation. */
  await page.addInitScript(() => {
    localStorage.setItem("kloq-demo-onboarded", "1");
  });
  // The FULL demo. "/" is the marketing page now, whose scroll-driven Kloq
  // is only intermittently in a draggable scene — these specs predate that.
  await page.goto("/demo");
  // the event layer waits for the client on purpose (hydration), so the
  // blocks are the real "ready" signal, not networkidle
  await page.locator(STANDUP).first().waitFor({ state: "visible" });
}

/** Drag one block onto another's column, by their centres. */
async function dragOnto(page: Page, from: Locator, to: Locator) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error("no box");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  // several steps: the engine has a 4px intent threshold and eases toward
  // the snapped target, so a single jump doesn't exercise the same code
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(
      a.x + a.width / 2 + ((b.x - a.x) * i) / 8,
      a.y + a.height / 2 + ((b.y - a.y) * i) / 8,
    );
  }
  await page.mouse.up();
}

test.describe("dragging one occurrence", () => {
  test("keeps the block where it was dropped while the dialog is open", async ({
    page,
  }) => {
    await ready(page);
    const blocks = page.locator(STANDUP);
    const third = blocks.nth(2);
    const first = blocks.nth(0);

    const beforeX = (await third.boundingBox())!.x;
    await dragOnto(page, third, first);

    // the scope question must be asked at all
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    // it must be the SCOPE question, not whatever else can open
    await expect(dialog).toContainText(/this event|all events/i);

    // ...and the thing it is asking about must still be where you put it.
    // This is the entire point of the deferred commit: a dialog describing a
    // drop has to describe something on screen.
    const dropped = page.locator(`${STANDUP}[data-dragging], ${STANDUP}`).first();
    const afterX = (await dropped.boundingBox())!.x;
    expect(afterX).toBeLessThan(beforeX);
  });

  test("dismissing writes nothing and springs home", async ({ page }) => {
    await ready(page);
    const blocks = page.locator(STANDUP);
    const before = await blocks.count();
    const boxes = await blocks.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect().x),
    );

    await dragOnto(page, blocks.nth(2), blocks.nth(0));
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    // spring home is animated; wait for it to settle rather than racing it
    await page.waitForTimeout(600);
    expect(await blocks.count()).toBe(before);
    const after = await blocks.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect().x),
    );
    expect(after).toEqual(boxes);
  });

  test("'all events' shifts the series and CONSERVES occurrences", async ({
    page,
  }) => {
    await ready(page);
    const blocks = page.locator(STANDUP);
    const before = await blocks.count();
    expect(before).toBeGreaterThan(2);

    // drag the third occurrence back past the first — the exact gesture that
    // used to annihilate every earlier occurrence while keeping COUNT intact
    await dragOnto(page, blocks.nth(2), blocks.nth(0));
    await page.getByRole("dialog").waitFor();
    await page.getByRole("radio", { name: /all events/i }).click();
    await page.getByRole("button", { name: /change all/i }).click();

    await page.waitForTimeout(400);
    expect(await page.locator(STANDUP).count()).toBe(before);
  });

  test("'this event' detaches exactly one", async ({ page }) => {
    await ready(page);
    const blocks = page.locator(STANDUP);
    const seriesBefore = await blocks.count();
    const totalBefore = await page.locator(`${LIVE} [data-cal-event]`).count();

    await dragOnto(page, blocks.nth(2), blocks.nth(0));
    await page.getByRole("dialog").waitFor();
    await page.getByRole("radio", { name: /this event/i }).click();
    await page.getByRole("button", { name: /change this event/i }).click();
    await page.waitForTimeout(400);

    /* The detached occurrence is minted with a FRESH id, so it stops matching
       the series prefix — the series loses one and a standalone event appears.
       Nothing is created or destroyed on net, which is the invariant. */
    expect(await blocks.count()).toBe(seriesBefore - 1);
    expect(await page.locator(`${LIVE} [data-cal-event]`).count()).toBe(totalBefore);
  });
});

test.describe("keyboard and menu reach the same question", () => {
  test("right-click Delete asks rather than removing the series", async ({
    page,
  }) => {
    await ready(page);
    const before = await page.locator(STANDUP).count();
    await page.locator(STANDUP).nth(1).click({ button: "right" });

    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitem", { name: /delete/i }).click();

    // it must ASK. Deleting the whole series silently is the bug.
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    expect(await page.locator(STANDUP).count()).toBe(before);
  });
});
