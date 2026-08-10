import { describe, expect, it } from "vitest";

import {
  KEY_ACTIONS,
  actionForEvent,
  bindingFromEvent,
  displayKey,
  isBindableKey,
  resolveKeymap,
  type Keymap,
} from "./keymap";

const press = (
  key: string,
  mods: Partial<{
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  }> = {},
) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe("resolveKeymap", () => {
  it("resolves the defaults with no overrides", () => {
    const r = resolveKeymap();
    expect(r.byAction["today"]).toBe("t");
    expect(r.byAction["view-week"]).toBe("w");
    expect(r.byAction["prev-period"]).toBeNull();
    expect(r.byKey.get("t")).toBe("today");
  });

  it("applies an override", () => {
    const r = resolveKeymap({ today: "g" });
    expect(r.byAction["today"]).toBe("g");
    expect(r.byKey.get("g")).toBe("today");
    expect(r.byKey.has("t")).toBe(false);
  });

  it("lets an override steal a default's key, unbinding the loser", () => {
    // "w" belongs to view-week by default; today claims it
    const r = resolveKeymap({ today: "w" });
    expect(r.byAction["today"]).toBe("w");
    expect(r.byAction["view-week"]).toBeNull();
    expect(r.byKey.get("w")).toBe("today");
  });

  it("honours an explicit unbind", () => {
    const r = resolveKeymap({ create: null });
    expect(r.byAction["create"]).toBeNull();
    expect(r.byKey.has("c")).toBe(false);
  });

  it("binds the optional navigation actions", () => {
    const r = resolveKeymap({ "prev-period": "h", "next-period": "l" });
    expect(r.byKey.get("h")).toBe("prev-period");
    expect(r.byKey.get("l")).toBe("next-period");
  });

  it("drops unknown ids and unbindable keys instead of failing", () => {
    const stored = {
      "from-the-future": "q",
      today: "ArrowLeft",
    } as unknown as Keymap;
    const r = resolveKeymap(stored);
    // the reserved-key override is ignored; the default survives
    expect(r.byAction["today"]).toBe("t");
    expect(r.byKey.has("q")).toBe(false);
  });

  it("normalises override case", () => {
    const r = resolveKeymap({ today: "G" });
    expect(r.byAction["today"]).toBe("g");
    expect(actionForEvent(press("g"), r)).toBe("today");
  });

  it("resolves an override collision by table order", () => {
    // both claim "x": today precedes create in the table
    const r = resolveKeymap({ today: "x", create: "x" });
    expect(r.byAction["today"]).toBe("x");
    expect(r.byAction["create"]).toBeNull();
  });

  it("never re-defaults a loser onto another taken key", () => {
    // create claims "c" back? No — today steals "c"; create is unbound, NOT
    // moved somewhere that could collide transitively.
    const r = resolveKeymap({ today: "c" });
    expect(r.byAction["create"]).toBeNull();
  });
});

describe("actionForEvent", () => {
  const r = resolveKeymap();

  it("fires on a bare mnemonic", () => {
    expect(actionForEvent(press("t"), r)).toBe("today");
    expect(actionForEvent(press("d"), r)).toBe("view-day");
  });

  it("ignores every chorded press", () => {
    expect(actionForEvent(press("t", { metaKey: true }), r)).toBeNull();
    expect(actionForEvent(press("t", { ctrlKey: true }), r)).toBeNull();
    expect(actionForEvent(press("t", { altKey: true }), r)).toBeNull();
  });

  it("blocks ⇧letter but allows ⇧-typed symbols", () => {
    expect(actionForEvent(press("T", { shiftKey: true }), r)).toBeNull();
    // "?" arrives as the shifted character — that IS the binding
    expect(actionForEvent(press("?", { shiftKey: true }), r)).toBe("shortcuts");
  });

  it("matches case-insensitively (caps lock)", () => {
    expect(actionForEvent(press("T"), r)).toBe("today");
  });
});

describe("bindingFromEvent / isBindableKey", () => {
  it("captures a plain key", () => {
    expect(bindingFromEvent(press("g"))).toBe("g");
    expect(bindingFromEvent(press("?"))).toBe("?");
  });

  it("refuses chords, reserved keys, and bare modifiers", () => {
    expect(bindingFromEvent(press("g", { metaKey: true }))).toBeNull();
    expect(bindingFromEvent(press("ArrowLeft"))).toBeNull();
    expect(bindingFromEvent(press("Backspace"))).toBeNull();
    expect(bindingFromEvent(press("Shift"))).toBeNull();
  });

  it("keeps the structural keys unbindable", () => {
    for (const k of ["Escape", "Enter", "Tab", " ", "PageUp"]) {
      expect(isBindableKey(k)).toBe(false);
    }
  });

  it("allows digits — dual-use with the colour palette", () => {
    // the keyboard layer checks recolour BEFORE the keymap dispatch, so a
    // digit binding fires only with no event selected; the key itself is
    // legal here
    expect(bindingFromEvent(press("1"))).toBe("1");
    const r = resolveKeymap({ "view-day": "1" });
    expect(r.byAction["view-day"]).toBe("1");
    expect(actionForEvent(press("1"), r)).toBe("view-day");
  });

  it("ships the 3-day view on its long-advertised key", () => {
    const r = resolveKeymap();
    expect(r.byAction["view-3days"]).toBe("3");
    expect(actionForEvent(press("3"), r)).toBe("view-3days");
  });
});

describe("displayKey", () => {
  it("renders bindings the way the sheet does", () => {
    expect(displayKey("t")).toBe("T");
    expect(displayKey("?")).toBe("?");
    expect(displayKey("f5")).toBe("F5");
    expect(displayKey(" ")).toBe("Space");
  });
});

describe("the table itself", () => {
  it("has no duplicate default keys", () => {
    const keys = KEY_ACTIONS.map((a) => a.defaultKey).filter(
      (k) => k !== null,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("only defaults to bindable keys", () => {
    for (const a of KEY_ACTIONS) {
      if (a.defaultKey !== null) expect(isBindableKey(a.defaultKey)).toBe(true);
    }
  });
});
