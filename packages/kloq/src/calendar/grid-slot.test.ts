// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createSettings } from "../lib/calendar-config";
import { columnAt, fromInlineStart, gridBox, gridCellAt } from "./grid-slot";

// a 700px canvas of seven 100px columns, 100px from the viewport's left edge
const ltr = { left: 100, top: 0, width: 700 };
const rtl = { ...ltr, rtl: true };
/** `x` px into column `col`, counted from the canvas's left edge */
const physical = (col: number, x = 10) => 100 + col * 100 + x;

describe("fromInlineStart", () => {
  it("measures from the left edge left to right", () => {
    expect(fromInlineStart(ltr, 150)).toBe(50);
    expect(fromInlineStart(ltr, 800)).toBe(700);
  });

  it("measures from the right edge right to left", () => {
    expect(fromInlineStart(rtl, 150)).toBe(650);
    expect(fromInlineStart(rtl, 800)).toBe(0);
  });
});

describe("columnAt", () => {
  it("counts columns from the left left to right", () => {
    expect(columnAt(ltr, physical(0), 7)).toBe(0);
    expect(columnAt(ltr, physical(2), 7)).toBe(2);
    expect(columnAt(ltr, physical(6, 90), 7)).toBe(6);
  });

  it("counts columns from the right right to left", () => {
    expect(columnAt(rtl, physical(0), 7)).toBe(6);
    expect(columnAt(rtl, physical(2), 7)).toBe(4);
    expect(columnAt(rtl, physical(6, 90), 7)).toBe(0);
  });

  it("clamps a pointer past either edge to the first or the last column", () => {
    expect(columnAt(ltr, 0, 7)).toBe(0);
    expect(columnAt(ltr, 2000, 7)).toBe(6);
    expect(columnAt(rtl, 0, 7)).toBe(6);
    expect(columnAt(rtl, 2000, 7)).toBe(0);
  });
});

describe("gridCellAt", () => {
  const g = createSettings();

  it("picks the same time either way, and the mirrored column right to left", () => {
    const point = { clientX: physical(1), clientY: g.minutesToPx(9 * 60 + 10) };
    const there = gridCellAt(ltr, point, 7, g);
    const mirrored = gridCellAt(rtl, point, 7, g);
    expect(there.col).toBe(1);
    expect(mirrored.col).toBe(5);
    expect(mirrored.startMin).toBe(there.startMin);
  });

  it("still takes a plain DOMRect, which reads left to right", () => {
    const rect = { left: 100, top: 0, width: 700, right: 800, bottom: 0, height: 0, x: 100, y: 0 } as DOMRect;
    expect(gridCellAt(rect, { clientX: physical(1), clientY: 0 }, 7, g).col).toBe(1);
  });
});

describe("gridBox", () => {
  it("reads the canvas's direction with its box", () => {
    const page = document.createElement("div");
    page.dir = "rtl";
    const canvas = document.createElement("div");
    page.append(canvas);
    document.body.append(page);
    canvas.getBoundingClientRect = () => ({ left: 100, top: 20, width: 700 }) as DOMRect;

    expect(gridBox(canvas)).toEqual({ left: 100, top: 20, width: 700, rtl: true });
    page.dir = "ltr";
    expect(gridBox(canvas).rtl).toBe(false);
    page.remove();
  });
});
