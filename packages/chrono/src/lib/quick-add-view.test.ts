import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./quick-add";
import { highlightSegments, quickAddPreview, UNTITLED } from "./quick-add-view";

const NOW = new Date(2026, 7, 7, 10, 0); // Fri 7 Aug 2026, 10:00 local

const segmentsFor = (input: string) => {
  const r = parseQuickAdd(input, NOW);
  return highlightSegments(input, r.tokens);
};

describe("highlightSegments", () => {
  it("reproduces the input exactly when concatenated", () => {
    for (const input of [
      "lunch with sam@x.com tomorrow 1pm at Padella",
      "standup",
      "  spaced   out  friday  ",
      "all day offsite on 12 Aug",
      "1-2pm sync",
    ]) {
      expect(segmentsFor(input).map((s) => s.text).join("")).toBe(input);
    }
  });

  it("tags each understood run with its kind and leaves the rest plain", () => {
    const segs = segmentsFor("lunch with sam@x.com tomorrow 1pm at Padella");
    // everything left over is the title, plus the whitespace between tokens
    expect(
      segs
        .filter((s) => s.kind === null)
        .map((s) => s.text.trim())
        .filter(Boolean),
    ).toEqual(["lunch"]);
    const kinds = segs.filter((s) => s.kind).map((s) => s.kind);
    expect(kinds).toEqual(["attendee", "date", "time", "location"]);
  });

  it("returns one plain segment when nothing was understood", () => {
    const r = parseQuickAdd("team offsite planning", NOW);
    expect(r.confidence).toBe("none");
    expect(highlightSegments("team offsite planning", r.tokens)).toEqual([
      { text: "team offsite planning", kind: null },
    ]);
  });

  it("returns nothing for an empty input", () => {
    expect(highlightSegments("", [])).toEqual([]);
  });

  it("skips tokens that would overlap or run out of bounds", () => {
    const input = "abcdef";
    const segs = highlightSegments(input, [
      { text: "abc", start: 0, end: 3, kind: "date" },
      { text: "bc", start: 1, end: 3, kind: "time" }, // overlaps — dropped
      { text: "ef", start: 4, end: 99, kind: "time" }, // out of bounds — dropped
    ]);
    expect(segs.map((s) => s.text).join("")).toBe(input);
    expect(segs.map((s) => s.kind)).toEqual(["date", null]);
  });
});

describe("quickAddPreview", () => {
  it("previews the resolved event", () => {
    const p = quickAddPreview(
      parseQuickAdd("lunch with sam@x.com tomorrow 1pm at Padella", NOW),
      NOW,
    );
    expect(p.title).toBe("lunch");
    expect(p.when).toBe("Sat, Aug 8 · 1 PM – 1:30 PM · 30m");
    expect(p.chips).toEqual(["Padella", "sam@x.com"]);
    expect(p.confidence).toBe("full");
  });

  it("honours the caller's default duration", () => {
    const p = quickAddPreview(
      parseQuickAdd("sync tomorrow 1pm", NOW, { defaultDurationMin: 60 }),
      NOW,
    );
    expect(p.when).toContain("1 PM – 2 PM · 1h");
  });

  it("falls back to a title for an unnamed event", () => {
    expect(quickAddPreview(parseQuickAdd("tomorrow 1pm", NOW), NOW).title).toBe(
      UNTITLED,
    );
  });

  it("has no `when` for blank input", () => {
    const p = quickAddPreview(parseQuickAdd("   ", NOW), NOW);
    expect(p.when).toBeNull();
    expect(p.confidence).toBe("none");
  });

  it("describes an all-day span inclusively", () => {
    const p = quickAddPreview(parseQuickAdd("offsite all day 12 Aug", NOW), NOW);
    expect(p.when).toBe("Wed, Aug 12 · All day");
  });
});
