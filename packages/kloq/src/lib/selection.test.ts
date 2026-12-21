import { describe, expect, it } from "vitest";
import { asPlacementId, type PlacedEvent } from "./calendar-types";
import {
  addToSelection,
  applySelectionClick,
  clearSelection,
  EMPTY_SELECTION,
  eventKeyOf,
  eventsInMarquee,
  extendSelection,
  isMultiSelection,
  isSelected,
  remapSelection,
  removeFromSelection,
  replaceSelection,
  retainSelection,
  selectAll,
  selectionFrom,
  selectionIndex,
  selectionOrder,
  selectionSize,
  selectOnly,
  toggleSelection,
  type MarqueeGeometry,
  type SelectionState,
} from "./selection";

/** Reading order for the fixtures below — a, b, c, d, e. */
const ORDER = ["a", "b", "c", "d", "e"];

/** Terse placement factory — only the fields order + hit testing read. */
const place = (
  id: string,
  dayIndex: number,
  startMin: number,
  endMin: number,
  extra: Partial<PlacedEvent> = {},
): PlacedEvent => ({
  id: asPlacementId(id),
  title: id,
  color: "blue",
  allDay: false,
  laneIndex: dayIndex,
  endLaneIndex: dayIndex,
  dayIndex,
  endDayIndex: dayIndex,
  startMin,
  endMin,
  segment: { i: 0, n: 1 },
  source: {
    id,
    title: id,
    color: "blue",
    start: "2026-08-07T09:00:00Z",
    end: "2026-08-07T10:00:00Z",
  },
  ...extra,
});

describe("selectionFrom / the empty state", () => {
  it("has no ids and no cursors when empty", () => {
    expect(EMPTY_SELECTION.ids).toEqual([]);
    expect(EMPTY_SELECTION.anchor).toBeNull();
    expect(EMPTY_SELECTION.lead).toBeNull();
    expect(selectionSize(EMPTY_SELECTION)).toBe(0);
  });

  it("collapses to the empty state for an empty id list", () => {
    expect(selectionFrom([])).toBe(EMPTY_SELECTION);
    expect(replaceSelection([])).toBe(EMPTY_SELECTION);
    expect(clearSelection()).toBe(EMPTY_SELECTION);
  });

  it("dedupes while preserving first-seen order", () => {
    expect(selectionFrom(["b", "a", "b", "c", "a"]).ids).toEqual(["b", "a", "c"]);
  });

  it("puts both cursors on the last id by default", () => {
    const s = selectionFrom(["a", "b", "c"]);
    expect(s.anchor).toBe("c");
    expect(s.lead).toBe("c");
  });

  it("honours supplied cursors, but only when they're still members", () => {
    const s = selectionFrom(["a", "b"], { anchor: "a", lead: "b" });
    expect([s.anchor, s.lead]).toEqual(["a", "b"]);
    const dangling = selectionFrom(["a", "b"], { anchor: "zzz", lead: "zzz" });
    expect([dangling.anchor, dangling.lead]).toEqual(["b", "b"]);
  });
});

describe("selectOnly / membership", () => {
  it("replaces everything with one id and moves both cursors", () => {
    const s = selectOnly("c");
    expect(s.ids).toEqual(["c"]);
    expect([s.anchor, s.lead]).toEqual(["c", "c"]);
  });

  it("clears on null", () => {
    expect(selectOnly(null)).toBe(EMPTY_SELECTION);
  });

  it("reports membership, size and 1-based position", () => {
    const s = selectionFrom(["a", "b", "c"]);
    expect(isSelected(s, "b")).toBe(true);
    expect(isSelected(s, "z")).toBe(false);
    expect(selectionIndex(s, "b")).toBe(2);
    expect(selectionIndex(s, "z")).toBe(0);
    expect(isMultiSelection(s)).toBe(true);
    expect(isMultiSelection(selectOnly("a"))).toBe(false);
  });
});

describe("addToSelection / removeFromSelection", () => {
  it("appends without disturbing existing order", () => {
    const s = addToSelection(selectionFrom(["a"]), ["c", "b"]);
    expect(s.ids).toEqual(["a", "c", "b"]);
    expect(s.lead).toBe("b");
  });

  it("keeps the original anchor when adding to a live selection", () => {
    const s = addToSelection(selectionFrom(["a", "b"], { anchor: "a" }), ["c"]);
    expect(s.anchor).toBe("a");
  });

  it("is a no-op for an empty add list", () => {
    const s = selectionFrom(["a"]);
    expect(addToSelection(s, [])).toBe(s);
  });

  it("drops ids and re-seats cursors that were removed", () => {
    const s = removeFromSelection(selectionFrom(["a", "b", "c"]), ["c"]);
    expect(s.ids).toEqual(["a", "b"]);
    expect(s.anchor).toBe("b");
    expect(s.lead).toBe("b");
  });

  it("returns the SAME object when nothing matched", () => {
    const s = selectionFrom(["a", "b"]);
    expect(removeFromSelection(s, ["zzz"])).toBe(s);
  });

  it("empties out when the last id goes", () => {
    expect(removeFromSelection(selectionFrom(["a"]), ["a"])).toBe(EMPTY_SELECTION);
  });
});

describe("toggleSelection — ⌘-click", () => {
  it("adds an absent id", () => {
    expect(toggleSelection(selectionFrom(["a"]), "b").ids).toEqual(["a", "b"]);
  });

  it("removes a present id", () => {
    expect(toggleSelection(selectionFrom(["a", "b"]), "a").ids).toEqual(["b"]);
  });

  it("round-trips: toggle twice is the original set", () => {
    const s = selectionFrom(["a", "b"]);
    expect(toggleSelection(toggleSelection(s, "a"), "a").ids).toEqual(["b", "a"]);
  });

  it("empties out when the only id is toggled off", () => {
    expect(toggleSelection(selectOnly("a"), "a")).toBe(EMPTY_SELECTION);
  });
});

describe("extendSelection — ⇧-click", () => {
  it("selects the inclusive run from the anchor, in reading order", () => {
    const s = extendSelection(selectOnly("b"), "d", ORDER);
    expect(s.ids).toEqual(["b", "c", "d"]);
  });

  it("extends backwards just as well", () => {
    expect(extendSelection(selectOnly("d"), "b", ORDER).ids).toEqual([
      "b",
      "c",
      "d",
    ]);
  });

  it("keeps the ANCHOR so a second ⇧-click re-extends rather than ratchets", () => {
    const first = extendSelection(selectOnly("b"), "d", ORDER);
    expect(first.anchor).toBe("b");
    const second = extendSelection(first, "c", ORDER);
    expect(second.ids).toEqual(["b", "c"]);
    expect(second.anchor).toBe("b");
    expect(second.lead).toBe("c");
  });

  it("degrades to a plain click when nothing is selected yet", () => {
    expect(extendSelection(EMPTY_SELECTION, "c", ORDER).ids).toEqual(["c"]);
  });

  it("degrades to a plain click when either end is off-screen", () => {
    const offAnchor: SelectionState = selectOnly("zzz");
    expect(extendSelection(offAnchor, "c", ORDER).ids).toEqual(["c"]);
    expect(extendSelection(selectOnly("b"), "zzz", ORDER).ids).toEqual(["zzz"]);
  });

  it("a zero-length range is just the one id", () => {
    expect(extendSelection(selectOnly("c"), "c", ORDER).ids).toEqual(["c"]);
  });
});

describe("applySelectionClick — the dispatch", () => {
  const base = selectionFrom(["b", "c"], { anchor: "b" });

  it("plain click replaces", () => {
    expect(applySelectionClick(base, "e", {}, ORDER).ids).toEqual(["e"]);
  });

  it("toggle click toggles", () => {
    expect(applySelectionClick(base, "c", { toggle: true }, ORDER).ids).toEqual([
      "b",
    ]);
  });

  it("range click extends, and beats toggle when both are held", () => {
    expect(
      applySelectionClick(base, "d", { range: true, toggle: true }, ORDER).ids,
    ).toEqual(["b", "c", "d"]);
  });
});

describe("selectAll / retainSelection", () => {
  it("⌘A takes everything visible, in order", () => {
    expect(selectAll(ORDER).ids).toEqual(ORDER);
  });

  it("prunes ids that are no longer there", () => {
    const s = retainSelection(selectionFrom(["a", "b", "c"]), new Set(["a", "c"]));
    expect(s.ids).toEqual(["a", "c"]);
  });

  it("returns the SAME object when everything survived — safe per render", () => {
    const s = selectionFrom(["a", "b"]);
    expect(retainSelection(s, ["a", "b", "zzz"])).toBe(s);
  });

  it("empties out when nothing survived", () => {
    expect(retainSelection(selectionFrom(["a"]), [])).toBe(EMPTY_SELECTION);
  });

  it("re-seats cursors onto a survivor", () => {
    const s = retainSelection(
      selectionFrom(["a", "b", "c"], { anchor: "c", lead: "c" }),
      ["a", "b"],
    );
    expect(s.anchor).toBe("b");
    expect(s.lead).toBe("b");
  });
});

describe("selectionOrder — reading order", () => {
  it("sorts by column, then start, then end, then id", () => {
    expect(
      selectionOrder([
        place("late", 1, 600, 660),
        place("early", 0, 540, 600),
        place("same-b", 0, 540, 700),
        place("same-a", 0, 540, 600),
      ]),
    ).toEqual(["early", "same-a", "same-b", "late"]);
  });

  it("puts all-day events first within their column", () => {
    expect(
      selectionOrder([
        place("timed", 2, 60, 120),
        place("banner", 2, 0, 0, { allDay: true }),
      ]),
    ).toEqual(["banner", "timed"]);
  });

  it("does not mutate its input", () => {
    const input = [place("b", 1, 0, 60), place("a", 0, 0, 60)];
    selectionOrder(input);
    expect(input.map((e) => e.id)).toEqual(["b", "a"]);
  });

  it("is total and stable for identical placements", () => {
    const ids = selectionOrder([place("z", 0, 0, 60), place("y", 0, 0, 60)]);
    expect(ids).toEqual(["y", "z"]);
  });
});

describe("eventsInMarquee", () => {
  // 7 columns × 700px wide = 100px per column; 1px per minute
  const geom: MarqueeGeometry = {
    dayCount: 7,
    width: 700,
    minutesToPx: (min) => min,
  };
  const events = [
    place("mon-am", 0, 540, 600), // x 0–100,   y 540–600
    place("tue-am", 1, 540, 600), // x 100–200, y 540–600
    place("tue-pm", 1, 780, 840), // x 100–200, y 780–840
    place("sun-pm", 6, 780, 840), // x 600–700, y 780–840
  ];

  const hit = (r: { x1: number; y1: number; x2: number; y2: number }) =>
    eventsInMarquee(r, events, geom);

  it("selects on TOUCH, not containment", () => {
    // a 1px-tall sliver through the middle of two morning blocks
    expect(hit({ x1: 50, y1: 570, x2: 150, y2: 571 }).sort()).toEqual([
      "mon-am",
      "tue-am",
    ]);
  });

  it("selects nothing for a zero-area rect", () => {
    expect(hit({ x1: 50, y1: 570, x2: 50, y2: 570 })).toEqual([]);
  });

  it("normalises a rect dragged up and to the left", () => {
    const down = hit({ x1: 50, y1: 500, x2: 150, y2: 650 });
    const up = hit({ x1: 150, y1: 650, x2: 50, y2: 500 });
    expect(up).toEqual(down);
    expect(down.sort()).toEqual(["mon-am", "tue-am"]);
  });

  it("treats edges as exclusive — flush against a block is a miss", () => {
    // right edge exactly at the column boundary, so mon-am only
    expect(hit({ x1: 0, y1: 540, x2: 100, y2: 600 })).toEqual(["mon-am"]);
    // bottom edge exactly at the block's top
    expect(hit({ x1: 0, y1: 400, x2: 700, y2: 540 })).toEqual([]);
  });

  it("catches an event in a column whose empty half was dragged through", () => {
    // the marquee only crosses the left 10px of Tuesday's column
    expect(hit({ x1: 100, y1: 560, x2: 110, y2: 580 })).toEqual(["tue-am"]);
  });

  it("spans many columns and hours at once", () => {
    expect(hit({ x1: 0, y1: 0, x2: 700, y2: 1440 }).sort()).toEqual([
      "mon-am",
      "sun-pm",
      "tue-am",
      "tue-pm",
    ]);
  });

  it("ignores all-day placements — the lane is a different surface", () => {
    const withBanner = [...events, place("banner", 0, 0, 0, { allDay: true })];
    expect(
      eventsInMarquee({ x1: 0, y1: 0, x2: 700, y2: 1440 }, withBanner, geom),
    ).not.toContain("banner");
  });

  it("survives a zero-column geometry rather than dividing by it", () => {
    expect(
      eventsInMarquee({ x1: 0, y1: 0, x2: 10, y2: 10 }, events, {
        ...geom,
        dayCount: 0,
      }),
    ).toEqual([]);
  });

  it("covers a multi-column span through its whole width", () => {
    const spanning = [place("span", 1, 540, 600, { endDayIndex: 3 })];
    expect(
      eventsInMarquee({ x1: 350, y1: 560, x2: 360, y2: 570 }, spanning, geom),
    ).toEqual(["span"]);
  });

  describe("right to left", () => {
    // the first column is the canvas's rightmost: mon-am is at x 600–700, sun-pm at x 0–100
    const mirrored: MarqueeGeometry = { ...geom, rtl: true };
    const hitRtl = (r: { x1: number; y1: number; x2: number; y2: number }) =>
      eventsInMarquee(r, events, mirrored);

    it("selects the events in the mirrored columns", () => {
      expect(hitRtl({ x1: 650, y1: 570, x2: 680, y2: 571 })).toEqual(["mon-am"]);
      expect(hitRtl({ x1: 20, y1: 790, x2: 40, y2: 800 })).toEqual(["sun-pm"]);
      // the same boxes left to right
      expect(hit({ x1: 650, y1: 570, x2: 680, y2: 571 })).toEqual([]);
      expect(hit({ x1: 20, y1: 790, x2: 40, y2: 800 })).toEqual([]);
    });

    it("touches across a column boundary as left to right does", () => {
      expect(hitRtl({ x1: 550, y1: 570, x2: 650, y2: 571 }).sort()).toEqual([
        "mon-am",
        "tue-am",
      ]);
    });

    it("keeps edges exclusive", () => {
      expect(hitRtl({ x1: 500, y1: 540, x2: 600, y2: 600 })).toEqual(["tue-am"]);
    });

    it("covers a multi-column span through its whole mirrored width", () => {
      const spanning = [place("span", 1, 540, 600, { endDayIndex: 3 })];
      // columns 1–3 lie at x 300–600
      expect(
        eventsInMarquee({ x1: 310, y1: 560, x2: 320, y2: 570 }, spanning, mirrored),
      ).toEqual(["span"]);
      expect(
        eventsInMarquee({ x1: 610, y1: 560, x2: 620, y2: 570 }, spanning, mirrored),
      ).toEqual([]);
    });
  });
});

/* ────────────────────────────────────────────────────────────────────
   Cross-midnight splitting: N placements, ONE selectable event.
   ──────────────────────────────────────────────────────────────────── */

describe("selection over split events", () => {
  /** The two halves of an 11pm–1am event on columns 0 and 1. */
  const halves = (id = "n"): PlacedEvent[] => [
    place(`${id}@0`, 0, 1380, 1440, { segment: { i: 0, n: 2 } }),
    place(`${id}@1`, 1, 0, 60, { segment: { i: 1, n: 2 } }),
  ];

  it("puts ONE entry in the reading order — one tab stop, not two", () => {
    expect(selectionOrder(halves())).toEqual(["n@0"]);
  });

  it("keeps the first VISIBLE segment, not necessarily segment 0", () => {
    // the evening half is off the left edge of the view; the morning half is
    // all there is, and it has to be reachable
    const [, tail] = halves();
    expect(selectionOrder([tail])).toEqual(["n@1"]);
  });

  it("orders a split event by the segment that is actually first", () => {
    const other = place("other", 0, 540, 600);
    expect(selectionOrder([...halves(), other])).toEqual(["other", "n@0"]);
  });

  it("⌘A selects a split event once", () => {
    const sel = selectAll(selectionOrder(halves()));
    expect(sel.ids).toEqual(["n@0"]);
    expect(selectionSize(sel)).toBe(1);
  });

  it("a marquee across midnight reports one id, not two", () => {
    const geom = { dayCount: 7, width: 700, minutesToPx: (m: number) => m };
    const hit = eventsInMarquee(
      { x1: 0, y1: 0, x2: 700, y2: 1440 },
      halves(),
      geom,
    );
    expect(hit).toEqual(["n@0"]);
  });

  it("still reports two distinct events as two", () => {
    const geom = { dayCount: 7, width: 700, minutesToPx: (m: number) => m };
    const hit = eventsInMarquee(
      { x1: 0, y1: 0, x2: 700, y2: 1440 },
      [...halves("a"), ...halves("b")],
      geom,
    );
    expect(hit).toEqual(["a@0", "b@0"]);
  });

  it("eventKeyOf collapses segments and leaves everything else alone", () => {
    const [head, tail] = halves();
    expect(eventKeyOf(head)).toBe("n");
    expect(eventKeyOf(tail)).toBe("n");
    // an unsplit event keeps its id even if it LOOKS like a segment key
    expect(eventKeyOf(place("weird@2", 0, 0, 60))).toBe("weird@2");
  });

  it("remapSelection follows an event across a re-key", () => {
    // an edit split `n` into `n@0`/`n@1`; the selection held `n`
    const sel = selectOnly("n");
    const next = remapSelection(sel, (id) => (id === "n" ? "n@0" : undefined));
    expect(next.ids).toEqual(["n@0"]);
    expect(next.anchor).toBe("n@0");
    expect(next.lead).toBe("n@0");
  });

  it("remapSelection returns the same object when nothing resolves", () => {
    const sel = selectOnly("n");
    expect(remapSelection(sel, () => undefined)).toBe(sel);
    expect(remapSelection(sel, (id) => id)).toBe(sel);
  });

  it("remapSelection dedupes when two stale ids resolve to one lead", () => {
    // both halves were somehow in the set; after the remap it is one event
    const sel = selectionFrom(["n@0", "n@1"]);
    const next = remapSelection(sel, () => "n");
    expect(next.ids).toEqual(["n"]);
  });
});
