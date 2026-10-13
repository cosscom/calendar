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

  it("marks an ignored token and leaves applied ones unmarked", () => {
    const input = "Design sync tomorrow 3-4pm for 90 minutes";
    const r = parseQuickAdd(input, NOW);
    const segs = highlightSegments(input, r.tokens, r.ignored);
    expect(segs.map((s) => s.text).join("")).toBe(input);
    expect(segs.filter((s) => s.kind)).toEqual([
      { text: "tomorrow", kind: "date" },
      { text: "3-4pm", kind: "time" },
      { text: "for 90 minutes", kind: "duration", ignored: true },
    ]);
    expect(segs.filter((s) => s.kind && !s.ignored).every((s) => !("ignored" in s))).toBe(true);
  });

  it("leaves an ignored phrase plain when only the tokens are passed", () => {
    const input = "call mom 2pm-1pm";
    const r = parseQuickAdd(input, NOW);
    expect(highlightSegments(input, r.tokens)).toEqual([
      { text: "call mom ", kind: null },
      { text: "2pm", kind: "time" },
      { text: "-1pm", kind: null },
    ]);
    expect(highlightSegments(input, r.tokens, [])).toEqual(highlightSegments(input, r.tokens));
    expect(highlightSegments(input, r.tokens, r.ignored)).toEqual([
      { text: "call mom ", kind: null },
      { text: "2pm", kind: "time" },
      { text: "-1pm", kind: "time", ignored: true },
    ]);
  });

  it("orders ignored tokens into the input wherever they sit", () => {
    const input = "90 min sync 3-4pm";
    const r = parseQuickAdd(input, NOW);
    expect(highlightSegments(input, r.tokens, r.ignored).map((s) => [s.text, s.ignored ?? false])).toEqual([
      ["90 min", true],
      [" sync ", false],
      ["3-4pm", false],
    ]);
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

  it("highlights only what is applied when a range and a length disagree", () => {
    const input = "Design sync tomorrow 3-4pm in the Blue Room for 90 minutes";
    const r = parseQuickAdd(input, NOW);
    expect(
      highlightSegments(input, r.tokens).filter((s) => s.kind).map((s) => [s.kind, s.text]),
    ).toEqual([
      ["date", "tomorrow"],
      ["time", "3-4pm"],
      ["location", "in the Blue Room"],
    ]);
    expect(
      highlightSegments(input, r.tokens, r.ignored).filter((s) => s.ignored).map((s) => [s.kind, s.text]),
    ).toEqual([["duration", "for 90 minutes"]]);
    const p = quickAddPreview(r, NOW);
    expect(p.title).toBe("Design sync");
    expect(p.when).toBe("Sat, Aug 8 · 3 PM – 4 PM · 1h");
    expect(p.chips).toEqual(["the Blue Room"]);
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
