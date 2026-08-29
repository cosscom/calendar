import { openSession, focusGrid, ev, center } from "./harness.mjs";
const s = await openSession({ name: "keys", view: "3" });
await focusGrid(s);
const g = await s.grid();
// `c` creates at the next hour in today's column (Wed = 0); park the pointer there so the camera has it
await s.moveTo(g.at(0, 11.2).x + 40, g.at(0, 11.2).y);
await s.hold(0.4);
await s.key("c", "c", { hint: "new event at the next hour" });
await s.hold(0.4);
await s.type("Ship v1", 20);
await s.hold(0.3);
await s.key("Meta+Enter", "⌘ ↵", { hint: "save" });
await s.hold(0.7);
for (const k of ["2", "3", "5"]) {
  await s.key(k, k, { hint: "recolor" });
  await s.hold(0.35);
}
for (let i = 0; i < 3; i++) {
  await s.key("Alt+ArrowDown", "⌥ ↓", { hint: "nudge 15 min" });
  await s.hold(0.3);
}
for (let i = 0; i < 2; i++) {
  await s.key("Alt+Shift+ArrowDown", "⌥ ⇧ ↓", { hint: "grow from the end" });
  await s.hold(0.3);
}
await s.key("Meta+d", "⌘ D", { hint: "duplicate in place" });
await s.hold(0.8);
await s.key("Meta+z", "⌘ Z", { hint: "undo" });
await s.hold(0.6);
await s.key("Meta+z", "⌘ Z", { hint: "undo" });
await s.hold(0.6);
await s.key("Meta+Shift+z", "⇧ ⌘ Z", { hint: "redo" });
await s.hold(0.7);
await s.key("Meta+a", "⌘ A", { hint: "select all" });
await s.hold(0.8);
await s.key("Meta+c", "⌘ C", { hint: "copy · .ics + text" });
await s.hold(0.6);
await s.key("Escape", "esc");
await s.hold(0.4);
await s.key("Shift+?", "?", { hint: "every shortcut" });
await s.hold(1.6);
await s.key("Escape", "esc");
await s.hold(0.5);
await s.close();
