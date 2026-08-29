import { openSession, focusGrid } from "./harness.mjs";
const s = await openSession({ name: "scale", url: "/demo?events=10000" });
await focusGrid(s);
const g = await s.grid();
await s.moveTo(g.at(3, 13).x, g.at(3, 13).y);
await s.hold(0.5);
s.mark("scroll");
for (let i = 0; i < 45; i++) {
  await s.page.mouse.wheel(0, 14);
  await s.tick();
}
await s.hold(0.3);
await s.key("m", "m", { hint: "Month" });
await s.hold(1.2);
await s.key("a", "a", { hint: "Agenda" });
await s.hold(0.6);
for (let i = 0; i < 30; i++) {
  await s.page.mouse.wheel(0, 18);
  await s.tick();
}
await s.hold(0.3);
await s.key("Meta+k", "⌘ K");
await s.hold(0.4);
await s.type("Event 4242", 16);
await s.hold(1.4);
await s.close();
