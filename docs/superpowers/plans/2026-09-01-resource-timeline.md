# Resource Timeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a horizontal resource timeline view to kloq — rooms, staff or machines as rows with a continuous, zoomable time axis — built on three seams extracted from the existing calendar.

**Architecture:** Three seams are extracted first (`KloqAxis` for geometry, `Lane`/`LaneAdapter` for row binding, an internal `ViewRegistry` for dispatch), leaving calendar behaviour byte-identical. The timeline is then their first consumer: a sibling projection, a sibling drag engine sharing the calendar's primitives, and a new grid component. The existing `use-drag-engine.ts` is never modified.

**Tech Stack:** React 19, TypeScript 5, Tailwind CSS v4, Vitest (unit), Playwright (e2e), Base UI primitives. Workspace package at `packages/kloq`; docs site at the repo root.

**Spec:** `docs/superpowers/specs/2026-09-01-resource-timeline-design.md`

## Global Constraints

- **The existing `packages/kloq/src/calendar/use-drag-engine.ts` is never modified.** The one exception is Task 10, which extracts the edge auto-scroll helper and re-imports it. Any other diff to that file is a plan violation.
- **Calendar behaviour must be byte-identical after P0** (Tasks 1–5). Task 2 exists to prove it.
- **`ViewRegistry` is internal.** Never exported from `packages/kloq/src/index.ts`, never documented in `content/docs/`.
- **Row heights are declared, never content-measured.** `Lane.height`, defaulting from settings.
- **The row renderer always takes a slice** (`lanes.slice(from, to)`), even in v1 where the slice is the whole array.
- **No midnight segmentation in the timeline projection.** A booking crossing midnight is one bar; `segment` is always `{ i: 0, n: 1 }`.
- **No emojis in commit messages or code comments.**
- **Deprecated aliases stay populated** for one release: `PlacedEvent.dayIndex` and `.endDayIndex`, and the `bucketByDay` export.
- Run `npm run typecheck` at the repo root before every commit; it covers both the site and the workspace package.
- Unit tests live beside their source as `<name>.test.ts`, using `describe`/`it`/`expect` from `vitest`, with terse local factory helpers at the top of the file (see `packages/kloq/src/lib/overlap.test.ts` for the house style).

---

## File Structure

**Created in `packages/kloq/src/lib/`:**
- `axis.ts` — the `KloqAxis` interface and both implementations. One responsibility: minutes ↔ px.
- `axis.test.ts`
- `lane.ts` — `Lane`, `LaneAdapter`, `byResourceId`, `bucketByLane`.
- `lane.test.ts`
- `timeline-window.ts` — `TimelineWindow`, normalisation, tick generation.
- `timeline-window.test.ts`
- `timeline-projection.ts` — `projectTimeline`.
- `timeline-projection.test.ts`
- `edge-autoscroll.ts` — the axis-parameterised ramped auto-scroll (Task 10).

**Created in `packages/kloq/src/calendar/`:**
- `view-registry.ts` — internal view-kind → renderer map.

**Created in `packages/kloq/src/timeline/`:**
- `timeline-grid.tsx` — the scrollable canvas and rows.
- `resource-gutter.tsx` — the sticky left column.
- `timeline-header.tsx` — the two-tier tick header.
- `timeline-block.tsx` — one bar.
- `timeline-row.tsx` — one lane row.
- `use-timeline-drag.ts` — the timeline's drag state machine.
- `timeline-app.tsx` — composes the above; the registry entry renders this.

**Modified:**
- `lib/calendar-config.ts` — delegates px↔time to `settings.axis`.
- `lib/placement.ts` — `laneIndex` / `endLaneIndex` plus deprecated aliases.
- `lib/projection.ts` — writes the new field names.
- `lib/overlap.ts` — `bucketByLane`, with `bucketByDay` kept as an alias.
- `lib/navigation.ts`, `lib/responsive.ts`, `lib/view.ts` — the `timeline` view kind.
- `calendar/calendar-app.tsx` — the dispatch ternary becomes a registry lookup; new props.
- `calendar/slots.ts` — four additive slot entries.
- `src/index.ts` — public exports.
- `src/registry/manifest.ts` (repo root) — the `timeline` block.
- `content/docs/**` — see Task 18.

---

### Task 1: The `KloqAxis` seam and the vertical implementation

**Files:**
- Create: `packages/kloq/src/lib/axis.ts`
- Test: `packages/kloq/src/lib/axis.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `KloqAxis` (interface), `createVerticalAxis(config: VerticalAxisConfig): KloqAxis`, `VerticalAxisConfig` = `{ hourHeight: number; dayStartMin: number; dayEndMin: number }`.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/lib/axis.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createVerticalAxis } from "./axis";

/** The default calendar geometry: 64px per hour, a full midnight-to-midnight day. */
const defaultAxis = () =>
  createVerticalAxis({ hourHeight: 64, dayStartMin: 0, dayEndMin: 1440 });

/** A clipped working day, 8am to 6pm, to prove the origin offset is applied. */
const clippedAxis = () =>
  createVerticalAxis({ hourHeight: 60, dayStartMin: 480, dayEndMin: 1080 });

describe("createVerticalAxis", () => {
  it("is oriented along y", () => {
    expect(defaultAxis().orientation).toBe("y");
  });

  it("maps minutes from the origin to px", () => {
    expect(defaultAxis().toPx(0)).toBe(0);
    expect(defaultAxis().toPx(60)).toBe(64);
    expect(defaultAxis().toPx(90)).toBe(96);
  });

  it("offsets by the window origin, so the first visible minute is 0px", () => {
    expect(clippedAxis().toPx(480)).toBe(0);
    expect(clippedAxis().toPx(540)).toBe(60);
  });

  it("converts a duration without applying the origin offset", () => {
    expect(clippedAxis().durationToPx(60)).toBe(60);
    expect(clippedAxis().durationToPx(30)).toBe(30);
  });

  it("round-trips px and minutes", () => {
    const axis = clippedAxis();
    for (const min of [480, 512, 725, 1080]) {
      expect(axis.pxToMinutes(axis.toPx(min))).toBeCloseTo(min, 10);
    }
  });

  it("round-trips px and durations", () => {
    const axis = clippedAxis();
    for (const min of [0, 15, 90, 600]) {
      expect(axis.pxToDuration(axis.durationToPx(min))).toBeCloseTo(min, 10);
    }
  });

  it("clamps to the window", () => {
    expect(clippedAxis().clamp(0)).toBe(480);
    expect(clippedAxis().clamp(9000)).toBe(1080);
    expect(clippedAxis().clamp(600)).toBe(600);
  });

  it("reports the window and its px extent", () => {
    const axis = clippedAxis();
    expect(axis.startMin).toBe(480);
    expect(axis.endMin).toBe(1080);
    expect(axis.extentPx).toBe(600);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- axis`
Expected: FAIL — cannot resolve `./axis`.

- [ ] **Step 3: Write the minimal implementation**

Create `packages/kloq/src/lib/axis.ts`:

```ts
/**
 * The geometry seam. Both the calendar's time grid and a timeline are
 * (lane, time-span) pairs; they differ only in which screen axis time runs
 * along and what instant minutes are measured from. An axis is that difference,
 * and nothing else.
 *
 * Minutes are always measured FROM THE WINDOW ORIGIN. For the calendar that
 * origin is a column's local midnight, so the numbers are the same
 * minutes-from-midnight the grid has always used.
 */

export interface KloqAxis {
  /** which screen axis time runs along */
  readonly orientation: "x" | "y";
  /** minutes from the window origin, to px along the axis */
  toPx(min: number): number;
  /** px along the axis, back to minutes from the window origin */
  pxToMinutes(px: number): number;
  /** a DURATION in minutes to a px length; no origin offset */
  durationToPx(min: number): number;
  /** a px LENGTH back to a duration in minutes; no origin offset */
  pxToDuration(px: number): number;
  /** hold a minute inside the window */
  clamp(min: number): number;
  /** first minute of the window */
  readonly startMin: number;
  /** last minute of the window */
  readonly endMin: number;
  /** total px the window occupies */
  readonly extentPx: number;
}

export interface VerticalAxisConfig {
  /** px per hour */
  hourHeight: number;
  /** the top of the canvas, in absolute minutes from midnight */
  dayStartMin: number;
  /** the bottom of the canvas, in absolute minutes from midnight */
  dayEndMin: number;
}

/**
 * The calendar's axis: time runs down, the origin is local midnight, and the
 * window is the (possibly clipped) day. Arithmetic here is deliberately
 * identical to what `createSettings` computed inline before the extraction.
 */
export function createVerticalAxis({
  hourHeight,
  dayStartMin,
  dayEndMin,
}: VerticalAxisConfig): KloqAxis {
  const perMin = hourHeight / 60;
  return {
    orientation: "y",
    toPx: (min) => (min - dayStartMin) * perMin,
    pxToMinutes: (px) => px / perMin + dayStartMin,
    durationToPx: (min) => min * perMin,
    pxToDuration: (px) => px / perMin,
    clamp: (min) => Math.max(dayStartMin, Math.min(dayEndMin, min)),
    startMin: dayStartMin,
    endMin: dayEndMin,
    extentPx: (dayEndMin - dayStartMin) * perMin,
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- axis`
Expected: PASS, 8 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/axis.ts packages/kloq/src/lib/axis.test.ts
git commit -m "feat(kloq): extract KloqAxis geometry seam with the vertical implementation"
```

---

### Task 2: Delegate `KloqSettings` geometry to the axis

This task changes shipping code. Its test is a characterisation test written **first**, pinning the current numbers so the delegation is provably behaviour-preserving.

**Files:**
- Create: `packages/kloq/src/lib/calendar-config.axis.test.ts`
- Modify: `packages/kloq/src/lib/calendar-config.ts` (the `KloqSettings` interface and the `createSettings` return object)

**Interfaces:**
- Consumes: `createVerticalAxis`, `KloqAxis` from Task 1.
- Produces: `KloqSettings.axis: KloqAxis`. `minutesToPx`, `pxToMinutes`, `durationToPx`, `pxToDuration` and `clampMinutes` remain on `KloqSettings` with unchanged signatures and become delegates.

- [ ] **Step 1: Write the failing characterisation test**

Create `packages/kloq/src/lib/calendar-config.axis.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createSettings } from "./calendar-config";

/**
 * These numbers were produced by the pre-extraction implementation. They are
 * the contract: the axis refactor must not move a single pixel.
 */
describe("settings geometry is unchanged by the axis extraction", () => {
  it("keeps default-geometry values", () => {
    const g = createSettings();
    expect(g.minutesToPx(0)).toBe(0);
    expect(g.minutesToPx(60)).toBe(64);
    expect(g.minutesToPx(1440)).toBe(1536);
    expect(g.durationToPx(30)).toBe(32);
    expect(g.pxToMinutes(64)).toBe(60);
    expect(g.pxToDuration(32)).toBe(30);
    expect(g.clampMinutes(-10)).toBe(0);
    expect(g.clampMinutes(9999)).toBe(1440);
    expect(g.canvasHeight).toBe(1536);
  });

  it("keeps clipped-day values, where the origin offset matters", () => {
    const g = createSettings({ dayStartHour: 8, dayEndHour: 18, hourHeight: 60 });
    expect(g.minutesToPx(480)).toBe(0);
    expect(g.minutesToPx(540)).toBe(60);
    expect(g.durationToPx(60)).toBe(60);
    expect(g.pxToMinutes(0)).toBe(480);
    expect(g.clampMinutes(0)).toBe(480);
    expect(g.clampMinutes(9999)).toBe(1080);
    expect(g.canvasHeight).toBe(600);
  });

  it("exposes an axis whose numbers agree with the delegating methods", () => {
    const g = createSettings({ dayStartHour: 8, dayEndHour: 18, hourHeight: 60 });
    expect(g.axis.orientation).toBe("y");
    expect(g.axis.toPx(540)).toBe(g.minutesToPx(540));
    expect(g.axis.durationToPx(45)).toBe(g.durationToPx(45));
    expect(g.axis.pxToMinutes(120)).toBe(g.pxToMinutes(120));
    expect(g.axis.pxToDuration(120)).toBe(g.pxToDuration(120));
    expect(g.axis.clamp(0)).toBe(g.clampMinutes(0));
    expect(g.axis.extentPx).toBe(g.canvasHeight);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- calendar-config.axis`
Expected: the first two cases PASS (they describe current behaviour); the third FAILS with `g.axis` undefined.

- [ ] **Step 3: Add the axis to the settings interface**

In `packages/kloq/src/lib/calendar-config.ts`, add the import at the top of the import block:

```ts
import { createVerticalAxis, type KloqAxis } from "./axis";
```

Then in `interface KloqSettings`, immediately above the `minutesToPx` declaration, add:

```ts
  /**
   * The geometry seam. `minutesToPx` and its siblings below are delegates to
   * this; a view that runs time along x supplies its own axis instead.
   */
  readonly axis: KloqAxis;
```

- [ ] **Step 4: Delegate the five methods**

In `createSettings`, replace the five inline arrow functions in the returned object:

```ts
    minutesToPx: (min) => (min - dayStartMin) * perMin,
    durationToPx: (min) => min * perMin,
    pxToMinutes: (px) => px / perMin + dayStartMin,
    pxToDuration: (px) => px / perMin,
    clampMinutes: (min) => Math.max(dayStartMin, Math.min(dayEndMin, min)),
```

with delegates to an axis built just above the `return`. Insert this immediately before `return {`:

```ts
  const axis = createVerticalAxis({ hourHeight, dayStartMin, dayEndMin });
```

and in the returned object use:

```ts
    axis,
    minutesToPx: (min) => axis.toPx(min),
    durationToPx: (min) => axis.durationToPx(min),
    pxToMinutes: (px) => axis.pxToMinutes(px),
    pxToDuration: (px) => axis.pxToDuration(px),
    clampMinutes: (min) => axis.clamp(min),
```

Leave `canvasHeight: dayMinutes * perMin` exactly as it is — the test asserts it equals `axis.extentPx`, which proves the two agree without coupling them.

- [ ] **Step 5: Run the whole package test suite**

Run: `npm run test -w kloq`
Expected: PASS, including every pre-existing test. Any failure here means the delegation changed behaviour — fix the delegation, never the old test.

- [ ] **Step 6: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/calendar-config.ts packages/kloq/src/lib/calendar-config.axis.test.ts
git commit -m "refactor(kloq): delegate settings geometry to KloqAxis"
```

---

### Task 3: The `Lane` seam

**Files:**
- Create: `packages/kloq/src/lib/lane.ts`
- Test: `packages/kloq/src/lib/lane.test.ts`

**Interfaces:**
- Consumes: `CalEvent`, `CalEventPatch` from `./event-types`.
- Produces: `Lane`, `LaneAdapter`, `byResourceId(field?: string): LaneAdapter`, `laneIndexOf(adapter, lanes, event): number`, `bucketByLane<T extends { laneIndex: number }>(events, laneCount): T[][]`.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/lib/lane.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { bucketByLane, byResourceId, laneIndexOf, type Lane } from "./lane";
import type { CalEvent } from "./event-types";

/** Three rooms, in display order. */
const LANES: Lane[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
  { id: "room-c", label: "Room C" },
];

/** Terse event factory — only the fields the adapter reads. */
const ev = (id: string, extra: Record<string, unknown> = {}): CalEvent =>
  ({
    id,
    title: id,
    start: "2026-09-01T09:00:00",
    end: "2026-09-01T10:00:00",
    allDay: false,
    ...extra,
  }) as CalEvent;

describe("byResourceId", () => {
  it("reads the default resourceId field", () => {
    expect(byResourceId().laneOf(ev("e1", { resourceId: "room-b" }))).toBe("room-b");
  });

  it("reads a custom field", () => {
    const adapter = byResourceId("staffId");
    expect(adapter.laneOf(ev("e1", { staffId: "sam" }))).toBe("sam");
  });

  it("returns an empty list when the field is missing, which hides the event", () => {
    expect(byResourceId().laneOf(ev("e1"))).toEqual([]);
  });

  it("produces the patch a cross-row drop needs", () => {
    expect(byResourceId().assign(ev("e1"), "room-c")).toEqual({ resourceId: "room-c" });
    expect(byResourceId("staffId").assign(ev("e1"), "sam")).toEqual({ staffId: "sam" });
  });
});

describe("laneIndexOf", () => {
  const adapter = byResourceId();

  it("resolves an id to its display position", () => {
    expect(laneIndexOf(adapter, LANES, ev("e1", { resourceId: "room-c" }))).toBe(2);
  });

  it("returns -1 for a lane the host did not list", () => {
    expect(laneIndexOf(adapter, LANES, ev("e1", { resourceId: "room-z" }))).toBe(-1);
  });

  it("returns -1 when the event has no lane", () => {
    expect(laneIndexOf(adapter, LANES, ev("e1"))).toBe(-1);
  });

  it("collapses an array result to its first known lane", () => {
    const multi = {
      laneOf: () => ["room-z", "room-b"],
      assign: () => ({}),
    };
    expect(laneIndexOf(multi, LANES, ev("e1"))).toBe(1);
  });
});

describe("bucketByLane", () => {
  it("keeps one bucket per lane, preserving order", () => {
    const rows = bucketByLane(
      [
        { id: "a", laneIndex: 0 },
        { id: "b", laneIndex: 2 },
        { id: "c", laneIndex: 0 },
      ],
      3,
    );
    expect(rows.map((r) => r.map((e) => e.id))).toEqual([["a", "c"], [], ["b"]]);
  });

  it("drops out-of-range lanes rather than clamping them", () => {
    const rows = bucketByLane([{ id: "a", laneIndex: 7 }], 3);
    expect(rows).toEqual([[], [], []]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- lane`
Expected: FAIL — cannot resolve `./lane`.

- [ ] **Step 3: Write the minimal implementation**

Create `packages/kloq/src/lib/lane.ts`:

```ts
/**
 * The row-binding seam. A row is whatever the host says it is: a room, a
 * person, a machine, a status, a customer. Nothing is added to `CalEvent` —
 * the host supplies the reader and its inverse instead.
 */

import type { CalEvent, CalEventPatch } from "./event-types";

export interface Lane {
  id: string;
  label: string;
  /** an optional second line, such as "Floor 2 · 8 seats" */
  sublabel?: string;
  /**
   * Row height in px. Declared, never measured from content: a known height is
   * what lets a windowing layer be added later without a rewrite. Omit and the
   * settings default applies.
   */
  height?: number;
  /** reserved for grouping; ignored in v1 */
  parentId?: string;
  /** arbitrary host data, handed back to the row slot untouched */
  data?: unknown;
}

export interface LaneAdapter {
  /** Which lane(s) this event occupies. An empty result hides it. */
  laneOf(event: CalEvent): string | readonly string[];
  /** The patch that moves `event` onto `laneId` — the inverse a drop needs. */
  assign(event: CalEvent, laneId: string): CalEventPatch;
}

/**
 * The common case in one line: the lane id lives in a field on the event.
 * `byResourceId()` reads `resourceId`; pass a name for anything else.
 */
export function byResourceId(field: string = "resourceId"): LaneAdapter {
  return {
    laneOf: (event) => {
      const value = (event as unknown as Record<string, unknown>)[field];
      return typeof value === "string" && value !== "" ? value : [];
    },
    assign: (_event, laneId) => ({ [field]: laneId }) as CalEventPatch,
  };
}

/**
 * An event's row position, or -1 when it has no lane or names one the host did
 * not list. An array result collapses to its first entry that IS listed;
 * rendering an event on several rows at once is a non-goal for now.
 */
export function laneIndexOf(
  adapter: LaneAdapter,
  lanes: readonly Lane[],
  event: CalEvent,
): number {
  const result = adapter.laneOf(event);
  const ids = typeof result === "string" ? [result] : result;
  for (const id of ids) {
    const i = lanes.findIndex((lane) => lane.id === id);
    if (i !== -1) return i;
  }
  return -1;
}

/**
 * Split placements into one bucket per row, preserving order. Out-of-range
 * `laneIndex` values are dropped, not clamped — the same contract the
 * calendar's column bucketing has always had.
 */
export function bucketByLane<T extends { laneIndex: number }>(
  events: readonly T[],
  laneCount: number,
): T[][] {
  const buckets: T[][] = Array.from({ length: Math.max(0, laneCount) }, () => []);
  for (const e of events) {
    const bucket = buckets[e.laneIndex];
    if (bucket) bucket.push(e);
  }
  return buckets;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- lane`
Expected: PASS, 10 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/lane.ts packages/kloq/src/lib/lane.test.ts
git commit -m "feat(kloq): add the Lane row-binding seam"
```

---

### Task 4: Rename `dayIndex` to `laneIndex` with populated aliases

**Files:**
- Modify: `packages/kloq/src/lib/placement.ts` (the `PlacedEvent` interface)
- Modify: `packages/kloq/src/lib/projection.ts` (both `placed` object literals)
- Modify: `packages/kloq/src/lib/overlap.ts` (`bucketByDay` becomes a re-export of `bucketByLane`)
- Test: `packages/kloq/src/lib/placement-alias.test.ts`

**Interfaces:**
- Consumes: `bucketByLane` from Task 3.
- Produces: `PlacedEvent.laneIndex` and `.endLaneIndex` as the canonical names; `.dayIndex` and `.endDayIndex` as populated deprecated aliases carrying identical values.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/lib/placement-alias.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { projectEvents } from "./projection";
import type { CalEvent } from "./event-types";

const days = [new Date(2026, 8, 1), new Date(2026, 8, 2), new Date(2026, 8, 3)];

const events: CalEvent[] = [
  {
    id: "timed",
    title: "Timed",
    start: "2026-09-02T09:00:00",
    end: "2026-09-02T10:00:00",
  } as CalEvent,
  {
    id: "span",
    title: "Span",
    start: "2026-09-01",
    end: "2026-09-03",
    allDay: true,
  } as CalEvent,
];

describe("placement lane naming", () => {
  const { timed, allDay } = projectEvents(events, { days, dayCount: 3 });

  it("exposes the canonical lane names", () => {
    expect(timed[0].laneIndex).toBe(1);
    expect(timed[0].endLaneIndex).toBe(1);
    expect(allDay[0].laneIndex).toBe(0);
    expect(allDay[0].endLaneIndex).toBe(1);
  });

  it("keeps the deprecated day aliases populated with identical values", () => {
    for (const p of [...timed, ...allDay]) {
      expect(p.dayIndex).toBe(p.laneIndex);
      expect(p.endDayIndex).toBe(p.endLaneIndex);
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- placement-alias`
Expected: FAIL — `laneIndex` does not exist on `PlacedEvent`.

- [ ] **Step 3: Add the canonical names to `PlacedEvent`**

In `packages/kloq/src/lib/placement.ts`, replace these two members of `PlacedEvent`:

```ts
  /** visible column, not a canonical weekday */
  dayIndex: number;
  /** inclusive last column; `=== dayIndex` for a timed event */
  endDayIndex: number;
```

with:

```ts
  /** the row this placement sits on: a visible column in the calendar, a resource in a timeline */
  laneIndex: number;
  /** inclusive last row; `=== laneIndex` for a timed event and for every timeline bar */
  endLaneIndex: number;
  /** @deprecated use `laneIndex`. Populated with the same value; removed next release. */
  dayIndex: number;
  /** @deprecated use `endLaneIndex`. Populated with the same value; removed next release. */
  endDayIndex: number;
```

- [ ] **Step 4: Populate both names in the projection**

In `packages/kloq/src/lib/projection.ts` there are two `const placed: PlacedOccurrence = {` literals. In the all-day one, replace:

```ts
        dayIndex: lo,
        endDayIndex: hiExclusive - 1,
```

with:

```ts
        laneIndex: lo,
        endLaneIndex: hiExclusive - 1,
        dayIndex: lo,
        endDayIndex: hiExclusive - 1,
```

In the timed one, replace:

```ts
          dayIndex: col,
          endDayIndex: col,
```

with:

```ts
          laneIndex: col,
          endLaneIndex: col,
          dayIndex: col,
          endDayIndex: col,
```

- [ ] **Step 5: Point `bucketByDay` at `bucketByLane`**

In `packages/kloq/src/lib/overlap.ts`, delete the `bucketByDay` function body and replace it with an alias, keeping the export name so no call site changes:

```ts
import { bucketByLane } from "./lane";

/**
 * @deprecated use `bucketByLane`. Kept so existing call sites and any host code
 * reading the old name keep working for one release.
 */
export const bucketByDay = <T extends { laneIndex: number }>(
  events: readonly T[],
  dayCount: number,
): T[][] => bucketByLane(events, dayCount);
```

- [ ] **Step 6: Run the whole package suite**

Run: `npm run test -w kloq`
Expected: PASS. `overlap.test.ts` exercises `bucketByDay` with objects carrying `dayIndex`; update those fixtures to `laneIndex` — that is a fixture change, not a behaviour change, and the assertions stay identical.

- [ ] **Step 7: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/placement.ts packages/kloq/src/lib/projection.ts packages/kloq/src/lib/overlap.ts packages/kloq/src/lib/overlap.test.ts packages/kloq/src/lib/placement-alias.test.ts
git commit -m "refactor(kloq): rename placement dayIndex to laneIndex, keeping aliases"
```

---

### Task 5: The internal `ViewRegistry`

**Files:**
- Create: `packages/kloq/src/calendar/view-registry.ts`
- Modify: `packages/kloq/src/calendar/calendar-app.tsx` (the dispatch ternary at the `YearView` / `MonthView` / `AgendaView` / `WeekGrid` chain, and the capability reads near `isTimeGrid` and `isYear`)
- Test: `packages/kloq/src/calendar/view-registry.test.ts`

**Interfaces:**
- Consumes: `KloqViewKind` from `../lib/view`.
- Produces: `ViewCapabilities` = `{ timeGrid: boolean; ssr: boolean; projects: "day-columns" | "range" | "lanes" }`, `VIEW_CAPABILITIES: Record<KloqViewKind, ViewCapabilities>`, `capabilitiesOf(kind: KloqViewKind): ViewCapabilities`.

Capability data only in this task. The render map is added in Task 9, once there is a second view family to put in it — adding a map with one entry now would be scaffolding without a consumer.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/calendar/view-registry.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { capabilitiesOf, VIEW_CAPABILITIES } from "./view-registry";
import { isTimeGridView } from "../lib/view";

const KINDS = ["day", "days", "week", "month", "agenda", "year"] as const;

describe("view capabilities", () => {
  it("covers every view kind", () => {
    for (const kind of KINDS) expect(VIEW_CAPABILITIES[kind]).toBeDefined();
  });

  it("agrees with isTimeGridView, which it replaces", () => {
    for (const kind of KINDS) {
      expect(capabilitiesOf(kind).timeGrid).toBe(isTimeGridView(kind));
    }
  });

  it("marks year as the range-projecting view", () => {
    expect(capabilitiesOf("year").projects).toBe("range");
    expect(capabilitiesOf("week").projects).toBe("day-columns");
  });

  it("falls back to a safe non-grid shape for an unknown kind", () => {
    const caps = capabilitiesOf("nonsense" as never);
    expect(caps.timeGrid).toBe(false);
    expect(caps.projects).toBe("day-columns");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- view-registry`
Expected: FAIL — cannot resolve `./view-registry`.

- [ ] **Step 3: Write the minimal implementation**

Create `packages/kloq/src/calendar/view-registry.ts`:

```ts
/**
 * INTERNAL. The dispatch seam: what a view kind needs, in data, so the app
 * shell stops asking `view.kind === ...` in a dozen places.
 *
 * This is deliberately NOT public API. It is not exported from the package
 * index and it is not documented. kloq promises that nothing changes under
 * you, and a view contract designed before a second view family exists is not
 * a promise worth making. Revisit once the timeline has shipped.
 */

import type { KloqViewKind } from "../lib/view";

export interface ViewCapabilities {
  /** does this view own a scrollable time canvas the drag engine drives? */
  timeGrid: boolean;
  /** can it render meaningfully on the server, before the client zone is known? */
  ssr: boolean;
  /** which projection feeds it */
  projects: "day-columns" | "range" | "lanes";
}

const GRID: ViewCapabilities = { timeGrid: true, ssr: true, projects: "day-columns" };
const LIST: ViewCapabilities = { timeGrid: false, ssr: true, projects: "day-columns" };

export const VIEW_CAPABILITIES: Record<KloqViewKind, ViewCapabilities> = {
  day: GRID,
  days: GRID,
  week: GRID,
  month: LIST,
  agenda: LIST,
  year: { timeGrid: false, ssr: true, projects: "range" },
};

/** Capabilities for a kind, with a safe non-grid fallback for anything unknown. */
export function capabilitiesOf(kind: KloqViewKind): ViewCapabilities {
  return VIEW_CAPABILITIES[kind] ?? LIST;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- view-registry`
Expected: PASS, 4 tests.

- [ ] **Step 5: Read capabilities in the app shell**

In `packages/kloq/src/calendar/calendar-app.tsx`, add to the imports:

```ts
import { capabilitiesOf } from "./view-registry";
```

Replace the line reading:

```ts
  const isTimeGrid = isTimeGridView(view.kind);
```

with:

```ts
  const caps = capabilitiesOf(view.kind);
  const isTimeGrid = caps.timeGrid;
```

and replace:

```ts
  const isYear = view.kind === "year";
```

with:

```ts
  const isYear = caps.projects === "range";
```

Leave the render ternary alone in this task — it becomes a map lookup in Task 9, when there is a second family to dispatch to. Remove the now-unused `isTimeGridView` import from this file only; `lib/view.ts` keeps exporting it, since `use-view-navigation.ts` and `lib/responsive.ts` still call it.

- [ ] **Step 6: Run the whole package suite**

Run: `npm run test -w kloq`
Expected: PASS. The app renders identically; only the source of two booleans changed.

- [ ] **Step 7: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/calendar/view-registry.ts packages/kloq/src/calendar/view-registry.test.ts packages/kloq/src/calendar/calendar-app.tsx
git commit -m "refactor(kloq): read view capabilities from an internal registry"
```

---

### Task 6: `TimelineWindow`, the horizontal axis and tick generation

**Files:**
- Create: `packages/kloq/src/lib/timeline-window.ts`
- Test: `packages/kloq/src/lib/timeline-window.test.ts`

**Interfaces:**
- Consumes: `KloqAxis` from Task 1.
- Produces: `TimelineWindow` = `{ start: Date; end: Date; slotMinutes: number; pxPerSlot: number }`, `resolveWindow(w: Partial<TimelineWindow>): TimelineWindow`, `createHorizontalAxis(w: TimelineWindow): KloqAxis`, `Tick` = `{ min: number; label: string; major: boolean }`, `ticksOf(w: TimelineWindow, locale?: string): Tick[]`.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/lib/timeline-window.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createHorizontalAxis, resolveWindow, ticksOf } from "./timeline-window";

/** One working day, half-hour slots, 40px each — the room-booking shape. */
const dayWindow = () =>
  resolveWindow({
    start: new Date(2026, 8, 1, 8, 0),
    end: new Date(2026, 8, 1, 18, 0),
    slotMinutes: 30,
    pxPerSlot: 40,
  });

/** A fortnight of day slots — the roster shape. */
const rosterWindow = () =>
  resolveWindow({
    start: new Date(2026, 8, 1),
    end: new Date(2026, 8, 15),
    slotMinutes: 1440,
    pxPerSlot: 120,
  });

describe("resolveWindow", () => {
  it("rejects a backwards range by giving it one slot of width", () => {
    const w = resolveWindow({
      start: new Date(2026, 8, 2),
      end: new Date(2026, 8, 1),
      slotMinutes: 60,
      pxPerSlot: 40,
    });
    expect(w.end.getTime()).toBeGreaterThan(w.start.getTime());
  });

  it("clamps a nonsense slot size rather than throwing", () => {
    const w = resolveWindow({ slotMinutes: 0, pxPerSlot: -5 });
    expect(w.slotMinutes).toBeGreaterThan(0);
    expect(w.pxPerSlot).toBeGreaterThan(0);
  });
});

describe("createHorizontalAxis", () => {
  it("is oriented along x and starts at zero", () => {
    const axis = createHorizontalAxis(dayWindow());
    expect(axis.orientation).toBe("x");
    expect(axis.startMin).toBe(0);
    expect(axis.toPx(0)).toBe(0);
  });

  it("measures minutes from the window start, not from midnight", () => {
    const axis = createHorizontalAxis(dayWindow());
    // 09:00 is 60 minutes into a window that opens at 08:00, and 30 min is 40px
    expect(axis.toPx(60)).toBe(80);
  });

  it("spans the whole window in extentPx", () => {
    const axis = createHorizontalAxis(dayWindow());
    expect(axis.endMin).toBe(600);
    expect(axis.extentPx).toBe(800);
  });

  it("round-trips px and minutes", () => {
    const axis = createHorizontalAxis(rosterWindow());
    for (const min of [0, 1440, 5000, 20160]) {
      expect(axis.pxToMinutes(axis.toPx(min))).toBeCloseTo(min, 10);
    }
  });

  it("clamps to the window", () => {
    const axis = createHorizontalAxis(dayWindow());
    expect(axis.clamp(-100)).toBe(0);
    expect(axis.clamp(99999)).toBe(600);
  });
});

describe("ticksOf", () => {
  it("emits one tick per slot", () => {
    expect(ticksOf(dayWindow())).toHaveLength(20);
  });

  it("marks the hour boundaries major on a sub-hour window", () => {
    const ticks = ticksOf(dayWindow());
    expect(ticks[0].major).toBe(true);
    expect(ticks[1].major).toBe(false);
    expect(ticks[2].major).toBe(true);
  });

  it("marks day boundaries major on a day-slot window", () => {
    const ticks = ticksOf(rosterWindow());
    expect(ticks).toHaveLength(14);
    expect(ticks.every((t) => t.major)).toBe(true);
  });

  it("labels every tick", () => {
    for (const tick of ticksOf(dayWindow())) expect(tick.label).not.toBe("");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- timeline-window`
Expected: FAIL — cannot resolve `./timeline-window`.

- [ ] **Step 3: Write the minimal implementation**

Create `packages/kloq/src/lib/timeline-window.ts`:

```ts
/**
 * The timeline's visible span. One continuous window rather than a day: 30-min
 * slots across a working day for room booking, day slots across a fortnight for
 * a roster, and later week slots across a quarter for a Gantt. The only thing
 * that changes between them is the divisor.
 */

import { createVerticalAxis, type KloqAxis } from "./axis";

export interface TimelineWindow {
  start: Date;
  end: Date;
  /** the snap and tick unit, in minutes */
  slotMinutes: number;
  /** px per slot, before zoom */
  pxPerSlot: number;
}

const MS_PER_MIN = 60_000;

export const DEFAULT_WINDOW: TimelineWindow = {
  start: new Date(new Date().setHours(8, 0, 0, 0)),
  end: new Date(new Date().setHours(18, 0, 0, 0)),
  slotMinutes: 30,
  pxPerSlot: 40,
};

const num = (v: number | undefined, fallback: number, lo: number, hi: number) =>
  v === undefined || !Number.isFinite(v)
    ? fallback
    : Math.min(hi, Math.max(lo, v));

/**
 * Validate and normalise. Junk is clamped, never thrown on, matching how
 * `createSettings` treats a bad config: a backwards range becomes one slot
 * wide rather than an error.
 */
export function resolveWindow(w: Partial<TimelineWindow> = {}): TimelineWindow {
  const slotMinutes = num(w.slotMinutes, DEFAULT_WINDOW.slotMinutes, 1, 43_200);
  const pxPerSlot = num(w.pxPerSlot, DEFAULT_WINDOW.pxPerSlot, 1, 2_000);
  const start = w.start ?? DEFAULT_WINDOW.start;
  const proposed = w.end ?? DEFAULT_WINDOW.end;
  const end =
    proposed.getTime() > start.getTime()
      ? proposed
      : new Date(start.getTime() + slotMinutes * MS_PER_MIN);
  return { start, end, slotMinutes, pxPerSlot };
}

/** Minutes from the window's start to an instant. Negative before it. */
export const minutesFromStart = (w: TimelineWindow, at: Date | number): number =>
  ((typeof at === "number" ? at : at.getTime()) - w.start.getTime()) / MS_PER_MIN;

/** The instant a minute offset names. */
export const instantAtMinute = (w: TimelineWindow, min: number): Date =>
  new Date(w.start.getTime() + min * MS_PER_MIN);

/**
 * The timeline's axis: time runs across, and the origin is the window start —
 * so minute 0 is the left edge, not midnight.
 *
 * The arithmetic is identical to the vertical axis with a zero origin, so it
 * reuses that implementation rather than restating it, and overrides only the
 * orientation.
 */
export function createHorizontalAxis(w: TimelineWindow): KloqAxis {
  const totalMin = minutesFromStart(w, w.end);
  const perHour = (w.pxPerSlot / w.slotMinutes) * 60;
  const base = createVerticalAxis({
    hourHeight: perHour,
    dayStartMin: 0,
    dayEndMin: totalMin,
  });
  return { ...base, orientation: "x" };
}

export interface Tick {
  /** minutes from the window start */
  min: number;
  label: string;
  /** does this tick get the heavier rule and the upper-tier label? */
  major: boolean;
}

/**
 * One tick per slot. "Major" is the next unit up: hour boundaries on a
 * sub-hour window, day boundaries on a sub-day one, and every tick on a window
 * whose slot is already a day or larger.
 */
export function ticksOf(w: TimelineWindow, locale?: string): Tick[] {
  const total = minutesFromStart(w, w.end);
  const count = Math.ceil(total / w.slotMinutes);
  const majorEvery = w.slotMinutes < 60 ? 60 : w.slotMinutes < 1440 ? 1440 : w.slotMinutes;
  const l = locale ?? "en-US";
  const ticks: Tick[] = [];
  for (let i = 0; i < count; i += 1) {
    const min = i * w.slotMinutes;
    const at = instantAtMinute(w, min);
    const absolute = at.getHours() * 60 + at.getMinutes();
    const major =
      majorEvery >= 1440
        ? absolute === 0 || w.slotMinutes >= 1440
        : absolute % majorEvery === 0;
    ticks.push({
      min,
      major,
      label:
        w.slotMinutes >= 1440
          ? at.toLocaleDateString(l, { weekday: "short", day: "numeric" })
          : at.toLocaleTimeString(l, { hour: "numeric", minute: "2-digit" }),
    });
  }
  return ticks;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- timeline-window`
Expected: PASS, 11 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/timeline-window.ts packages/kloq/src/lib/timeline-window.test.ts
git commit -m "feat(kloq): add TimelineWindow, the horizontal axis and tick generation"
```

---

### Task 7: `projectTimeline`

**Files:**
- Create: `packages/kloq/src/lib/timeline-projection.ts`
- Test: `packages/kloq/src/lib/timeline-projection.test.ts`

**Interfaces:**
- Consumes: `Lane`, `LaneAdapter`, `laneIndexOf` (Task 3); `TimelineWindow`, `minutesFromStart` (Task 6); `PlacedOccurrence` from `./projection`; `eventWindow`, `mayOverlapWindow`, `seriesMayOverlapWindow` from `./event-window`; `getRecurrenceEngine`, `occurrenceKey` from `./recurrence`.
- Produces: `projectTimeline(events, lanes, window, adapter, opts?): TimelineProjection` where `TimelineProjection` = `{ all: PlacedOccurrence[] }`.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/lib/timeline-projection.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { projectTimeline } from "./timeline-projection";
import { byResourceId, type Lane } from "./lane";
import { resolveWindow } from "./timeline-window";
import type { CalEvent } from "./event-types";

const LANES: Lane[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
];

/** 1 Sept 2026, 08:00 to 18:00, half-hour slots. */
const WINDOW = resolveWindow({
  start: new Date(2026, 8, 1, 8, 0),
  end: new Date(2026, 8, 1, 18, 0),
  slotMinutes: 30,
  pxPerSlot: 40,
});

const ev = (
  id: string,
  start: string,
  end: string,
  resourceId?: string,
): CalEvent => ({ id, title: id, start, end, resourceId }) as unknown as CalEvent;

const project = (events: CalEvent[], window = WINDOW) =>
  projectTimeline(events, LANES, window, byResourceId(), { expand: false });

describe("projectTimeline", () => {
  it("places an event on its lane, in minutes from the window start", () => {
    const { all } = project([
      ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00", "room-b"),
    ]);
    expect(all).toHaveLength(1);
    expect(all[0].laneIndex).toBe(1);
    expect(all[0].startMin).toBe(60);
    expect(all[0].endMin).toBe(120);
  });

  it("keeps endLaneIndex equal to laneIndex — a bar lives on one row", () => {
    const { all } = project([
      ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00", "room-a"),
    ]);
    expect(all[0].endLaneIndex).toBe(all[0].laneIndex);
  });

  it("drops an event whose lane the host did not list", () => {
    expect(
      project([ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00", "room-z")]).all,
    ).toHaveLength(0);
  });

  it("drops an event with no lane at all", () => {
    expect(
      project([ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00")]).all,
    ).toHaveLength(0);
  });

  it("clips an event that starts before the window", () => {
    const { all } = project([
      ev("e1", "2026-09-01T07:00:00", "2026-09-01T09:00:00", "room-a"),
    ]);
    expect(all[0].startMin).toBe(0);
    expect(all[0].endMin).toBe(60);
  });

  it("clips an event that ends after the window", () => {
    const { all } = project([
      ev("e1", "2026-09-01T17:00:00", "2026-09-01T20:00:00", "room-a"),
    ]);
    expect(all[0].startMin).toBe(540);
    expect(all[0].endMin).toBe(600);
  });

  it("drops an event entirely outside the window", () => {
    expect(
      project([ev("e1", "2026-09-01T19:00:00", "2026-09-01T20:00:00", "room-a")]).all,
    ).toHaveLength(0);
  });

  it("does NOT segment across midnight — a crossing booking is one bar", () => {
    const overnight = resolveWindow({
      start: new Date(2026, 8, 1, 0, 0),
      end: new Date(2026, 8, 3, 0, 0),
      slotMinutes: 60,
      pxPerSlot: 20,
    });
    const { all } = project(
      [ev("e1", "2026-09-01T22:00:00", "2026-09-02T06:00:00", "room-a")],
      overnight,
    );
    expect(all).toHaveLength(1);
    expect(all[0].segment).toEqual({ i: 0, n: 1 });
    expect(all[0].endMin - all[0].startMin).toBe(480);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- timeline-projection`
Expected: FAIL — cannot resolve `./timeline-projection`.

- [ ] **Step 3: Write the minimal implementation**

Create `packages/kloq/src/lib/timeline-projection.ts`:

```ts
/**
 * The instant → (lane, span) projection for a timeline. A sibling of
 * `projectEvents`, sharing its prefilters and recurrence expansion.
 *
 * Two deliberate differences from the calendar's projection:
 *  - lanes resolve through the host's adapter, not from the column's date;
 *  - there is NO midnight segmentation. A booking that crosses midnight is one
 *    continuous bar, so `segment` is always `{ i: 0, n: 1 }`.
 */

import {
  asPlacementId,
  DEFAULT_EVENT_COLOR,
  parseInstant,
  type CalEvent,
} from "./calendar-types";
import { laneIndexOf, type Lane, type LaneAdapter } from "./lane";
import { minutesFromStart, type TimelineWindow } from "./timeline-window";
import type { PlacedOccurrence } from "./projection";
import {
  getRecurrenceEngine,
  occurrenceKey,
  type ExpandRecurrenceFn,
  type Occurrence,
} from "./recurrence";
import {
  eventWindow,
  mayOverlapWindow,
  seriesMayOverlapWindow,
} from "./event-window";

export interface TimelineProjection {
  /** a STABLE array; the engine reads it every rAF */
  all: PlacedOccurrence[];
}

export interface TimelineBounds {
  /** Recurrence expansion: omit for the registered engine, `false` to place every master once. */
  expand?: ExpandRecurrenceFn | false;
}

export function projectTimeline(
  events: readonly CalEvent[],
  lanes: readonly Lane[],
  window: TimelineWindow,
  adapter: LaneAdapter,
  bounds: TimelineBounds = {},
): TimelineProjection {
  const all: PlacedOccurrence[] = [];
  if (!lanes.length) return { all };

  const totalMin = minutesFromStart(window, window.end);
  const expand = bounds.expand ?? getRecurrenceEngine();
  const range = { start: window.start, end: window.end };

  const place = (
    e: CalEvent,
    start: string,
    end: string,
    occurrence?: Occurrence,
    truncated?: boolean,
  ) => {
    const laneIndex = laneIndexOf(adapter, lanes, e);
    if (laneIndex === -1) return;

    const startMs = parseInstant(start);
    const endMs = parseInstant(end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return;

    const rawStart = minutesFromStart(window, startMs);
    const rawEnd = Math.max(rawStart, minutesFromStart(window, endMs));
    // half-open: an event ending exactly at the left edge is outside
    if (rawEnd <= 0 || rawStart >= totalMin) return;

    const startMin = Math.max(0, rawStart);
    const endMin = Math.min(totalMin, rawEnd);

    all.push({
      ...e,
      id: occurrence ? occurrenceKey(e.id, occurrence.start) : asPlacementId(e.id),
      color: e.color ?? DEFAULT_EVENT_COLOR,
      start,
      end,
      allDay: e.allDay ?? false,
      laneIndex,
      endLaneIndex: laneIndex,
      dayIndex: laneIndex,
      endDayIndex: laneIndex,
      startMin,
      endMin,
      segment: { i: 0, n: 1 },
      source: e,
      occurrence,
      truncated,
    });
  };

  const visible = eventWindow(window.start, window.end);

  for (const e of events) {
    if (!e.rrule || expand === false) {
      if (!mayOverlapWindow(e, visible)) continue;
      place(e, e.start, e.end);
      continue;
    }
    if (!seriesMayOverlapWindow(e.rrule, e.start, visible)) continue;
    const { occurrences, truncated } = expand(e, range);
    for (const occ of occurrences) place(e, occ.start, occ.end, occ, truncated);
  }
  return { all };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- timeline-projection`
Expected: PASS, 8 tests. If `eventWindow`'s string-compare prefilter rejects the overnight case, widen the window passed to it by one day on each side, exactly as `projectEvents` does with its `range`.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/timeline-projection.ts packages/kloq/src/lib/timeline-projection.test.ts
git commit -m "feat(kloq): add projectTimeline, the lane and span projection"
```

---

### Task 8: Sub-row stacking with declared heights

**Files:**
- Create: `packages/kloq/src/lib/timeline-layout.ts`
- Test: `packages/kloq/src/lib/timeline-layout.test.ts`

**Interfaces:**
- Consumes: `layoutDay` from `./overlap`; `bucketByLane`, `Lane` from `./lane`.
- Produces: `SubRowLayout` = `{ row: number; rows: number; hidden: boolean }`, `layoutLane(events, maxRows): Map<string, SubRowLayout>`, `maxSubRows(lane, defaultHeight, barHeight): number`, `overflowCount(layout): number`.

This is the task that resolves the spec's height-versus-stacking tension.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/lib/timeline-layout.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { layoutLane, maxSubRows, overflowCount } from "./timeline-layout";

const ev = (id: string, startMin: number, endMin: number) => ({ id, startMin, endMin });

describe("layoutLane", () => {
  it("puts non-overlapping bars on one sub-row", () => {
    const out = layoutLane([ev("a", 0, 60), ev("b", 60, 120)], 3);
    expect(out.get("a")!.row).toBe(0);
    expect(out.get("b")!.row).toBe(0);
    expect(out.get("a")!.rows).toBe(1);
  });

  it("stacks overlapping bars onto separate sub-rows", () => {
    const out = layoutLane([ev("a", 0, 90), ev("b", 60, 120)], 3);
    expect(out.get("a")!.row).toBe(0);
    expect(out.get("b")!.row).toBe(1);
    expect(out.get("b")!.rows).toBe(2);
  });

  it("hides bars past the declared cap rather than growing the row", () => {
    const out = layoutLane(
      [ev("a", 0, 90), ev("b", 10, 90), ev("c", 20, 90), ev("d", 30, 90)],
      2,
    );
    expect(out.get("a")!.hidden).toBe(false);
    expect(out.get("b")!.hidden).toBe(false);
    expect(out.get("c")!.hidden).toBe(true);
    expect(out.get("d")!.hidden).toBe(true);
  });

  it("counts what it hid, for the overflow affordance", () => {
    const out = layoutLane(
      [ev("a", 0, 90), ev("b", 10, 90), ev("c", 20, 90)],
      2,
    );
    expect(overflowCount(out)).toBe(1);
  });

  it("never reports more rows than the cap", () => {
    const out = layoutLane([ev("a", 0, 90), ev("b", 10, 90), ev("c", 20, 90)], 2);
    for (const l of out.values()) expect(l.rows).toBeLessThanOrEqual(2);
  });
});

describe("maxSubRows", () => {
  it("divides the declared height by the bar height", () => {
    expect(maxSubRows({ id: "a", label: "A", height: 72 }, 48, 24)).toBe(3);
  });

  it("falls back to the settings default when a lane declares none", () => {
    expect(maxSubRows({ id: "a", label: "A" }, 48, 24)).toBe(2);
  });

  it("always allows at least one sub-row", () => {
    expect(maxSubRows({ id: "a", label: "A", height: 4 }, 48, 24)).toBe(1);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- timeline-layout`
Expected: FAIL — cannot resolve `./timeline-layout`.

- [ ] **Step 3: Write the minimal implementation**

Create `packages/kloq/src/lib/timeline-layout.ts`:

```ts
/**
 * Sub-row stacking inside one lane.
 *
 * A declared row height and unbounded stacking pull against each other: a fixed
 * height cannot grow to fit however many bookings happen to overlap. This
 * resolves it the way the all-day lane already does — the height fixes a cap,
 * and anything past the cap collapses into a "+N more" affordance instead of
 * expanding the row. Heights therefore stay known before layout runs, which is
 * what keeps a windowing layer an addition rather than a rewrite.
 */

import { layoutDay, type OverlapInput } from "./overlap";
import type { Lane } from "./lane";

export interface SubRowLayout {
  /** sub-row index within the lane */
  row: number;
  /** how many sub-rows the lane actually draws, never above the cap */
  rows: number;
  /** past the cap: not drawn, counted into the overflow affordance instead */
  hidden: boolean;
}

/**
 * Greedy first-fit packing, reusing the calendar's cluster layout unchanged —
 * a bar's sub-row within a lane is the same problem as an event's column
 * within a day.
 */
export function layoutLane(
  events: readonly OverlapInput[],
  maxRows: number,
): Map<string, SubRowLayout> {
  const cap = Math.max(1, Math.floor(maxRows));
  const packed = layoutDay(events);
  const out = new Map<string, SubRowLayout>();
  let drawn = 0;
  for (const { col } of packed.values()) {
    if (col < cap) drawn = Math.max(drawn, col + 1);
  }
  for (const [id, { col }] of packed) {
    out.set(id, { row: col, rows: Math.max(1, drawn), hidden: col >= cap });
  }
  return out;
}

/** How many bars fit in a lane, from its declared height. Always at least one. */
export function maxSubRows(
  lane: Lane,
  defaultHeight: number,
  barHeight: number,
): number {
  const height = lane.height ?? defaultHeight;
  return Math.max(1, Math.floor(height / Math.max(1, barHeight)));
}

/** How many bars the cap hid — the N in "+N more". */
export function overflowCount(layout: Map<string, SubRowLayout>): number {
  let n = 0;
  for (const l of layout.values()) if (l.hidden) n += 1;
  return n;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- timeline-layout`
Expected: PASS, 8 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/timeline-layout.ts packages/kloq/src/lib/timeline-layout.test.ts
git commit -m "feat(kloq): add sub-row stacking bounded by declared lane heights"
```

---

### Task 9: Static timeline rendering

**Files:**
- Create: `packages/kloq/src/timeline/timeline-header.tsx`
- Create: `packages/kloq/src/timeline/resource-gutter.tsx`
- Create: `packages/kloq/src/timeline/timeline-block.tsx`
- Create: `packages/kloq/src/timeline/timeline-row.tsx`
- Create: `packages/kloq/src/timeline/timeline-grid.tsx`
- Test: `packages/kloq/src/timeline/timeline-grid.test.tsx`

**Interfaces:**
- Consumes: `ticksOf`, `createHorizontalAxis`, `TimelineWindow` (Task 6); `projectTimeline` (Task 7); `layoutLane`, `maxSubRows`, `overflowCount` (Task 8); `bucketByLane`, `Lane` (Task 3).
- Produces: `TimelineGrid` with props `{ lanes: readonly Lane[]; from: number; to: number; events: PlacedOccurrence[]; window: TimelineWindow; rowHeight: number; barHeight: number; canvasRef; registerNode; onCanvasPointerDown?; onEventPointerDown?; selectedId: string | null }`.

Note the `from`/`to` props: the grid renders `lanes.slice(from, to)` from the first commit, so windowing later needs no signature change. v1 callers pass `0` and `lanes.length`.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/timeline/timeline-grid.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TimelineGrid } from "./timeline-grid";
import { resolveWindow } from "../lib/timeline-window";
import { projectTimeline } from "../lib/timeline-projection";
import { byResourceId, type Lane } from "../lib/lane";
import type { CalEvent } from "../lib/event-types";
import { createRef } from "react";

const LANES: Lane[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
  { id: "room-c", label: "Room C" },
];

const WINDOW = resolveWindow({
  start: new Date(2026, 8, 1, 8, 0),
  end: new Date(2026, 8, 1, 18, 0),
  slotMinutes: 30,
  pxPerSlot: 40,
});

const EVENTS = [
  {
    id: "e1",
    title: "Standup",
    start: "2026-09-01T09:00:00",
    end: "2026-09-01T09:30:00",
    resourceId: "room-b",
  },
] as unknown as CalEvent[];

const renderGrid = (from = 0, to = LANES.length) => {
  const { all } = projectTimeline(EVENTS, LANES, WINDOW, byResourceId(), {
    expand: false,
  });
  return render(
    <TimelineGrid
      lanes={LANES}
      from={from}
      to={to}
      events={all}
      window={WINDOW}
      rowHeight={48}
      barHeight={24}
      canvasRef={createRef()}
      registerNode={() => {}}
      selectedId={null}
    />,
  );
};

describe("TimelineGrid", () => {
  it("renders one row per lane in the slice", () => {
    renderGrid();
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("renders only the requested slice, so windowing needs no new props", () => {
    renderGrid(1, 3);
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.queryByText("Room A")).toBeNull();
  });

  it("labels each row with its lane", () => {
    renderGrid();
    expect(screen.getByText("Room B")).toBeTruthy();
  });

  it("places a bar on its lane, positioned by the axis", () => {
    renderGrid();
    const bar = screen.getByText("Standup").closest("[data-cal-event]") as HTMLElement;
    // 09:00 is 60 min into the window; 30 min is 40px, so 60 min is 80px
    expect(bar.style.left).toBe("80px");
    expect(bar.style.width).toBe("40px");
  });

  it("marks bars with data-cal-event so the engine can find them", () => {
    renderGrid();
    expect(document.querySelectorAll("[data-cal-event]")).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- timeline-grid`
Expected: FAIL — cannot resolve `./timeline-grid`.

- [ ] **Step 3: Write the tick header**

Create `packages/kloq/src/timeline/timeline-header.tsx`:

```tsx
"use client";

/** timeline-header — the two-tier tick strip above the rows. */

import { useMemo } from "react";
import { createHorizontalAxis, ticksOf, type TimelineWindow } from "../lib/timeline-window";
import { cn } from "../lib/utils";

export interface TimelineHeaderProps {
  window: TimelineWindow;
  locale?: string;
  /** px width of the sticky resource gutter, so the ticks line up with the canvas */
  gutterWidth: number;
}

export function TimelineHeader({ window, locale, gutterWidth }: TimelineHeaderProps) {
  const axis = useMemo(() => createHorizontalAxis(window), [window]);
  const ticks = useMemo(() => ticksOf(window, locale), [window, locale]);

  return (
    <div className="flex border-b border-border" data-slot="timeline-header">
      <div style={{ width: gutterWidth, flex: "0 0 auto" }} />
      <div className="relative" style={{ width: axis.extentPx, height: 32 }}>
        {ticks.map((tick) => (
          <div
            key={tick.min}
            className={cn(
              "absolute top-0 h-full border-l text-[11px] tabular-nums",
              tick.major
                ? "border-border text-foreground/70"
                : "border-border/40 text-foreground/40",
            )}
            style={{ left: axis.toPx(tick.min) }}
          >
            {tick.major ? <span className="pl-1">{tick.label}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Write the resource gutter**

Create `packages/kloq/src/timeline/resource-gutter.tsx`:

```tsx
"use client";

/** resource-gutter — the sticky left column naming each row. */

import type { Lane } from "../lib/lane";

export interface ResourceGutterProps {
  lane: Lane;
  height: number;
  width: number;
}

export function ResourceGutter({ lane, height, width }: ResourceGutterProps) {
  return (
    <div
      className="sticky left-0 z-10 flex flex-col justify-center border-r border-b border-border bg-background px-3"
      style={{ width, height, flex: "0 0 auto" }}
      data-slot="resource-gutter"
    >
      <span className="truncate text-sm font-medium">{lane.label}</span>
      {lane.sublabel ? (
        <span className="truncate text-xs text-foreground/50">{lane.sublabel}</span>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 5: Write the bar**

Create `packages/kloq/src/timeline/timeline-block.tsx`:

```tsx
"use client";

/**
 * timeline-block — one bar.
 *
 * Engine contract, mirroring the calendar's EventBlock: the root carries
 * `data-cal-event={id}`, registers its node, forwards pointerdown, exposes a
 * `[data-slot="event-time"]` node for live label updates during a drag, and
 * carries `[data-resize-edge]` zones straddling each edge.
 */

import type React from "react";
import type { PlacedEvent } from "../lib/calendar-types";
import { cn } from "../lib/utils";

export interface TimelineBlockProps {
  event: PlacedEvent;
  left: number;
  width: number;
  top: number;
  height: number;
  selected: boolean;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
}

export function TimelineBlock({
  event,
  left,
  width,
  top,
  height,
  selected,
  registerNode,
  onPointerDown,
}: TimelineBlockProps) {
  return (
    <div
      ref={(node) => registerNode(event.id, node)}
      data-cal-event={event.id}
      role="button"
      tabIndex={-1}
      aria-selected={selected}
      onPointerDown={(e) => onPointerDown?.(e, event)}
      className={cn(
        "absolute overflow-hidden rounded-md border px-2 text-xs leading-none",
        "flex items-center gap-1 select-none",
        selected ? "ring-2 ring-primary" : null,
      )}
      style={{ left, width, top, height }}
    >
      <span
        data-resize-edge="start"
        className="absolute inset-y-0 left-0 w-2 cursor-ew-resize"
      />
      <span className="truncate font-medium">{event.title}</span>
      <span data-slot="event-time" className="sr-only" />
      <span
        data-resize-edge="end"
        className="absolute inset-y-0 right-0 w-2 cursor-ew-resize"
      />
    </div>
  );
}
```

- [ ] **Step 6: Write the row**

Create `packages/kloq/src/timeline/timeline-row.tsx`:

```tsx
"use client";

/** timeline-row — one lane's strip of canvas, with its bars stacked into sub-rows. */

import { useMemo } from "react";
import type React from "react";
import type { KloqAxis } from "../lib/axis";
import type { Lane } from "../lib/lane";
import { layoutLane, maxSubRows, overflowCount } from "../lib/timeline-layout";
import type { PlacedOccurrence } from "../lib/projection";
import { TimelineBlock } from "./timeline-block";

export interface TimelineRowProps {
  lane: Lane;
  events: PlacedOccurrence[];
  axis: KloqAxis;
  rowHeight: number;
  barHeight: number;
  selectedId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onEventPointerDown?: (
    e: React.PointerEvent<HTMLElement>,
    event: PlacedOccurrence,
  ) => void;
}

export function TimelineRow({
  lane,
  events,
  axis,
  rowHeight,
  barHeight,
  selectedId,
  registerNode,
  onEventPointerDown,
}: TimelineRowProps) {
  const height = lane.height ?? rowHeight;
  const cap = maxSubRows(lane, rowHeight, barHeight);
  const layout = useMemo(() => layoutLane(events, cap), [events, cap]);
  const hidden = overflowCount(layout);

  return (
    <div
      className="relative border-b border-border"
      style={{ width: axis.extentPx, height }}
      data-slot="timeline-row"
      data-lane={lane.id}
    >
      {events.map((event) => {
        const slot = layout.get(event.id);
        if (!slot || slot.hidden) return null;
        return (
          <TimelineBlock
            key={event.id}
            event={event}
            left={axis.toPx(event.startMin)}
            width={Math.max(2, axis.durationToPx(event.endMin - event.startMin))}
            top={slot.row * barHeight}
            height={barHeight - 2}
            selected={event.id === selectedId}
            registerNode={registerNode}
            onPointerDown={onEventPointerDown}
          />
        );
      })}
      {hidden > 0 ? (
        <span className="absolute right-1 bottom-1 text-[11px] text-foreground/50">
          +{hidden} more
        </span>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 7: Write the grid**

Create `packages/kloq/src/timeline/timeline-grid.tsx`:

```tsx
"use client";

/**
 * timeline-grid — the scrollable canvas: a sticky resource gutter beside one
 * row per lane.
 *
 * `from`/`to` slice the lanes from the very first commit. v1 always passes the
 * whole array, but the signature is what lets a windowing layer be added later
 * without touching any caller.
 */

import { useMemo } from "react";
import type React from "react";
import { createHorizontalAxis, type TimelineWindow } from "../lib/timeline-window";
import { bucketByLane, type Lane } from "../lib/lane";
import type { PlacedOccurrence } from "../lib/projection";
import { ResourceGutter } from "./resource-gutter";
import { TimelineRow } from "./timeline-row";

const GUTTER_WIDTH = 160;

export interface TimelineGridProps {
  lanes: readonly Lane[];
  /** first lane to render, inclusive */
  from: number;
  /** last lane to render, exclusive */
  to: number;
  events: PlacedOccurrence[];
  window: TimelineWindow;
  rowHeight: number;
  barHeight: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onCanvasPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onEventPointerDown?: (
    e: React.PointerEvent<HTMLElement>,
    event: PlacedOccurrence,
  ) => void;
  selectedId: string | null;
}

export function TimelineGrid({
  lanes,
  from,
  to,
  events,
  window,
  rowHeight,
  barHeight,
  canvasRef,
  registerNode,
  onCanvasPointerDown,
  onEventPointerDown,
  selectedId,
}: TimelineGridProps) {
  const axis = useMemo(() => createHorizontalAxis(window), [window]);
  const buckets = useMemo(
    () => bucketByLane(events, lanes.length),
    [events, lanes.length],
  );
  const slice = lanes.slice(from, to);

  return (
    <div
      ref={canvasRef}
      role="grid"
      className="relative flex flex-col"
      onPointerDown={onCanvasPointerDown}
      data-slot="timeline-canvas"
    >
      {slice.map((lane, i) => (
        <div key={lane.id} role="row" className="flex">
          <ResourceGutter
            lane={lane}
            height={lane.height ?? rowHeight}
            width={GUTTER_WIDTH}
          />
          <TimelineRow
            lane={lane}
            events={buckets[from + i] ?? []}
            axis={axis}
            rowHeight={rowHeight}
            barHeight={barHeight}
            selectedId={selectedId}
            registerNode={registerNode}
            onEventPointerDown={onEventPointerDown}
          />
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `npm run test -w kloq -- timeline-grid`
Expected: PASS, 5 tests. If `@testing-library/react` is not yet a dev dependency of the workspace package, add it — `calendar-app.test.tsx` and `use-selection.test.tsx` already render components, so check how they import it and follow that.

- [ ] **Step 9: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/timeline/
git commit -m "feat(kloq): render the timeline grid, gutter, header and bars"
```

---

### Task 10: Extract axis-parameterised edge auto-scroll

This is the one sanctioned modification to `use-drag-engine.ts`: the ramped auto-scroll moves out to a shared module and is re-imported, with behaviour pinned by tests written first.

**Files:**
- Create: `packages/kloq/src/lib/edge-autoscroll.ts`
- Test: `packages/kloq/src/lib/edge-autoscroll.test.ts`
- Modify: `packages/kloq/src/calendar/use-drag-engine.ts` (the auto-scroll block near the `scroll.getBoundingClientRect()` call)

**Interfaces:**
- Produces: `edgeVelocity(opts: { pointer: number; near: number; far: number; zone: number; max: number }): number`, `autoScrollDelta(rect: DOMRect, pointer: { x: number; y: number }, axis: "x" | "y", zone: number, max: number): number`.

- [ ] **Step 1: Read the current implementation**

Run: `sed -n '200,240p' packages/kloq/src/calendar/use-drag-engine.ts`

Copy the exact ramp arithmetic. The tests below assert the shape of a linear ramp from zero at the zone's inner edge to `max` at the boundary; **if the shipped code ramps differently, change the tests to match the shipped code, not the other way round.** This task must not alter calendar feel.

- [ ] **Step 2: Write the failing test**

Create `packages/kloq/src/lib/edge-autoscroll.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { autoScrollDelta, edgeVelocity } from "./edge-autoscroll";

describe("edgeVelocity", () => {
  it("is zero well inside the container", () => {
    expect(edgeVelocity({ pointer: 300, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
  });

  it("ramps negative approaching the near edge", () => {
    expect(edgeVelocity({ pointer: 20, near: 0, far: 600, zone: 40, max: 12 })).toBe(-6);
    expect(edgeVelocity({ pointer: 0, near: 0, far: 600, zone: 40, max: 12 })).toBe(-12);
  });

  it("ramps positive approaching the far edge", () => {
    expect(edgeVelocity({ pointer: 580, near: 0, far: 600, zone: 40, max: 12 })).toBe(6);
    expect(edgeVelocity({ pointer: 600, near: 0, far: 600, zone: 40, max: 12 })).toBe(12);
  });

  it("saturates at max beyond the boundary", () => {
    expect(edgeVelocity({ pointer: -200, near: 0, far: 600, zone: 40, max: 12 })).toBe(-12);
    expect(edgeVelocity({ pointer: 900, near: 0, far: 600, zone: 40, max: 12 })).toBe(12);
  });
});

describe("autoScrollDelta", () => {
  const rect = { left: 100, right: 700, top: 0, bottom: 600 } as DOMRect;

  it("reads the x edges for a horizontal axis", () => {
    expect(autoScrollDelta(rect, { x: 120, y: 300 }, "x", 40, 12)).toBe(-6);
  });

  it("reads the y edges for a vertical axis", () => {
    expect(autoScrollDelta(rect, { x: 400, y: 20 }, "y", 40, 12)).toBe(-6);
  });

  it("is zero at the centre on both axes", () => {
    expect(autoScrollDelta(rect, { x: 400, y: 300 }, "x", 40, 12)).toBe(0);
    expect(autoScrollDelta(rect, { x: 400, y: 300 }, "y", 40, 12)).toBe(0);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npm run test -w kloq -- edge-autoscroll`
Expected: FAIL — cannot resolve `./edge-autoscroll`.

- [ ] **Step 4: Write the implementation**

Create `packages/kloq/src/lib/edge-autoscroll.ts`:

```ts
/**
 * Ramped edge auto-scroll, extracted from the calendar's drag engine so both
 * engines can use it, on either axis. The ramp is linear from zero at the
 * zone's inner edge to `max` at the boundary, then saturates.
 *
 * The arithmetic is the calendar's, unchanged. Nothing here may alter how the
 * calendar feels.
 */

export interface EdgeVelocityOptions {
  /** pointer position along the axis, in client px */
  pointer: number;
  /** the container's low edge along the axis */
  near: number;
  /** the container's high edge along the axis */
  far: number;
  /** how deep the trigger zone reaches, in px */
  zone: number;
  /** px per frame at the boundary */
  max: number;
}

export function edgeVelocity({ pointer, near, far, zone, max }: EdgeVelocityOptions): number {
  if (pointer < near + zone) {
    const depth = Math.min(1, (near + zone - pointer) / zone);
    return -depth * max;
  }
  if (pointer > far - zone) {
    const depth = Math.min(1, (pointer - (far - zone)) / zone);
    return depth * max;
  }
  return 0;
}

/** The same ramp, reading whichever pair of edges the axis names. */
export function autoScrollDelta(
  rect: DOMRect,
  pointer: { x: number; y: number },
  axis: "x" | "y",
  zone: number,
  max: number,
): number {
  return axis === "x"
    ? edgeVelocity({ pointer: pointer.x, near: rect.left, far: rect.right, zone, max })
    : edgeVelocity({ pointer: pointer.y, near: rect.top, far: rect.bottom, zone, max });
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm run test -w kloq -- edge-autoscroll`
Expected: PASS, 7 tests.

- [ ] **Step 6: Re-point the calendar engine at the shared helper**

In `use-drag-engine.ts`, add the import and replace the inline ramp arithmetic with a call to `autoScrollDelta(..., "y", ...)`, keeping the same zone and max constants the file already uses. Change nothing else in the file.

- [ ] **Step 7: Verify the calendar is unaffected**

Run: `npm run test -w kloq`
Run: `npm run test:e2e`
Expected: PASS. Any e2e drag failure means the ramp changed — revert and match the shipped arithmetic exactly.

- [ ] **Step 8: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/edge-autoscroll.ts packages/kloq/src/lib/edge-autoscroll.test.ts packages/kloq/src/calendar/use-drag-engine.ts
git commit -m "refactor(kloq): extract ramped edge auto-scroll for both axes"
```

---

### Task 11: The timeline drag engine — create

**Files:**
- Create: `packages/kloq/src/timeline/use-timeline-drag.ts`
- Test: `packages/kloq/src/timeline/use-timeline-drag.test.ts`

**Interfaces:**
- Consumes: `createHorizontalAxis`, `instantAtMinute`, `TimelineWindow` (Task 6); `autoScrollDelta` (Task 10); `snapMinutes` from `../lib/calendar-types`; `publish` from `../lib/craft-bus`; `beginLongPress` from `../lib/long-press`; `Lane`, `LaneAdapter` (Task 3).
- Produces: `useTimelineDrag(opts): { onCanvasPointerDown, onEventPointerDown, draftRef }` and the pure helper `createDraft(opts: { anchorMin: number; pointerMin: number; snap: number; minDuration: number }): { startMin: number; endMin: number }`.

The pure helpers carry the tests. The rAF loop and DOM writes follow the calendar engine's laws: `setPointerCapture`, one state machine, one rAF loop, transforms written straight to DOM nodes so React sees nothing until drop, and every frame published to `craft-bus`.

- [ ] **Step 1: Write the failing test**

Create `packages/kloq/src/timeline/use-timeline-drag.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createDraft } from "./use-timeline-drag";

const draft = (anchorMin: number, pointerMin: number) =>
  createDraft({ anchorMin, pointerMin, snap: 15, minDuration: 15 });

describe("createDraft", () => {
  it("grows forward from the anchor", () => {
    expect(draft(60, 120)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("inverts cleanly when dragged backwards", () => {
    expect(draft(120, 60)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("snaps both edges to the step", () => {
    expect(draft(63, 118)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("holds a minimum duration when the pointer has barely moved", () => {
    expect(draft(60, 62)).toEqual({ startMin: 60, endMin: 75 });
  });

  it("holds the minimum duration on an inverted near-zero drag", () => {
    expect(draft(60, 58)).toEqual({ startMin: 45, endMin: 60 });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- use-timeline-drag`
Expected: FAIL — cannot resolve `./use-timeline-drag`.

- [ ] **Step 3: Write the pure helper and the create gesture**

Create `packages/kloq/src/timeline/use-timeline-drag.ts` with `createDraft` implemented as:

```ts
export interface CreateDraftOptions {
  /** where the gesture started, in minutes from the window origin */
  anchorMin: number;
  /** where the pointer is now */
  pointerMin: number;
  /** snap step in minutes */
  snap: number;
  /** the shortest draft a gesture may produce */
  minDuration: number;
}

/**
 * The create gesture's span. Both edges snap; dragging backwards inverts
 * cleanly rather than collapsing; a barely-moved pointer still yields a
 * minimum-length draft on the side the pointer is heading.
 */
export function createDraft({
  anchorMin,
  pointerMin,
  snap,
  minDuration,
}: CreateDraftOptions): { startMin: number; endMin: number } {
  const step = (m: number) => Math.round(m / snap) * snap;
  const a = step(anchorMin);
  const b = step(pointerMin);
  if (b > a) return { startMin: a, endMin: Math.max(b, a + minDuration) };
  if (b < a) return { startMin: Math.min(b, a - minDuration), endMin: a };
  return pointerMin < anchorMin
    ? { startMin: a - minDuration, endMin: a }
    : { startMin: a, endMin: a + minDuration };
}
```

Then add the hook around it, following `use-drag-engine.ts`'s structure: a `useRef` state object, `pointerdown` capturing the pointer and recording the anchor from `axis.pxToMinutes(clientX - canvasRect.left)`, a single rAF loop writing `style.left` and `style.width` on `draftRef.current`, a `publish` call per frame, and commit on `pointerup` via the store, converting minutes back to instants with `instantAtMinute`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- use-timeline-drag`
Expected: PASS, 5 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/timeline/use-timeline-drag.ts packages/kloq/src/timeline/use-timeline-drag.test.ts
git commit -m "feat(kloq): add the timeline drag engine with the create gesture"
```

---

### Task 12: Move, including cross-row assignment

**Files:**
- Modify: `packages/kloq/src/timeline/use-timeline-drag.ts`
- Modify: `packages/kloq/src/timeline/use-timeline-drag.test.ts`

**Interfaces:**
- Produces: `moveTarget(opts: { grabOffsetMin: number; pointerMin: number; duration: number; snap: number; windowEndMin: number }): { startMin: number; endMin: number }` and `laneFromY(y: number, rect: DOMRect, laneTops: readonly number[]): number`.

- [ ] **Step 1: Write the failing tests**

Append to `packages/kloq/src/timeline/use-timeline-drag.test.ts`:

```ts
import { laneFromY, moveTarget } from "./use-timeline-drag";

describe("moveTarget", () => {
  const move = (pointerMin: number) =>
    moveTarget({
      grabOffsetMin: 20,
      pointerMin,
      duration: 60,
      snap: 15,
      windowEndMin: 600,
    });

  it("keeps the grabbed point welded under the pointer", () => {
    expect(move(200)).toEqual({ startMin: 180, endMin: 240 });
  });

  it("snaps the start, preserving the duration exactly", () => {
    const out = move(208);
    expect(out.endMin - out.startMin).toBe(60);
    expect(out.startMin % 15).toBe(0);
  });

  it("refuses to run off the left edge", () => {
    expect(move(0)).toEqual({ startMin: 0, endMin: 60 });
  });

  it("refuses to run off the right edge", () => {
    expect(move(9999)).toEqual({ startMin: 540, endMin: 600 });
  });
});

describe("laneFromY", () => {
  // three 48px rows starting at y=0
  const tops = [0, 48, 96];
  const rect = { top: 0, bottom: 144 } as DOMRect;

  it("finds the row under the pointer", () => {
    expect(laneFromY(10, rect, tops)).toBe(0);
    expect(laneFromY(60, rect, tops)).toBe(1);
    expect(laneFromY(100, rect, tops)).toBe(2);
  });

  it("clamps above the first row and below the last", () => {
    expect(laneFromY(-50, rect, tops)).toBe(0);
    expect(laneFromY(9999, rect, tops)).toBe(2);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w kloq -- use-timeline-drag`
Expected: FAIL — `moveTarget` and `laneFromY` are not exported.

- [ ] **Step 3: Write the implementation**

Add to `use-timeline-drag.ts`:

```ts
export interface MoveTargetOptions {
  /** how far into the bar the pointer grabbed it, in minutes */
  grabOffsetMin: number;
  pointerMin: number;
  /** the bar's length, preserved exactly across the move */
  duration: number;
  snap: number;
  /** the window's last minute */
  windowEndMin: number;
}

/**
 * A move preserves duration exactly and welds the grabbed point under the
 * pointer; only the start snaps, and the whole bar is held inside the window.
 */
export function moveTarget({
  grabOffsetMin,
  pointerMin,
  duration,
  snap,
  windowEndMin,
}: MoveTargetOptions): { startMin: number; endMin: number } {
  const raw = pointerMin - grabOffsetMin;
  const snapped = Math.round(raw / snap) * snap;
  const startMin = Math.max(0, Math.min(windowEndMin - duration, snapped));
  return { startMin, endMin: startMin + duration };
}

/** The row under a pointer, clamped to the ends rather than reporting -1. */
export function laneFromY(
  y: number,
  rect: DOMRect,
  laneTops: readonly number[],
): number {
  const local = y - rect.top;
  let index = 0;
  for (let i = 0; i < laneTops.length; i += 1) {
    if (local >= laneTops[i]) index = i;
  }
  return Math.max(0, Math.min(laneTops.length - 1, index));
}
```

Then in the hook's move branch: track `targetLane` via `laneFromY`, write the bar's `style.top` to the target row's offset each frame, and on drop, if the target lane differs from the origin, merge `adapter.assign(event.source, lanes[targetLane].id)` into the patch sent to the store alongside the new start and end.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w kloq -- use-timeline-drag`
Expected: PASS, 11 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/timeline/use-timeline-drag.ts packages/kloq/src/timeline/use-timeline-drag.test.ts
git commit -m "feat(kloq): add timeline move with cross-row assignment"
```

---

### Task 13: Resize, and constraint refusal

**Files:**
- Modify: `packages/kloq/src/timeline/use-timeline-drag.ts`
- Modify: `packages/kloq/src/timeline/use-timeline-drag.test.ts`

**Interfaces:**
- Consumes: `slotAllowed` from `../lib/constraints`; `instantAtMinute` (Task 6).
- Produces: `resizeTarget(opts: { edge: "start" | "end"; fixedMin: number; pointerMin: number; snap: number; minDuration: number }): { startMin: number; endMin: number }` and `slotForGesture(window, startMin, endMin): { start: Date; end: Date; allDay: false }`.

- [ ] **Step 1: Write the failing tests**

Append to `packages/kloq/src/timeline/use-timeline-drag.test.ts`:

```ts
import { resizeTarget, slotForGesture } from "./use-timeline-drag";
import { resolveWindow } from "../lib/timeline-window";

describe("resizeTarget", () => {
  const opts = { snap: 15, minDuration: 15 } as const;

  it("moves the end edge, holding the start", () => {
    expect(
      resizeTarget({ edge: "end", fixedMin: 60, pointerMin: 150, ...opts }),
    ).toEqual({ startMin: 60, endMin: 150 });
  });

  it("moves the start edge, holding the end", () => {
    expect(
      resizeTarget({ edge: "start", fixedMin: 150, pointerMin: 60, ...opts }),
    ).toEqual({ startMin: 60, endMin: 150 });
  });

  it("refuses to collapse past the minimum duration", () => {
    expect(
      resizeTarget({ edge: "end", fixedMin: 60, pointerMin: 60, ...opts }),
    ).toEqual({ startMin: 60, endMin: 75 });
    expect(
      resizeTarget({ edge: "start", fixedMin: 60, pointerMin: 60, ...opts }),
    ).toEqual({ startMin: 45, endMin: 60 });
  });

  it("refuses to invert through the fixed edge", () => {
    expect(
      resizeTarget({ edge: "end", fixedMin: 120, pointerMin: 0, ...opts }),
    ).toEqual({ startMin: 120, endMin: 135 });
  });
});

describe("slotForGesture", () => {
  const w = resolveWindow({
    start: new Date(2026, 8, 1, 8, 0),
    end: new Date(2026, 8, 1, 18, 0),
    slotMinutes: 30,
    pxPerSlot: 40,
  });

  it("converts window minutes into the Date pair constraints expect", () => {
    const slot = slotForGesture(w, 60, 120);
    expect(slot.start).toEqual(new Date(2026, 8, 1, 9, 0));
    expect(slot.end).toEqual(new Date(2026, 8, 1, 10, 0));
    expect(slot.allDay).toBe(false);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w kloq -- use-timeline-drag`
Expected: FAIL — `resizeTarget` and `slotForGesture` are not exported.

- [ ] **Step 3: Write the implementation**

Add to `use-timeline-drag.ts`:

```ts
export interface ResizeTargetOptions {
  /** which edge the pointer grabbed */
  edge: "start" | "end";
  /** the edge that stays put, in minutes from the window origin */
  fixedMin: number;
  pointerMin: number;
  snap: number;
  minDuration: number;
}

/** A resize moves one edge, snaps it, and never collapses or inverts the bar. */
export function resizeTarget({
  edge,
  fixedMin,
  pointerMin,
  snap,
  minDuration,
}: ResizeTargetOptions): { startMin: number; endMin: number } {
  const snapped = Math.round(pointerMin / snap) * snap;
  return edge === "end"
    ? { startMin: fixedMin, endMin: Math.max(snapped, fixedMin + minDuration) }
    : { startMin: Math.min(snapped, fixedMin - minDuration), endMin: fixedMin };
}

/**
 * The window-relative span a gesture wants, as the `Date` pair the constraint
 * layer already speaks. Constraints need no timeline-specific code at all.
 */
export function slotForGesture(
  window: TimelineWindow,
  startMin: number,
  endMin: number,
): { start: Date; end: Date; allDay: false } {
  return {
    start: instantAtMinute(window, startMin),
    end: instantAtMinute(window, endMin),
    allDay: false,
  };
}
```

Then wire refusal into all three gestures: before committing, build the slot with `slotForGesture` and pass it to `slotAllowed` with gesture `"create"`, `"lane-move"` or `"lane-resize"`. A refused gesture springs home rather than committing, matching the calendar.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test -w kloq -- use-timeline-drag`
Expected: PASS, 16 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/timeline/use-timeline-drag.ts packages/kloq/src/timeline/use-timeline-drag.test.ts
git commit -m "feat(kloq): add timeline resize and constraint refusal"
```

---

### Task 14: Compose the timeline app and expose it as a view

**Files:**
- Create: `packages/kloq/src/timeline/timeline-app.tsx`
- Modify: `packages/kloq/src/lib/view.ts` (add `"timeline"` to `KloqViewKind` and `viewKind`)
- Modify: `packages/kloq/src/lib/navigation.ts` (`stepAnchor` and `stepLabel` cases)
- Modify: `packages/kloq/src/calendar/view-registry.ts` (a `timeline` capability entry)
- Modify: `packages/kloq/src/calendar/calendar-app.tsx` (new props; the render ternary gains the timeline branch)
- Modify: `packages/kloq/src/calendar/slots.ts` (four additive slot entries)
- Modify: `packages/kloq/src/index.ts` (public exports)
- Test: `packages/kloq/src/calendar/view-registry.test.ts` (extend), `packages/kloq/src/lib/navigation.test.ts` (extend)

**Interfaces:**
- Produces: `KloqProps.lanes?: readonly Lane[]`, `KloqProps.laneAdapter?: LaneAdapter`, `KloqProps.timelineWindow?: Partial<TimelineWindow>`. Public exports: `Lane`, `LaneAdapter`, `byResourceId`, `TimelineWindow`, `KloqAxis`, `TimelineGrid`. **Not** exported: anything from `view-registry.ts`.

- [ ] **Step 1: Write the failing tests**

Append to `packages/kloq/src/calendar/view-registry.test.ts`:

```ts
describe("timeline capabilities", () => {
  it("projects into lanes and owns a scrollable canvas", () => {
    expect(capabilitiesOf("timeline").projects).toBe("lanes");
    expect(capabilitiesOf("timeline").timeGrid).toBe(true);
  });
});
```

Append to `packages/kloq/src/lib/navigation.test.ts`:

```ts
describe("timeline navigation", () => {
  it("steps a timeline by one day", () => {
    const from = new Date(2026, 8, 1);
    expect(stepAnchor("timeline", from, 1).getDate()).toBe(2);
    expect(stepAnchor("timeline", from, -1).getDate()).toBe(31);
  });

  it("names the step", () => {
    expect(stepLabel("timeline", 1)).toBe("Next timeline");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test -w kloq -- view-registry navigation`
Expected: FAIL — `"timeline"` is not a `KloqViewKind`, so both files fail to typecheck.

- [ ] **Step 3: Add the view kind**

In `packages/kloq/src/lib/view.ts`, add `| "timeline"` to `KloqView` and to `KloqViewKind`, and add `view === "timeline"` to the literal check inside `viewKind`. Leave `isTimeGridView` alone — it is about the calendar's hour grid, and the timeline is not one.

- [ ] **Step 4: Add the navigation cases**

In `packages/kloq/src/lib/navigation.ts`, add to the `stepAnchor` switch:

```ts
    case "timeline":
      return addDays(from, dir);
```

The `stepLabel` helper already falls through to the kind name, so `"Next timeline"` comes out with no change there. Confirm that when the test runs.

- [ ] **Step 4b: Fix the exhaustiveness fallout**

Adding a member to `KloqViewKind` breaks every exhaustive switch over it. Find them:

Run: `npm run typecheck`

Expected failures, and what each needs:

- `lib/responsive.ts` — its `viewKind` switch. A timeline is not collapsible to a narrower n-day span, so return the view unchanged for `"timeline"`.
- `lib/navigation.ts` — `stepAnchor`, handled in Step 4.
- `calendar/view-registry.ts` — `VIEW_CAPABILITIES` is a `Record<KloqViewKind, …>`, so it fails until Step 5 adds the entry. This is the compiler doing its job; leave it failing until then.
- `calendar/use-view-navigation.ts` — its two `view.kind === "year"` reads. Replace both with `capabilitiesOf(view.kind).projects === "range"`, matching what Task 5 did in the app shell.

Fix each, then re-run until only the `view-registry.ts` error remains.

- [ ] **Step 5: Add the capability entry**

In `packages/kloq/src/calendar/view-registry.ts`, add to `VIEW_CAPABILITIES`:

```ts
  timeline: { timeGrid: true, ssr: false, projects: "lanes" },
```

`ssr: false` because the window's default start depends on the client clock.

- [ ] **Step 6: Write `timeline-app.tsx`**

Create `packages/kloq/src/timeline/timeline-app.tsx`:

```tsx
"use client";

/**
 * timeline-app — composes the header, the scroller and the grid, and owns the
 * timeline's drag engine.
 *
 * Everything else comes from the contexts the calendar already provides, so
 * persistence, the optimistic commit seam, constraints and design mode all work
 * here with no extra wiring.
 */

import { useMemo, useRef } from "react";
import { useKloqSettings } from "../calendar/settings-context";
import { useKloqStore } from "../calendar/store-context";
import { useConstraints } from "../calendar/constraints-context";
import { projectTimeline } from "../lib/timeline-projection";
import { zoomWindow, type TimelineWindow } from "../lib/timeline-window";
import type { Lane, LaneAdapter } from "../lib/lane";
import { TimelineGrid } from "./timeline-grid";
import { TimelineHeader } from "./timeline-header";
import { useTimelineDrag } from "./use-timeline-drag";

const GUTTER_WIDTH = 160;
const ROW_HEIGHT = 48;
const BAR_HEIGHT = 24;

export interface TimelineAppProps {
  lanes: readonly Lane[];
  adapter: LaneAdapter;
  window: TimelineWindow;
  selectedId: string | null;
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
}

export function TimelineApp({
  lanes,
  adapter,
  window,
  selectedId,
  onSelect,
}: TimelineAppProps) {
  const g = useKloqSettings();
  const store = useKloqStore();
  const constraints = useConstraints();

  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, HTMLElement>()).current;

  // zoom scales px per slot, never the span
  const zoomed = useMemo(() => zoomWindow(window, g.zoom), [window, g.zoom]);

  const projected = useMemo(
    () => projectTimeline(store.events, lanes, zoomed, adapter),
    [store.events, lanes, zoomed, adapter],
  );

  const registerNode = useMemo(
    () => (id: string, node: HTMLElement | null) => {
      if (node) registry.set(id, node);
      else registry.delete(id);
    },
    [registry],
  );

  const { onCanvasPointerDown, onEventPointerDown } = useTimelineDrag({
    lanes,
    adapter,
    window: zoomed,
    store,
    constraints,
    canvasRef,
    scrollRef,
    draftRef,
    registry,
    rowHeight: ROW_HEIGHT,
    onSelect,
  });

  return (
    <div className="flex h-full flex-col" data-slot="timeline">
      <TimelineHeader
        window={zoomed}
        locale={g.locale}
        gutterWidth={GUTTER_WIDTH}
      />
      <div ref={scrollRef} className="relative flex-1 overflow-auto">
        <TimelineGrid
          lanes={lanes}
          from={0}
          to={lanes.length}
          events={projected.all}
          window={zoomed}
          rowHeight={ROW_HEIGHT}
          barHeight={BAR_HEIGHT}
          canvasRef={canvasRef}
          registerNode={registerNode}
          onCanvasPointerDown={onCanvasPointerDown}
          onEventPointerDown={onEventPointerDown}
          selectedId={selectedId}
        />
        <div ref={draftRef} className="pointer-events-none absolute" hidden />
      </div>
    </div>
  );
}
```

`from={0}` and `to={lanes.length}` are the v1 slice. A windowing layer later replaces those two numbers and nothing else.

- [ ] **Step 7: Add the props and the render branch**

In `calendar-app.tsx`, add the three props to `KloqProps` with the documentation comments the file's style uses, and add a branch to the render ternary before the `WeekGrid` fallback:

```tsx
          ) : view.kind === "timeline" ? (
            <TimelineApp
              lanes={lanes ?? EMPTY_LANES}
              adapter={laneAdapter ?? DEFAULT_LANE_ADAPTER}
              window={resolvedTimelineWindow}
              selectedId={selectedId}
              onSelect={onSelect}
            />
```

with `const EMPTY_LANES: readonly Lane[] = []` and `const DEFAULT_LANE_ADAPTER = byResourceId()` as module constants, and `resolvedTimelineWindow` a `useMemo` over `resolveWindow(timelineWindow)`.

- [ ] **Step 8: Add the slot entries**

In `calendar/slots.ts`, add `TimelineRow`, `ResourceGutter`, `TimelineHeader` and `TimelineBlock` to `KloqComponents` and `DEFAULT_COMPONENTS`, and document each one's engine contract in the header comment the way the existing entries are documented — `data-cal-event`, `registerNode`, pointerdown forwarding, `[data-slot="event-time"]`, `[data-resize-edge]`.

- [ ] **Step 9: Export the public surface**

In `packages/kloq/src/index.ts`, export `Lane`, `LaneAdapter`, `byResourceId`, `TimelineWindow`, `resolveWindow`, `KloqAxis` and `TimelineGrid`. **Export nothing from `view-registry.ts`** — grep to confirm:

Run: `grep -rn "view-registry" packages/kloq/src/index.ts`
Expected: no output.

- [ ] **Step 10: Run everything**

Run: `npm run test -w kloq`
Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add packages/kloq/src/
git commit -m "feat(kloq): wire the timeline in as a view kind"
```

---

### Task 15: Zoom

**Files:**
- Modify: `packages/kloq/src/lib/timeline-window.ts`
- Modify: `packages/kloq/src/lib/timeline-window.test.ts`

**Interfaces:**
- Consumes: `ZOOM_STEPS`, `clampZoom` from `./density`.
- Produces: `zoomWindow(w: TimelineWindow, zoom: number): TimelineWindow`.

- [ ] **Step 1: Write the failing test**

Append to `packages/kloq/src/lib/timeline-window.test.ts`:

```ts
import { zoomWindow } from "./timeline-window";
import { ZOOM_DEFAULT } from "./density";

describe("zoomWindow", () => {
  it("leaves the default rung untouched", () => {
    const w = dayWindow();
    expect(zoomWindow(w, ZOOM_DEFAULT).pxPerSlot).toBe(w.pxPerSlot);
  });

  it("scales only the px, never the time span", () => {
    const w = dayWindow();
    const zoomed = zoomWindow(w, ZOOM_DEFAULT + 2);
    expect(zoomed.pxPerSlot).toBeGreaterThan(w.pxPerSlot);
    expect(zoomed.slotMinutes).toBe(w.slotMinutes);
    expect(zoomed.start).toEqual(w.start);
    expect(zoomed.end).toEqual(w.end);
  });

  it("coerces a junk rung to the default rather than throwing", () => {
    expect(zoomWindow(dayWindow(), NaN).pxPerSlot).toBe(dayWindow().pxPerSlot);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -w kloq -- timeline-window`
Expected: FAIL — `zoomWindow` is not exported.

- [ ] **Step 3: Write the implementation**

Add to `packages/kloq/src/lib/timeline-window.ts`:

```ts
import { clampZoom, ZOOM_STEPS } from "./density";

/**
 * Apply a zoom rung. The same ladder the calendar's hour height uses, applied
 * to px per slot: zoom changes how wide time is drawn, never how much of it is
 * shown.
 */
export function zoomWindow(w: TimelineWindow, zoom: number): TimelineWindow {
  return resolveWindow({ ...w, pxPerSlot: w.pxPerSlot * ZOOM_STEPS[clampZoom(zoom)] });
}
```

Then have `timeline-app.tsx` read `useKloqSettings().zoom` and pass the window through `zoomWindow` before rendering, so the existing zoom controls drive the timeline with no new UI.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -w kloq -- timeline-window`
Expected: PASS, 14 tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add packages/kloq/src/lib/timeline-window.ts packages/kloq/src/lib/timeline-window.test.ts packages/kloq/src/timeline/timeline-app.tsx
git commit -m "feat(kloq): drive timeline zoom from the existing zoom ladder"
```

---

### Task 16: The registry block

**Files:**
- Create: `src/registry/timeline/timeline.tsx` (repo root, not the package)
- Modify: `src/registry/manifest.ts`

**Interfaces:**
- Consumes: the public exports from Task 14.
- Produces: a `timeline` registry item depending on `CORE_ITEM_URL`.

- [ ] **Step 1: Write the block**

Create `src/registry/timeline/timeline.tsx` — a full-page timeline with a small set of example lanes, modelled on `src/registry/calendar/calendar.tsx`. Read that file first and match its shape exactly, including how it imports from `"kloq"` (the build script rewrites those specifiers for the source tier).

- [ ] **Step 2: Register it**

Add to `REGISTRY_ITEMS` in `src/registry/manifest.ts`, after the `calendar` entry:

```ts
  {
    name: "timeline",
    title: "Resource timeline",
    description:
      "Rooms, staff or machines as rows along a horizontal time axis — drag to book, drag across rows to reassign.",
    type: "registry:block",
    dependencies: [],
    registryDependencies: [CORE_ITEM_URL],
    files: [
      {
        path: "src/registry/timeline/timeline.tsx",
        target: "components/kloq-blocks/timeline.tsx",
      },
    ],
  },
```

- [ ] **Step 3: Rebuild and verify the payload**

Run: `npm run registry:build`
Run: `npm run registry:check`
Expected: both succeed; `src/registry/generated.json` now contains a `timeline` item, and the `kloq` item has picked up `packages/kloq/src/timeline/**` automatically via `sourceRoot`.

- [ ] **Step 4: Verify the pricing page picked it up**

Run: `npm run build`
Expected: succeeds. The pricing page derives its block list and counts from the payload, so no edit is needed there — confirm `timeline` appears in the generated block list.

- [ ] **Step 5: Commit**

```bash
git add src/registry/ package-lock.json
git commit -m "feat(registry): ship the resource timeline as a block"
```

---

### Task 17: Documentation

**Files:**
- Create: `content/docs/timeline.mdx`, `content/docs/resources.mdx`, `content/docs/examples/room-booking.mdx`
- Modify: `content/docs/examples/shift-roster.mdx`, `content/docs/views.mdx`, `content/docs/api.mdx`, `content/docs/slots.mdx`, `content/docs/constraints.mdx`, `content/docs/registry.mdx`, `content/docs/meta.json`, `README.md`
- Modify: `src/components/docs/examples/registry.ts`

- [ ] **Step 1: Read the house style**

Run: `sed -n '1,60p' content/docs/views.mdx` and `sed -n '1,60p' content/docs/examples/shift-roster.mdx`
Match the frontmatter shape, heading depth and prose voice exactly. Examples are registered in `src/components/docs/examples/registry.ts` — read it before adding one.

- [ ] **Step 2: Write `timeline.mdx`**

Cover: what the view is; the `lanes` prop; the `timelineWindow` prop with a worked room-booking config and a worked roster config; zoom; what a bar's drag gestures do; the overflow cap and why row heights are declared. State plainly that virtualization is not implemented.

- [ ] **Step 3: Write `resources.mdx`**

Cover the lane adapter: `laneOf`, `assign`, `byResourceId`, and a worked custom adapter that groups by status rather than resource — the point being that a row is whatever the host says it is.

- [ ] **Step 4: Update the reference pages**

- `views.mdx` — the `timeline` kind and how it differs from the day-column views.
- `api.mdx` — `lanes`, `laneAdapter`, `timelineWindow`; the `Lane` and `LaneAdapter` types; the `dayIndex` → `laneIndex` deprecation with its removal timing.
- `slots.mdx` — the four new slots and their engine contracts.
- `constraints.mdx` — that constraints apply unchanged, and which gestures a timeline reports.
- `registry.mdx` — the `timeline` block.

**Do not document `ViewRegistry` anywhere.** It is internal.

- [ ] **Step 5: Add and rewrite the examples**

Write `examples/room-booking.mdx`, and rewrite `examples/shift-roster.mdx` onto the real timeline component instead of its current calendar approximation. Register both in `src/components/docs/examples/registry.ts` and add them to `content/docs/meta.json` in the right nav position.

- [ ] **Step 6: Update the README roadmap**

In the Roadmap section, move the timeline from "Next" into "Shipped" with a one-line description matching the existing entries' voice.

- [ ] **Step 7: Verify the docs build**

Run: `npm run build`
Run: `npm run registry:check`
Expected: both succeed, with no broken MDX links.

- [ ] **Step 8: Commit**

```bash
git add content/ src/components/docs/ README.md
git commit -m "docs: document the resource timeline, lanes and the new slots"
```

---

### Task 18: The end-to-end journey

**Files:**
- Create: `e2e/timeline.spec.ts`

- [ ] **Step 1: Read an existing spec**

Run: `ls e2e/ && sed -n '1,60p' e2e/*.spec.ts | head -80`
Match the existing selector strategy and setup helpers exactly.

- [ ] **Step 2: Write the journey**

Create `e2e/timeline.spec.ts` covering, against the timeline example page:

1. drag on an empty row to create a booking, and assert it lands snapped to the slot step;
2. drag that booking to a different row, and assert both its time and its row changed;
3. drag its right edge, and assert only its end moved;
4. assert a refused slot does not commit, if the example page configures constraints.

Use `page.mouse.down` / `move` / `up` with several intermediate moves — a single jump does not exercise the rAF loop, and the drag engine needs real intermediate frames.

- [ ] **Step 3: Run it**

Run: `npm run test:e2e -- timeline`
Expected: PASS, 4 tests.

- [ ] **Step 4: Run the whole suite**

Run: `npm run test:e2e`
Expected: PASS — the calendar journeys must be untouched.

- [ ] **Step 5: Commit**

```bash
git add e2e/timeline.spec.ts
git commit -m "test(e2e): cover the timeline create, move and resize journey"
```

---

### Task 19: The comparison pages

This is the task the whole project exists for: `src/lib/compare.ts:109` is the
sentence that surfaced the gap.

**Files:**
- Modify: `src/lib/compare.ts`

**The rule this file sets for itself, from its own header:** every claim about
another library is checkable and says where it came from, and the comparison
pages are the only place kloq admits in public where it loses — *"which is the
part that makes the rest of it believable."* A dishonest flip here costs more
than the feature earns. v1 has no virtualization, no dependency arrows, no
resource tree and no critical path; FullCalendar's and Schedule-X's resource
plugins are mature. Say so.

- [ ] **Step 1: Update the FullCalendar row**

Replace the row at `src/lib/compare.ts:105`:

```ts
    {
      label: "Resource / timeline views",
      kloq: "Not built",
      them: "Premium plugins",
      loss: true,
      note: "If you need to schedule rooms, staff or machines along a horizontal timeline, kloq has nothing for you yet.",
    },
```

with:

```ts
    {
      label: "Resource / timeline views",
      kloq: "Built in, free",
      them: "Premium plugins",
      note: "kloq schedules rooms, staff or machines on a horizontal timeline with the same drag engine as the calendar. FullCalendar's plugins are older and go further: theirs virtualise thousands of rows and group resources into trees, and kloq does neither yet. Above a few hundred rows, theirs is the one that works.",
    },
```

Note there is deliberately no `win: true`. The row is no longer a loss, and it
is not yet a win either.

- [ ] **Step 2: Update the Schedule-X row**

Replace the row at `src/lib/compare.ts:394`:

```ts
    {
      label: "Resource scheduler",
      kloq: "Not built",
      them: "Premium plugin",
      loss: true,
    },
```

with:

```ts
    {
      label: "Resource scheduler",
      kloq: "Built in, free",
      them: "Premium plugin",
      win: true,
      note: "Both schedule resources on a horizontal axis. kloq's is included at both tiers; Schedule-X's is behind the premium licence.",
    },
```

This one earns `win: true` — the comparison is pricing, and the pricing claim is
checkable against Schedule-X's own page already linked in that entry's
`sources`.

- [ ] **Step 3: Add the react-big-calendar row**

That competitor has no such row and no resource view. Add one to its `rows`
array, immediately after its `"Views"` row so it reads in a sensible order:

```ts
    {
      label: "Resource / timeline views",
      kloq: "Built in, free",
      them: "Not built",
      win: true,
      note: "react-big-calendar has day, week, month and agenda views, all with days as columns. Nothing schedules along a horizontal axis.",
    },
```

- [ ] **Step 4: Verify the claim about their side is still true**

Before committing, confirm each competitor's current state rather than trusting
the note as written:

Run: `npm view @fullcalendar/resource version`
Run: `npm view @schedule-x/resource-scheduler version`

Check each project's pricing page — linked in that competitor's `sources` — and
update `CHECKED` at `src/lib/compare.ts:16` to today's date. If a competitor has
shipped something that changes a claim, change the claim, not the date.

- [ ] **Step 5: Confirm nothing else still says the feature is missing**

Run: `grep -rn "Not built\|nothing for you yet" src/lib/compare.ts`
Expected: no hit referring to resource or timeline views.

- [ ] **Step 6: Build and commit**

```bash
npm run build
git add src/lib/compare.ts
git commit -m "content: comparison pages reflect the shipped resource timeline"
```

---

## Final verification

- [ ] `npm run typecheck` passes
- [ ] `npm run test -w kloq` passes, with no pre-existing test modified except `overlap.test.ts` fixtures (Task 4) and the auto-scroll extraction (Task 10)
- [ ] `npm run test:e2e` passes
- [ ] `npm run build` passes
- [ ] `npm run registry:check` passes
- [ ] `grep -rn "Not built" src/lib/compare.ts` shows no resource or timeline row
- [ ] `git diff main --stat -- packages/kloq/src/calendar/use-drag-engine.ts` shows only the Task 10 auto-scroll change
- [ ] `grep -rn "view-registry" packages/kloq/src/index.ts content/docs/` returns nothing
