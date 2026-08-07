import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearCommands,
  getCommands,
  registerCommands,
  subscribeCommands,
  type ChronoCommand,
} from "./command-registry";

const cmd = (id: string, over: Partial<ChronoCommand> = {}): ChronoCommand => ({
  id,
  label: id,
  run: () => {},
  ...over,
});

afterEach(() => clearCommands());

describe("registerCommands", () => {
  it("adds commands and preserves registration order", () => {
    registerCommands(cmd("b"), cmd("a"), cmd("c"));
    expect(getCommands().map((c) => c.id)).toEqual(["b", "a", "c"]);
  });

  it("returns an unregister covering exactly that call", () => {
    registerCommands(cmd("keep"));
    const off = registerCommands(cmd("x"), cmd("y"));
    expect(getCommands()).toHaveLength(3);

    off();
    expect(getCommands().map((c) => c.id)).toEqual(["keep"]);
  });

  it("is idempotent when unregistering twice", () => {
    const off = registerCommands(cmd("x"));
    off();
    expect(() => off()).not.toThrow();
    expect(getCommands()).toHaveLength(0);
  });

  it("replaces a re-registered id in place rather than appending", () => {
    registerCommands(cmd("first"), cmd("toggle", { checked: false }), cmd("last"));
    registerCommands(cmd("toggle", { checked: true }));

    // the slot must not move — a toggling command that jumps around the menu
    // as you use it is exactly what this guarantees against
    expect(getCommands().map((c) => c.id)).toEqual(["first", "toggle", "last"]);
    expect(getCommands()[1].checked).toBe(true);
  });

  it("carries the optional presentation fields through untouched", () => {
    registerCommands(
      cmd("x", {
        keywords: "mocha latte",
        hint: "⌘K",
        group: "Demo",
        order: 3,
        checked: true,
        disabled: true,
      }),
    );
    expect(getCommands()[0]).toMatchObject({
      keywords: "mocha latte",
      hint: "⌘K",
      group: "Demo",
      order: 3,
      checked: true,
      disabled: true,
    });
  });
});

describe("subscribeCommands", () => {
  it("fires on register, on unregister, and on clear", () => {
    const spy = vi.fn();
    const unsub = subscribeCommands(spy);

    const off = registerCommands(cmd("x"));
    expect(spy).toHaveBeenCalledTimes(1);

    off();
    expect(spy).toHaveBeenCalledTimes(2);

    registerCommands(cmd("y"));
    clearCommands();
    expect(spy).toHaveBeenCalledTimes(4);

    unsub();
    registerCommands(cmd("z"));
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("does not fire when unregistering ids that are already gone", () => {
    const off = registerCommands(cmd("x"));
    off();
    const spy = vi.fn();
    subscribeCommands(spy);
    off();
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not fire when clearing an already-empty registry", () => {
    const spy = vi.fn();
    subscribeCommands(spy);
    clearCommands();
    expect(spy).not.toHaveBeenCalled();
  });

  it("supports multiple independent subscribers", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = subscribeCommands(a);
    subscribeCommands(b);

    registerCommands(cmd("x"));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    offA();
    registerCommands(cmd("y"));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });
});

describe("getCommands", () => {
  it("returns a copy, so mutating the result can't corrupt the registry", () => {
    registerCommands(cmd("x"));
    getCommands().push(cmd("injected"));
    expect(getCommands().map((c) => c.id)).toEqual(["x"]);
  });

  it("hands back a runnable command", () => {
    const run = vi.fn();
    registerCommands(cmd("x", { run }));
    getCommands()[0].run();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
