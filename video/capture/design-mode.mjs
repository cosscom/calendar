import { openSession, focusGrid, ev, center } from "./harness.mjs";
const s = await openSession({ name: "design-mode" });
await focusGrid(s);
const g = await s.grid();
await s.moveTo(g.at(3, 12).x, g.at(3, 12).y);
await s.hold(0.5);
s.mark("toggle");
s.mark("⌥ D", { keys: ["⌥", "D"], hint: "design mode" });
await s.page.keyboard.press("Alt+KeyD");
await s.page.waitForSelector("[data-dm-panel]", { timeout: 10000 });
await s.hold(1.4);
// inspect an event, then drag it while the inspector streams velocity
const c = await center(ev(s, "seed-deep"));
await s.glideTo(c.x, c.y, 0.6);
await s.hold(1.1);
await s.page.mouse.down();
await s.hold(0.1);
const to = g.at(4, 14.5);
await s.glideTo(to.x, to.y, 1.3);
await s.page.mouse.up();
await s.hold(1.0);
// then the pins: weld (Standup Mon), snap-ease (Design review)
for (const i of [2, 1]) {
  const b = await s.page.locator("[data-dm-pin]").nth(i).boundingBox();
  if (!b) continue;
  await s.glideTo(b.x + b.width / 2, b.y + b.height / 2, 0.6);
  await s.hold(1.4);
}
await s.close();
