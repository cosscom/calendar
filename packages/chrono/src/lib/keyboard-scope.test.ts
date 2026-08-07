import { describe, expect, it } from "vitest";
import {
  INTERACTIVE_WIDGET_SELECTOR,
  isTypingEvent,
  isTypingTarget,
  ownsKeyboard,
  scopeFocusState,
} from "./keyboard-scope";

/**
 * A minimal element stand-in: `closest(sel)` walks up the parent chain and
 * matches by the tag/role tokens the node declares. Enough to exercise the
 * selector-shape decisions without a DOM.
 */
interface FakeEl {
  tokens: string[];
  parent: FakeEl | null;
  closest(selector: string): FakeEl | null;
}

function el(tokens: string[], parent: FakeEl | null = null): FakeEl {
  const node: FakeEl = {
    tokens,
    parent,
    closest(selector: string) {
      const wanted = selector.split(",").map((s) => s.trim());
      for (let cur: FakeEl | null = node; cur; cur = cur.parent) {
        if (cur.tokens.some((t) => wanted.includes(t))) return cur;
      }
      return null;
    },
  };
  return node;
}

const role = (r: string) => `[role="${r}"]`;
const CONTENTEDITABLE = '[contenteditable]:not([contenteditable="false"])';

describe("isTypingTarget", () => {
  it("exempts real text-entry elements", () => {
    for (const tag of ["input", "textarea", "select"]) {
      expect(isTypingTarget(el([tag]))).toBe(true);
    }
    expect(isTypingTarget(el([CONTENTEDITABLE]))).toBe(true);
  });

  it("exempts an ancestor text field, not just the direct target", () => {
    const field = el(["input"]);
    const inner = el(["span"], field);
    expect(isTypingTarget(inner)).toBe(true);
  });

  it("exempts host-page composite widgets that own arrow keys", () => {
    for (const r of [
      "textbox",
      "searchbox",
      "combobox",
      "listbox",
      "option",
      "menu",
      "menubar",
      "menuitem",
      "grid",
      "gridcell",
      "treegrid",
      "tree",
      "tablist",
      "tab",
      "slider",
      "spinbutton",
      "application",
    ]) {
      expect(isTypingTarget(el([role(r)])), r).toBe(true);
    }
  });

  it("does NOT exempt the calendar's own controls", () => {
    // event blocks / all-day chips
    expect(isTypingTarget(el([role("button")]))).toBe(false);
    // the event panel's color swatches — 1–5 must still work there
    const group = el([role("radiogroup")]);
    expect(isTypingTarget(el([role("radio")], group))).toBe(false);
    // the panel shell itself; its inputs are covered by `input`/`textarea`
    expect(isTypingTarget(el([role("dialog")]))).toBe(false);
    // plain grid surface
    expect(isTypingTarget(el(["div"]))).toBe(false);
  });

  it("is safe on non-element targets", () => {
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(undefined)).toBe(false);
    expect(isTypingTarget({})).toBe(false);
    expect(isTypingTarget(globalThis)).toBe(false);
    expect(isTypingTarget("not-an-element")).toBe(false);
  });

  it("treats IME composition as typing regardless of target", () => {
    expect(isTypingEvent({ isComposing: true, target: el(["div"]) })).toBe(true);
    expect(isTypingEvent({ isComposing: false, target: el(["div"]) })).toBe(
      false,
    );
    expect(isTypingEvent({ target: el(["input"]) })).toBe(true);
  });

  it("keeps the selector list free of the calendar's roles", () => {
    for (const r of ["button", "radio", "radiogroup", "dialog", "status"]) {
      expect(INTERACTIVE_WIDGET_SELECTOR).not.toContain(role(r));
    }
  });
});

describe("scopeFocusState", () => {
  const body = { id: "body" };
  const html = { id: "html" };
  const inner = { id: "inner" };
  const stranger = { id: "stranger" };
  const root = { contains: (n: unknown) => n === inner || n === root };

  it("reports inside when focus is within the root", () => {
    expect(scopeFocusState(root, inner, body, html)).toBe("inside");
    expect(scopeFocusState(root, root, body, html)).toBe("inside");
  });

  it("reports outside when focus is elsewhere on the page", () => {
    expect(scopeFocusState(root, stranger, body, html)).toBe("outside");
  });

  it("reports unowned when nothing is focused", () => {
    expect(scopeFocusState(root, body, body, html)).toBe("unowned");
    expect(scopeFocusState(root, html, body, html)).toBe("unowned");
    expect(scopeFocusState(root, null, body, html)).toBe("unowned");
  });

  it("claims nothing without a root", () => {
    expect(scopeFocusState(null, inner, body, html)).toBe("outside");
    expect(scopeFocusState(undefined, null, body, html)).toBe("outside");
  });
});

describe("ownsKeyboard", () => {
  it("owns the keyboard when focus is inside", () => {
    expect(ownsKeyboard("inside", false)).toBe(true);
    expect(ownsKeyboard("inside", true)).toBe(true);
  });

  it("never owns it when another widget has focus", () => {
    expect(ownsKeyboard("outside", true)).toBe(false);
    expect(ownsKeyboard("outside", false)).toBe(false);
  });

  it("falls back to the last pointer press when nothing is focused", () => {
    // clicked the (non-focusable) grid: still the user's calendar
    expect(ownsKeyboard("unowned", true)).toBe(true);
    // freshly mounted, never touched: the host page keeps its keys
    expect(ownsKeyboard("unowned", false)).toBe(false);
  });
});
