# Resource timeline — design

Status: approved design, pending implementation plan
Date: 2026-09-01

## Why

Competitive comparisons keep landing on one sentence: *"If you need to schedule
rooms, staff or machines along a horizontal timeline, kloq has nothing for you
yet."* That is a named, repeated gap rather than a speculative feature.

The market behind it is also better monetised than the calendar market. Calendar
components are commoditised by strong free options; horizontal scheduling is not.
Bryntum, DHTMLX and Syncfusion all sell Gantt and scheduler components per-seat
at high prices precisely because the free field is weak, and none of them compete
on interaction feel — which is the whole of kloq's pitch.

This spec covers the **resource timeline** only. Gantt (dependency arrows,
critical path, WBS trees) is a later layer on the same substrate and is out of
scope here.

## What already exists

The starting position is much stronger than "build a second component".

**A horizontal drag path already ships.** The all-day lane in
`use-drag-engine.ts` maps a span across columns to `{ left, width }`
(`spanPx`, `:96`), with `laneGeom` (`:88`), `dayFromX` (`:93`), lane create with
inversion guard (`:428`), lane move (`:1010`–`:1064`), and mid-gesture promotion
from a timed draft. That is a single-row resource timeline with create, move,
resize, cross-column snapping and spring settle — already built and tuned.

**Geometry is already a swappable seam.** `createSettings`
(`lib/calendar-config.ts:220`) closes `minutesToPx` / `pxToMinutes` /
`durationToPx` / `pxToDuration` / `clampMinutes` over the resolved config, and
the slot contract forbids re-deriving the scale (`calendar/slots.ts:18`). A
timeline does not need a new geometry concept — it needs a second implementation
of the same five functions.

**Constraints are already axis-agnostic.** `Slot` is `{ start, end, allDay }` as
`Date` pairs (`lib/constraints.ts:16`), and `ConstraintGesture` already contains
`"lane-move"` and `"lane-resize"` (`:22`). Constraints work on a timeline with no
changes.

**Interval packing already exists.** `layoutDay` (`lib/overlap.ts:35`) clusters
half-open intervals and greedy first-fits them into columns. Stacking overlapping
bookings into sub-rows within a resource row is that algorithm exactly.

**View-kind branching is contained.** Roughly sixteen sites:
`calendar-app.tsx` (8, chiefly the dispatch ternary at `:1050`),
`lib/navigation.ts` (4), `use-view-navigation.ts` (2), `lib/responsive.ts` (1),
`use-grid-mount.ts` (1).

## Decisions taken

| Question | Decision |
|---|---|
| v1 shape | Resource timeline, not Gantt |
| Time axis | One continuous configurable window, not a fixed day or week |
| Row binding | A `laneOf` / `assign` adapter, not a `resourceId` field on `CalEvent` |
| Drag | A parallel engine sharing primitives, not a generalisation of the existing one |
| Packaging | A registry block depending on `kloq`, not core-only and not a separate product |
| Extensibility depth | Three extracted seams, not a full plugin architecture |

### Why not a full plugin architecture

A plugin architecture was costed at roughly 4–6× this design's core work (5–8
weeks against ~2), front-loaded entirely before any timeline exists. Its cost is
not the view-kind branching, which is cheap to remove, but two items: inverting
`calendar-app.tsx` (1,287 lines, ~50 composed hooks, owning time-grid-specific
refs at `:606`–`:609`) behind only 123 lines of existing test cover; and making
`KloqComponents` an open, type-safe slot registry, which needs generics or module
augmentation.

It was rejected on value rather than cost. A plugin API's payoff is third parties
shipping views, which nobody is asking for. Both known consumers — this timeline
and a later Gantt — are built in-house and need no public contract. Worse, every
plugin contract becomes public API on a product whose pitch is *"nothing changes
unless you re-run the CLI on purpose"*, frozen at the point of least
understanding.

The three seams below are the first steps of that architecture. If third-party
views ever become a real ask, this is an incremental path to it, not a rewrite.

## Architecture

### Seam 1: `KloqAxis`

Both views are *(lane, time-span)* pairs. They differ in exactly two things:
which screen axis time runs along, and what instant minutes are measured from.

```ts
export interface KloqAxis {
  readonly orientation: "x" | "y";
  /** minutes from the window origin → px along the axis */
  toPx(min: number): number;
  pxToMinutes(px: number): number;
  /** a DURATION → a px length (no origin offset) */
  durationToPx(min: number): number;
  pxToDuration(px: number): number;
  clamp(min: number): number;
  readonly startMin: number;
  readonly endMin: number;
  readonly extentPx: number;
}
```

The calendar's origin is each column's local midnight, so "minutes from origin"
is identical to today's minutes-from-midnight and existing behaviour is
unchanged. The timeline's origin is its window start.

`KloqSettings` keeps `minutesToPx`, `pxToMinutes`, `durationToPx`,
`pxToDuration` and `clampMinutes` as one-line delegates to `settings.axis`. No
existing slot override, host call site or test changes.

The timeline supplies its window:

```ts
export interface TimelineWindow {
  start: Date;
  end: Date;
  /** snap and tick unit: 15 for room booking, 1440 for a roster */
  slotMinutes: number;
  pxPerSlot: number;
}
```

Zoom reuses `ZOOM_STEPS` (`lib/density.ts:66`) multiplying `pxPerSlot`, exactly
as it multiplies `hourHeight` today.

### Seam 2: `Lane`

```ts
export interface Lane {
  id: string;
  label: string;
  sublabel?: string;
  /** declared row height in px; never measured from content — see Virtualization */
  height?: number;
  /** reserved for grouping; ignored in v1 */
  parentId?: string;
  /** arbitrary host data, handed back to the row slot */
  data?: unknown;
}

export interface LaneAdapter {
  /** which lane(s) this event occupies; an empty result hides it */
  laneOf(event: CalEvent): string | readonly string[];
  /** the inverse a cross-row drop needs */
  assign(event: CalEvent, laneId: string): CalEventPatch;
}

/** the common case in one line */
export const byResourceId: (field?: string) => LaneAdapter;
```

Nothing is forced into `CalEvent`, and a row stops meaning "resource"
specifically — hosts can group by room, staff, status, priority, calendar or
customer with the same view.

`PlacedEvent.dayIndex` becomes `laneIndex` and `endDayIndex` becomes
`endLaneIndex`. Both old names remain populated as `@deprecated` aliases for one
release; the projection writes plain object literals, so this is two extra
assignments rather than a refactor. `bucketByDay` becomes `bucketByLane`.
`layoutDay` is reused verbatim for sub-row stacking.

**Row height against sub-row stacking.** These two pull against each other: a
declared height cannot grow to fit however many bookings happen to overlap. The
resolution follows the precedent the all-day lane already sets (`MAX_ROWS = 3`,
`all-day-lane.tsx:28`): a lane declares its height, that height fixes a maximum
sub-row count, and overflow beyond it collapses into a "+N more" affordance
rather than expanding the row. Heights are therefore always known before layout,
which is what keeps virtualization an addition later.

In v1 an event occupies exactly one lane, so `endLaneIndex === laneIndex`
always. The array return from `laneOf` is accepted and currently collapsed to its
first entry; multi-lane rendering is a non-goal.

### Seam 3: `ViewRegistry`

The dispatch ternary at `calendar-app.tsx:1050` becomes a
`Record<string, ViewRenderer>` map that week, day, n-day, month, agenda, year and
timeline all register into. Sites at `:535`, `:589`, `:592`, `:694`, `:931`,
`use-view-navigation.ts:199`/`:244`, `lib/navigation.ts` and `lib/responsive.ts`
read capability flags off the registry entry rather than testing `view.kind`.

**This registry is internal and unstable in v1.** It is not exported from
`index.ts`, not documented as public API, and carries no compatibility promise.
The internal benefit is collected now; the contract is frozen only once two view
families have taught us what it should say.

### Projection

`projectTimeline(events, lanes, window, adapter)` sits beside `projectEvents`,
reusing `eventWindow`, the string-compare prefilters (`mayOverlapWindow`,
`seriesMayOverlapWindow`) and recurrence expansion unchanged. Two deliberate
differences from `projectEvents`:

- lanes resolve through `laneOf`, not `columnOf`;
- **there is no midnight segmentation** — a booking crossing midnight is one
  continuous bar, not two day-slices. `segment` is always `{ i: 0, n: 1 }`.

Events whose lane is unknown to the `lanes` array are dropped, not clamped,
matching `bucketByDay`'s existing behaviour.

### Drag

`use-timeline-drag.ts` — its own state machine, reusing `lib/springs.ts`,
`lib/craft-bus.ts`, `lib/drag-physics.ts`, `lib/long-press.ts` and the constraint
hooks. Gestures: create along a row, move (including cross-row drop, which calls
`adapter.assign`), and resize at both edges.

One shared extraction: the ramped edge auto-scroll (`use-drag-engine.ts:212`)
becomes axis-parameterised so both engines can use it on either axis.

Because the engine publishes every frame to `craft-bus`, design mode (`⌥D`)
inspects the timeline for free with no additional work.

Constraints need no changes at all.

### Rendering and slots

`timeline-grid.tsx` modelled on `week-grid.tsx` (318 lines) and
`all-day-lane.tsx` (261), plus a sticky resource gutter and a two-tier tick
header driven by `TimelineWindow`.

Four additive entries on the existing flat `KloqComponents` map:
`TimelineRow`, `ResourceGutter`, `TimelineHeader`, `TimelineBlock`. Flat and
additive means no generics and no module augmentation — the hardest part of a
plugin architecture is sidestepped rather than solved.

### Virtualization

Not implemented in v1. Two accommodations are adopted now because retrofitting
them later would be a rewrite rather than an addition:

1. The row renderer takes a **slice** of lanes (`lanes.slice(from, to)`) from the
   first commit. v1 passes the whole array.
2. **Row heights are declared, never content-measured** — `Lane.height` with a
   settings-level default.

With those two in place, adding windowing later is scroll arithmetic against a
known cumulative-height table, not a re-architecture.

## Packaging

Source lives at `packages/kloq/src/timeline/`, which the `kloq` registry item
picks up automatically via `sourceRoot: "packages/kloq/src"`
(`src/registry/manifest.ts:31`) — no manifest edit needed for the library itself.

A `timeline` starter block is added to `REGISTRY_ITEMS`, modelled on the
`calendar` block (`manifest.ts:60`): `registryDependencies: [CORE_ITEM_URL]`,
one file at `src/registry/timeline/timeline.tsx` targeted to
`components/kloq-blocks/timeline.tsx`.

The pricing page derives its block list, file count and line count from the
generated payload, so it updates itself once the registry is rebuilt.

## Testing

The parallel-engine decision means **the existing calendar drag engine is not
touched, so it needs no characterisation suite** — that is the main payoff of
that choice.

- Unit tests for `projectTimeline`, `byResourceId`, the axis implementations and
  `bucketByLane`, matching the density of the existing `lib/*.test.ts` files.
- Regression tests asserting the calendar's `minutesToPx` and friends produce
  identical values before and after the axis delegation.
- Tests pinning the `dayIndex` / `endDayIndex` deprecated aliases.
- Engine tests for the timeline's own gestures: create, move, cross-row drop,
  resize, constraint refusal.
- One Playwright journey: drag-create in a row, move across rows, resize an edge.

## Documentation

Documentation is a deliverable of this work, not a follow-up.

- New `content/docs/timeline.mdx` — the guide.
- New `content/docs/resources.mdx` — lanes and the `laneOf` / `assign` adapter.
- New `content/docs/examples/room-booking.mdx`.
- **Rewrite `content/docs/examples/shift-roster.mdx`** onto the real timeline
  component instead of its current calendar approximation.
- Update `views.mdx`, `api.mdx`, `slots.mdx`, `constraints.mdx` (lane gestures on
  a timeline), `registry.mdx`.
- Update `content/docs/meta.json` for navigation order.
- Update the README roadmap.
- `npm run registry:build`, with `npm run registry:check` green in CI.

The `ViewRegistry` seam is deliberately **absent** from all of the above; it is
internal.

## Phases

- **P0** — the three seams. Axis extraction with delegation, lane rename with
  aliases, registry replacing the ternary. No new view yet; the calendar must be
  byte-identical in behaviour at the end of this phase.
- **P1** — `projectTimeline`, `timeline-grid`, resource gutter, tick header.
  Static rendering, no drag.
- **P2** — `use-timeline-drag`: create, move, cross-row assign, resize; shared
  axis-parameterised auto-scroll.
- **P3** — zoom, the registry block, docs, examples, registry rebuild.

## Non-goals for v1

Virtualization, resource grouping and trees, dependency arrows, critical path,
baselines, multi-lane events, and cross-lane all-day spans. `Lane.parentId` and
the array return from `laneOf` exist as forward hooks; nothing implements them.

## Risks

- **P0 touches the shipping product.** The axis extraction and lane rename run
  through core types the paid source tier ships. Mitigated by delegation rather
  than replacement, populated deprecated aliases, and the before/after regression
  tests in P0.
- **Duplication between the two engines is accepted deliberately.** It buys zero
  regression risk to the moat. Shared helpers get extracted once the timeline's
  shape has settled — not before.
- **An early customer with several hundred rows** will want virtualization sooner
  than planned. The two accommodations above are what keep that an addition
  rather than a rewrite.
