import { describe, expect, it } from "vitest";
import {
  COMMAND_GROUPS,
  DEFAULT_COMMAND_GROUP,
  groupCommands,
  matchesQuery,
  normalizeQuery,
} from "./command-model";

const cmd = (id: string, group?: string, order?: number) => ({ id, group, order });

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
