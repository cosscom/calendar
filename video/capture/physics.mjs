import { openSession, center, ev, focusGrid, linear } from "./harness.mjs";
// every clip is recorded on the 3-day view: Wed(0) Thu(1) Fri(2)

const clips = {
  async weld(s) {
    const g = await s.grid();
    const c = await center(ev(s, "seed-lunch"));
    await s.moveTo(c.x + 20, c.y + 10);
    await s.hold(0.2);
    await s.page.mouse.down();
    await s.hold(0.1);
    const to = g.at(0, 13.25);
    await s.glideTo(to.x + 20, to.y + 12, 1.0);
    await s.page.mouse.up();
    await s.hold(1.0);
  },
  async create(s) {
    const g = await s.grid();
    const a = g.at(1, 10.5);
    await s.moveTo(a.x, a.y);
    await s.hold(0.2);
    await s.page.mouse.down();
    const b = g.at(1, 12.2);
    await s.glideTo(a.x + 6, b.y, 1.4, linear);
    await s.page.mouse.up();
    await s.hold(0.4);
    await s.type("Roadmap sync", 22);
    await s.hold(0.3);
    await s.key("Meta+Enter", "save");
    await s.hold(0.8);
  },
  async promote(s) {
    const g = await s.grid();
    const lane = await s.page.locator("[data-craft='allday-promote']").first().boundingBox();
    const a = g.at(1, 11.0);
    await s.moveTo(a.x, a.y);
    await s.hold(0.2);
    await s.page.mouse.down();
    await s.glideTo(a.x, g.at(1, 12).y, 0.5);
    await s.hold(0.2);
    await s.glideTo(a.x, lane.y + lane.height / 2, 0.8);
    await s.hold(0.3);
    await s.glideTo(g.at(2, 11).x, lane.y + lane.height / 2, 0.7);
    await s.hold(0.3);
    await s.page.mouse.up();
    await s.hold(0.9);
    await s.key("Escape");
    await s.hold(0.3);
  },
  async resize(s) {
    const g = await s.grid();
    const { box } = await center(ev(s, "seed-deep"));
    const x = box.x + box.width * 0.5;
    const y = box.y + box.height;
    await s.moveTo(x, y - 40);
    await s.hold(0.2);
    await s.glideTo(x, y, 0.4);
    await s.hold(0.3);
    await s.page.mouse.down();
    await s.glideTo(x, y + g.hourH * 1.25, 1.1);
    await s.page.mouse.up();
    await s.hold(0.8);
  },
  async failure(s) {
    await focusGrid(s);
    await s.page.keyboard.press("Alt+KeyD");
    await s.page.waitForSelector("[data-dm-panel]", { timeout: 10000 });
    await s.advance(400);
    await s.page.locator("[data-dm-panel] button", { hasText: /^Network/ }).first().click();
    await s.advance(300);
    await s.page.locator("#dm-async").click();
    await s.advance(200);
    await s.page.getByRole("button", { name: /close design mode/i }).click();
    await s.advance(1000);
    await s.page.waitForSelector("[data-dm-pin]", { state: "detached", timeout: 10000 });
    await focusGrid(s);
    await s.page.evaluate(() => { Math.random = () => 0; });
    const g = await s.grid();
    const c = await center(ev(s, "seed-lunch"));
    await s.moveTo(c.x, c.y);
    await s.hold(0.2);
    await s.page.mouse.down();
    const to = g.at(1, 12.5);
    await s.glideTo(to.x, to.y + 20, 0.8);
    await s.page.mouse.up();
    await s.hold(0.3);
    s.mark("syncing");
    await s.hold(1.0);
    s.slowmo(2.5);
    s.mark("revert");
    await s.hold(1.6);
    s.slowmo(1);
    await s.hold(0.8);
  },
  async align(s) {
    const g = await s.grid();
    const c = await center(ev(s, "seed-lunch"));
    await s.moveTo(c.x, c.y);
    await s.hold(0.2);
    await s.page.mouse.down();
    const dy = g.at(2, 10).y - c.box.y; // top edge → 10:00, Deep work's start two columns over
    await s.glideTo(c.x, c.y + dy + 16, 0.7);
    s.slowmo(2);
    await s.glideTo(c.x, c.y + dy - 2, 0.9, linear);
    s.slowmo(1);
    await s.hold(0.2);
    await s.page.mouse.up();
    await s.hold(0.8);
  },
  async escape(s) {
    const g = await s.grid();
    const c = await center(s.page.locator('[data-cal-event^="seed-oneone"]').first());
    await s.moveTo(c.x, c.y);
    await s.hold(0.2);
    await s.page.mouse.down();
    const to = g.at(2, 14);
    await s.glideTo(to.x, to.y, 0.8);
    await s.hold(0.2);
    s.mark("esc");
    await s.page.keyboard.press("Escape");
    s.slowmo(2);
    await s.hold(1.2);
    s.slowmo(1);
    await s.page.mouse.up();
    await s.hold(0.4);
  },
  async duplicate(s) {
    const g = await s.grid();
    const c = await center(ev(s, "seed-deep"));
    await s.moveTo(c.x, c.y);
    await s.hold(0.2);
    await s.page.keyboard.down("Alt");
    await s.page.mouse.down();
    const to = g.at(2, 10.75);
    await s.glideTo(to.x, to.y, 0.9);
    await s.page.mouse.up();
    await s.page.keyboard.up("Alt");
    await s.hold(1.0);
  },
};

const only = process.argv.slice(2);
for (const [name, run] of Object.entries(clips)) {
  if (only.length && !only.includes(name)) continue;
  const s = await openSession({ name: `physics-${name}`, view: "3" });
  await run(s);
  await s.close();
}
