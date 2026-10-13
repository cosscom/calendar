import { describe, expect, it } from "vitest";
import {
  BUILT_IN_COMMANDS,
  COMMAND_GROUPS,
  DEFAULT_COMMAND_GROUP,
  MAX_DAY_JUMPS,
  canEditEvent,
  commandAllowed,
  dayJumps,
  groupCommands,
  matchesQuery,
  movePatch,
  normalizeQuery,
} from "./command-model";

const cmd = (id: string, group?: string, order?: number) => ({ id, group, order });

describe("commandAllowed", () => {
  it("allows everything with no list", () => {
    expect(commandAllowed("reset", undefined)).toBe(true);
  });

  it("matches exact ids and refuses the rest", () => {
    expect(commandAllowed("reset", ["today", "reset"])).toBe(true);
    expect(commandAllowed("shortcuts", ["today", "reset"])).toBe(false);
    expect(commandAllowed("anything", [])).toBe(false);
  });

  it("matches a family by its :* entry", () => {
    expect(commandAllowed("view:week", ["view:*"])).toBe(true);
    expect(commandAllowed("event:evt-1", ["view:*"])).toBe(false);
  });

  it("narrows a family to exact members", () => {
    expect(commandAllowed("view:week", ["view:week"])).toBe(true);
    expect(commandAllowed("view:month", ["view:week"])).toBe(false);
  });

  it("passes every built-in through the full default list", () => {
    for (const id of ["quick-add:query", "event:evt-1", "new-event", "move-to", "jump:Mon Sep 01 2025", "view:3", "scheme:toggle", "theme:picker", "shortcuts"]) {
      expect(commandAllowed(id, BUILT_IN_COMMANDS)).toBe(true);
    }
  });
});

describe("normalizeQuery", () => {
  it("lowercases, strips diacritics and collapses whitespace", () => {
    expect(normalizeQuery("  Rosé   Théme  ")).toBe("rose theme");
  });
});

describe("matchesQuery", () => {
  it("matches every token, in any order", () => {
    expect(matchesQuery("Switch to dark mode", "dark switch")).toBe(true);
    expect(matchesQuery("Switch to dark mode", "dark light")).toBe(false);
  });

  it("matches an empty query against anything", () => {
    expect(matchesQuery("whatever", "   ")).toBe(true);
  });

  it("is diacritic-insensitive both ways", () => {
    expect(matchesQuery("Theme: Rosé", "rose")).toBe(true);
    expect(matchesQuery("Theme: Rose", "rosé")).toBe(true);
  });
});

describe("groupCommands", () => {
  it("orders built-in groups by the canonical list", () => {
    const groups = groupCommands([
      cmd("a", "App"),
      cmd("b", "Calendar"),
      cmd("c", "Navigation"),
    ]);
    expect(groups.map((g) => g.value)).toEqual([
      "Calendar",
      "Navigation",
      "App",
    ]);
  });

  it("puts unknown groups after built-ins, in first-appearance order", () => {
    const groups = groupCommands([
      cmd("z", "Zebra"),
      cmd("a", "App"),
      cmd("d", "Demo"),
      cmd("z2", "Zebra"),
    ]);
    expect(groups.map((g) => g.value)).toEqual(["App", "Zebra", "Demo"]);
  });

  it("preserves registration order within a group", () => {
    const groups = groupCommands([
      cmd("first", "Demo"),
      cmd("second", "Demo"),
      cmd("third", "Demo"),
    ]);
    expect(groups[0].items.map((c) => c.id)).toEqual([
      "first",
      "second",
      "third",
    ]);
  });

  it("sorts by `order` and keeps registration order for ties", () => {
    const groups = groupCommands([
      cmd("a", "Demo", 2),
      cmd("b", "Demo"),
      cmd("c", "Demo", 2),
      cmd("d", "Demo", -1),
    ]);
    expect(groups[0].items.map((c) => c.id)).toEqual(["d", "b", "a", "c"]);
  });

  it("buckets group-less commands into the fallback group", () => {
    const groups = groupCommands([cmd("x")]);
    expect(groups.map((g) => g.value)).toEqual([DEFAULT_COMMAND_GROUP]);
  });

  it("never emits an empty group", () => {
    expect(groupCommands([])).toEqual([]);
  });

  it("does not mutate the input array", () => {
    const input = [cmd("a", "Demo", 2), cmd("b", "Demo", 1)];
    groupCommands(input);
    expect(input.map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("covers every built-in group name", () => {
    const groups = groupCommands(COMMAND_GROUPS.map((g, i) => cmd(`c${i}`, g)));
    expect(groups.map((g) => g.value)).toEqual([...COMMAND_GROUPS]);
  });
});

describe("canEditEvent", () => {
  it("refuses a read-only event", () => {
    expect(canEditEvent({ readOnly: true })).toBe(false);
  });

  it("allows an event that is writable or says nothing", () => {
    expect(canEditEvent({ readOnly: false })).toBe(true);
    expect(canEditEvent({})).toBe(true);
  });

  it("refuses when nothing is selected", () => {
    expect(canEditEvent(null)).toBe(false);
    expect(canEditEvent(undefined)).toBe(false);
  });
});

describe("dayJumps", () => {
  const days = (n: number) => Array.from({ length: n }, (_, i) => i);

  it("keeps every day of a day, week or fortnight", () => {
    expect(dayJumps(days(1))).toHaveLength(1);
    expect(dayJumps(days(7))).toHaveLength(7);
    expect(dayJumps(days(MAX_DAY_JUMPS))).toHaveLength(MAX_DAY_JUMPS);
  });

  it("offers none for a month or a year", () => {
    expect(dayJumps(days(35))).toHaveLength(0);
    expect(dayJumps(days(365))).toHaveLength(0);
  });
});

describe("movePatch", () => {
  const target = { start: new Date(2026, 9, 20, 15, 0), end: new Date(2026, 9, 20, 15, 0) };

  it("keeps an all-day event all-day and preserves its span", () => {
    expect(
      movePatch({ start: "2026-10-15", end: "2026-10-17", allDay: true }, target),
    ).toEqual({ start: "2026-10-20", end: "2026-10-22" });
  });

  it("treats date-only instants as all-day without the flag", () => {
    expect(movePatch({ start: "2026-10-15", end: "2026-10-16" }, target)).toEqual({
      start: "2026-10-20",
      end: "2026-10-21",
    });
  });

  it("writes instants for a timed event", () => {
    const timed = { start: new Date(2026, 9, 20, 15, 0), end: new Date(2026, 9, 20, 16, 0) };
    const patch = movePatch(
      { start: "2026-10-12T09:00:00", end: "2026-10-12T10:00:00" },
      timed,
    );
    expect(patch.start).not.toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Date.parse(patch.end) - Date.parse(patch.start)).toBe(3_600_000);
  });
});
