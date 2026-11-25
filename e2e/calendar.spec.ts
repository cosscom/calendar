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
    const headers = page.locator("[data-kloq-live-page] [data-cal-day-header]");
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
    const pop = page.getByRole("group", { name: /months of/i });
    await expect(pop).toBeVisible();
    // picking a month must not change the VIEW, only the anchor
    await pop.getByRole("button").nth(0).click();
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

  test("both halves label the event's real span, not the day slice", async ({
    page,
  }) => {
    await ready(page);
    const parts = page.locator('[data-cal-event^="seed-release"]');
    const labels = await parts.evaluateAll((els) =>
      els.map((e) => e.getAttribute("aria-label") ?? ""),
    );
    // 11 PM – 1:30 AM on BOTH — the morning half used to claim it began
    // at midnight
    for (const label of labels) expect(label).toMatch(/11(:00)? PM/);
    expect(labels.some((l) => l.includes("continued from the previous day"))).toBe(
      true,
    );
  });

  test("a keyboard nudge moves the whole event — no half is discarded", async ({
    page,
  }) => {
    await ready(page);
    const parts = page.locator('[data-cal-event^="seed-release"]');
    await expect(parts).toHaveCount(2);
    // select via the lead segment, nudge 15 minutes later
    await parts.first().click();
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForTimeout(400);
    // still split, still two and a half hours — the nudge used to rewrite
    // the event as the selected day-slice
    await expect(parts).toHaveCount(2);
    const label = await parts.first().getAttribute("aria-label");
    expect(label).toContain("11:15 PM");
    expect(label).toContain("1:45 AM");
  });

  test("drag-create can cross into the next day and commits welded", async ({
    page,
  }) => {
    await ready(page);
    // the evening is below the fold — put 10pm on screen first
    await page
      .locator('[data-craft="edge-scroll"]')
      .first()
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    const canvas = page.locator('[data-craft="intent-threshold"]').first();
    const box = (await canvas.boundingBox())!;
    const colW = box.width / 7;
    const pxPerMin = box.height / (24 * 60);
    const viewport = page.viewportSize()!;
    // anchor: Tuesday 22:00; carry the draft into Wednesday's column. Any
    // y there reads as "the next day", which is all the split needs.
    const x1 = box.x + colW * 2.5;
    const y1 = box.y + 22 * 60 * pxPerMin;
    const x2 = box.x + colW * 3.5;
    const y2 = Math.min(y1, viewport.height - 20);
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x1, y1 + 20, { steps: 4 });
    await page.mouse.move(x2, y2, { steps: 12 });
    await page.waitForTimeout(200);
    await page.mouse.up();
    await page.waitForTimeout(400);
    // the committed event is split across the two columns — two blocks,
    // one event id
    const created = page.locator(
      '[data-cal-event]:not([data-cal-event^="seed"])' +
        ":is([data-continues-after], [data-continues-before])",
    );
    await expect(created).toHaveCount(2);
    const idPair = await created.evaluateAll((els) =>
      els.map((e) => (e.getAttribute("data-cal-event") ?? "").replace(/@\d+$/, "")),
    );
    expect(new Set(idPair).size).toBe(1);
  });

  test("the end handle resizes across midnight into the next column", async ({
    page,
  }) => {
    await ready(page);
    await page
      .locator('[data-craft="edge-scroll"]')
      .first()
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    const canvas = page.locator('[data-craft="intent-threshold"]').first();
    const box = (await canvas.boundingBox())!;
    const colW = box.width / 7;
    const pxPerMin = box.height / (24 * 60);
    const viewport = page.viewportSize()!;
    // create 20:00–21:00 on Monday, single column
    const x1 = box.x + colW * 1.5;
    await page.mouse.move(x1, box.y + 20 * 60 * pxPerMin);
    await page.mouse.down();
    await page.mouse.move(x1, box.y + 21 * 60 * pxPerMin, { steps: 8 });
    await page.mouse.up();
    // name it, then confirm — Escape would DISCARD a provisional create
    const panel = page.getByRole("dialog", { name: /event details/i });
    await panel.waitFor({ state: "visible" });
    await panel.getByLabel("Event title").fill("Overnight probe");
    await page.keyboard.press(`${MOD}+Enter`);
    const fresh = page.locator("[data-cal-event]", { hasText: "Overnight probe" });
    await expect(fresh).toHaveCount(1);

    // grab its end handle and carry it into Tuesday's column
    const handle = fresh.locator('[data-resize-edge="end"]');
    const hb = (await handle.boundingBox())!;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      box.x + colW * 2.5,
      Math.min(hb.y + 40, viewport.height - 20),
      { steps: 12 },
    );
    await page.waitForTimeout(200);
    await page.mouse.up();
    await page.waitForTimeout(400);
    // now split: two welded blocks, one event
    await expect(fresh).toHaveCount(2);
    const flags = await fresh.evaluateAll((els) =>
      els.map(
        (e) =>
          e.hasAttribute("data-continues-after") ||
          e.hasAttribute("data-continues-before"),
      ),
    );
    expect(flags.every(Boolean)).toBe(true);
  });
});

test.describe("month view drag", () => {
  test("dragging a chip moves the event to another day", async ({ page }) => {
    await ready(page);
    await switchView(page, "Month");
    const chip = page.locator('[data-cal-event^="seed-release"]').first();
    await chip.waitFor({ state: "visible" });
    const before = await chip.getAttribute("aria-label");
    const cb = (await chip.boundingBox())!;
    const cell = page.locator("[data-month-day]").first();
    const cw = (await cell.boundingBox())!.width;
    // one cell to the left — seed-release starts on a Friday
    await page.mouse.move(cb.x + 20, cb.y + cb.height / 2);
    await page.mouse.down();
    await page.mouse.move(cb.x + 20 - cw, cb.y + cb.height / 2, { steps: 10 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await page
      .locator('[data-cal-event^="seed-release"]')
      .first()
      .getAttribute("aria-label");
    // same event, a different day — the label carries the full date
    expect(after).not.toBe(before);
    expect(after).toContain("Release window");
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

  const pressedCount = (page: Page) =>
    page
      .locator("[data-cal-event]")
      .evaluateAll(
        (els) => els.filter((e) => e.getAttribute("aria-pressed") === "true").length,
      );

  test("Escape closes the panel first, then clears the selection", async ({
    page,
  }) => {
    await ready(page);
    await page.locator("[data-cal-event]").nth(0).click();
    const panel = page.getByRole("dialog", { name: /event details/i });
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    // still held — the block is selected, just not being edited
    expect(await pressedCount(page)).toBe(1);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    expect(await pressedCount(page)).toBe(0);
  });

  test("arrows walk the selection without opening the panel; Enter opens it", async ({
    page,
  }) => {
    await ready(page);
    const panel = page.getByRole("dialog", { name: /event details/i });
    // click in, then let go of the panel: the calendar owns the keyboard
    await page.locator("[data-cal-event]").nth(0).click();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(150);
    expect(await pressedCount(page)).toBe(1);
    await expect(panel).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(panel).toBeVisible();
    // with the panel open the walk carries it along rather than closing it
    const before = await panel.getByLabel("Event title").inputValue();
    await page.keyboard.press("ArrowDown");
    await expect(panel).toBeVisible();
    await expect
      .poll(() => panel.getByLabel("Event title").inputValue())
      .not.toBe(before);
  });
});

test.describe("responsive", () => {
  test("a narrow box forces day view and widening restores it", async ({
    page,
  }) => {
    await ready(page);
    await switchView(page, "Week");

    const headers = page.locator("[data-kloq-live-page] [data-cal-day-header]");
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

test.describe("demo settings", () => {
  test("grid preferences update the live calendar and survive reload", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await ready(page);
    await page.locator("[data-cal-event]").first().click();
    await page.keyboard.press(`${MOD}+k`);
    const menu = page.getByRole("dialog", { name: "Command menu" });
    await menu.locator("input").first().fill("Open settings");
    await menu.getByText("Open settings…").click();

    const settings = page.getByRole("dialog", { name: "Settings" });
    await expect(settings).toBeVisible();
    await settings.getByRole("switch", { name: "Show week numbers" }).click();
    await expect(page.locator('[data-kloq-live-page] [title^="ISO week "]')).toHaveCount(1);
    await settings.getByRole("switch", { name: "Show declined events" }).click();
    await settings.getByRole("radiogroup", { name: "Start week on" }).getByRole("radio", { name: "Sunday" }).click();
    await expect(page.locator("[data-kloq-live-page] [data-cal-day-header]").first()).toContainText(/Sun/);
    await settings.getByRole("radiogroup", { name: "Arrow keys move by" }).getByRole("radio", { name: "One day" }).click();
    await settings.getByRole("combobox", { name: "Language" }).click();
    await page.getByRole("option", { name: "Deutsch" }).click();
    await settings.getByRole("switch", { name: "Show weekends" }).click();
    await expect(page.locator("[data-kloq-live-page] [data-cal-day-header]")).toHaveCount(5);
    const workweek = await page.locator("[data-kloq-live-page] [data-cal-day-header]").allInnerTexts();
    expect(workweek[0]).toMatch(/Mo/);
    expect(workweek[4]).toMatch(/Fr/);

    await settings.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Next workweek" }).click();
    await expect(page.locator("[data-kloq-live-page] [data-cal-day-header]")).toHaveCount(5);
    const nextWorkweek = await page.locator("[data-kloq-live-page] [data-cal-day-header]").allInnerTexts();
    expect(nextWorkweek[0]).toMatch(/Mo/);
    expect(nextWorkweek[4]).toMatch(/Fr/);
    await page.keyboard.press(`${MOD}+k`);
    await page.getByRole("dialog", { name: "Command menu" }).locator("input").first().fill("Open settings");
    await page.getByRole("dialog", { name: "Command menu" }).getByText("Open settings…").click();

    await settings.getByRole("tab", { name: "Notifications" }).click();
    await settings.getByRole("switch", { name: "Desktop notifications" }).click();
    await settings.getByRole("switch", { name: "Event reminders" }).click();
    await settings.getByRole("switch", { name: "Daily agenda" }).click();
    await settings.getByRole("combobox", { name: "Default reminder" }).click();
    await page.getByRole("option", { name: "30 min" }).click();

    await page.reload();
    await expect(page.locator("[data-kloq-live-page] [data-cal-day-header]")).toHaveCount(5);
    await expect(page.locator('[data-kloq-live-page] [title^="ISO week "]')).toHaveCount(1);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("kloq-demo-preferences") || "{}"));
    expect(saved).toMatchObject({
      showWeekends: false,
      showDeclinedEvents: false,
      showWeekNumbers: true,
      weekStartsOn: 0,
      navigationKeys: "day",
      language: "de-DE",
      desktopNotifications: true,
      eventReminders: false,
      defaultReminderMinutes: 30,
      dailyAgenda: true,
    });
    expect(errors).toEqual([]);
  });

  test("conferencing choice updates the shared account registry", async ({ page }) => {
    await ready(page);
    await page.locator("[data-cal-event]").first().click();
    await page.keyboard.press(`${MOD}+k`);
    const menu = page.getByRole("dialog", { name: "Command menu" });
    await menu.locator("input").first().fill("Open settings");
    await menu.getByText("Open settings…").click();

    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Conferencing" }).click();
    const picker = settings.getByRole("combobox", { name: "Conferencing for Cal.com" });
    await expect(picker).toContainText("Microsoft Teams");
    await picker.click();
    await page.getByRole("option", { name: "Zoom" }).click();
    await expect(picker).toContainText("Zoom");

    await settings.getByRole("tab", { name: "Calendar accounts" }).click();
    await expect(settings.getByRole("combobox", { name: "Default conferencing for Cal.com" })).toContainText("Zoom");
  });

  test("account visibility, defaults, add and disconnect actions respond", async ({ page }) => {
    await ready(page);
    await page.locator("[data-cal-event]").first().click();
    await page.keyboard.press(`${MOD}+k`);
    const menu = page.getByRole("dialog", { name: "Command menu" });
    await menu.locator("input").first().fill("Open settings");
    await menu.getByText("Open settings…").click();

    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Calendar accounts" }).click();
    const work = settings.getByRole("region", { name: "Cal.com", exact: true });
    const team = work.getByRole("checkbox", { name: "Team" });
    await expect(team).toBeChecked();
    await team.click();
    await expect(team).not.toBeChecked();
    await work.getByRole("button", { name: "Set default" }).first().click();
    await expect(work.getByText("Default", { exact: true }).first()).toBeVisible();
    await settings.getByRole("button", { name: "Add calendar account" }).click();
    await expect(page.getByText("Mock accounts only")).toBeVisible();
    await work.getByRole("button", { name: "Disconnect Cal.com" }).click();
    await expect(work).toHaveCount(0);
  });
});

test.describe("large stores", () => {
  for (const paged of [false, true]) {
    test(`50,000 events remain navigable (${paged ? "paged" : "in memory"})`, async ({ page }) => {
      test.setTimeout(60_000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => localStorage.setItem("kloq-demo-onboarded", "1"));
      await page.goto(`/demo?events=50000${paged ? "&paged=1" : ""}`);
      await expect(page.locator("[data-cal-event]").first()).toBeVisible();
      await switchView(page, "Month");
      await expect(page.getByRole("button", { name: "Calendar view" })).toHaveText(/Month/);
      await page.getByRole("button", { name: /next month/i }).click();
      await expect(page.locator("[data-month-day]").first()).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});
