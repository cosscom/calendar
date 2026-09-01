# Resource timeline — what's left

Branch: `feat/resource-timeline`
Spec: `docs/superpowers/specs/2026-09-01-resource-timeline-design.md`
Plan: `docs/superpowers/plans/2026-09-01-resource-timeline.md`
Full execution log, including every ruling made and why:
`.superpowers/sdd/2026-09-01-resource-timeline/progress.md` (git-ignored — copy it out if you want it kept)

## State as of writing

Verified on Node 22: **63 test files / 3507 tests passing**, `typecheck` clean,
`registry:check` clean (5 items, 185 files). e2e steady at 19 passed / 1 failed —
that one failure (`e2e/calendar.spec.ts:66`, the month/year picker) is **pre-existing**
and reproduces on `8f02fed`, the commit this branch started from.

Work stopped because subagents can no longer start: the org disabled Claude
subscription access for Claude Code (`oauth_org_not_allowed`, HTTP 403). Nothing
to do with the code.

## Shipped

- **P0 seams** — `KloqAxis` (geometry), `Lane`/`LaneAdapter` (row binding),
  internal `ViewRegistry` (dispatch). Calendar geometry proven pixel-identical.
- **Projection and layout** — `projectTimeline`, `TimelineWindow` + horizontal
  axis + ticks, sub-row stacking with a declared-height cap.
- **Rendering** — grid, rows, sticky resource gutter, two-tier tick header, bars.
- **Drag engine** — a parallel `use-timeline-drag`: create, move (including across
  rows, reassigning via the adapter), resize, constraint refusal, all through the
  shared optimistic-commit seam.
- **Wired as a view kind** — `view="timeline"` with `lanes`, `laneAdapter`,
  `timelineWindow`; the window derives from the view anchor unless explicitly
  controlled, so next/prev works.
- **Visual parity** with the calendar — event colours with left accent, time
  labels, grid lines, working-hours shading, now indicator, hover/selected states.
- **Context menu**, overflow "+N more" popover, `workingHours`/`rovingId`
  threading, double-click to create.
- **Zoom**, driven by the existing zoom control.
- **Registry block** — `npx shadcn add` installable; the `kloq` source item picks
  up the timeline library automatically via `sourceRoot`. No test files leak.
- **Comparison pages** — the "kloq has nothing for you yet" row is gone.
- **Docs** — `timeline.mdx`, `resources.mdx`, `room-booking` and `shift-roster`
  examples, plus `api`/`constraints`/`registry`/`slots`/`views` updates.

## Update — 2026-09-01, later

Items 1–4 below are **done** (e2e spec at `e2e/timeline.spec.ts`, docs reviewed
and corrected, scratch page deleted, deferred minors all fixed). What remains
open is the three follow-ups, now with one addition to follow-up 1: the docs
review confirmed that on a multi-day window, a bar dated off the anchor date
cannot hold a selection at all (`view.ts` gives a timeline a one-day
`projectEvents` window and `retainSelection` prunes against it) — so
copy/cut/duplicate/delete and even click-to-open-panel silently no-op for
those bars. Same structural cause, now stated in `timeline.mdx`'s keyboard
limitation.

Two e2e-facts worth knowing before touching `e2e/timeline.spec.ts`:
Escape while the quick-create panel is open DISCARDS the new booking
(`use-panel-keys.ts` — "Escape abandons"); settle a create by clicking
neutral gutter instead. And the resize-edge hit zones straddle the bar
boundary, so a grab at the zone's centre lands on the row and draws a new
booking instead of resizing — grab a couple of px inside the bar.

## Left to do (original)

### 1. e2e journey for the timeline (was plan Task 18) — highest value

`e2e/` has no timeline spec. This matters more here than it normally would:
**three bugs in this feature were found only by driving a real browser** while a
fully green jsdom suite saw nothing —

- double-click-to-create having its click swallowed by the drag engine's pointer capture,
- the "+N more" button having the same problem,
- the event panel opening at the viewport origin instead of beside the bar.

That verification has all been throwaway so far (hand-driven Playwright, scripts
discarded). A spec turns it into a standing guard.

Cover, against the room-booking docs example: drag to create (assert it snaps to
the slot step), drag a bar to a different row (assert both time **and** row
changed), drag an edge to resize, right-click for the context menu, double-click
to create, and "+N more" opening its popover. Use several intermediate
`page.mouse.move` calls — a single jump does not exercise the rAF loop.

### 2. Review of the docs work

The docs landed but were never reviewed — the agent running Task 17 died to the
auth error mid-verification. Worth a read for: anything that contradicts the code
(documenting a feature is the best proof-read it gets), and that the limits below
are stated plainly rather than buried.

The docs must NOT mention `ViewRegistry` — it is deliberately internal and unexported.

### 3. Delete the scratch page

`src/app/tl-check/page.tsx` is tracked (swept into commit `d64b643`). It is a
throwaway labelled "Scratch page" with hardcoded rooms, superseded by the real
`room-booking` and `shift-roster` examples. Delete it in a normal commit.

### 4. Final whole-branch review

Never ran. Should triage the deferred minors below.

## Known limitations to state in the docs, if not already

- **No virtualization.** Row counts past a few hundred are untested and likely
  poor. The accommodations are in place (the grid takes a `from`/`to` lane slice,
  and row heights are declared rather than measured), so adding it later is an
  addition, not a rewrite.
- **No resource grouping or trees**, no dependency arrows, no critical path, no
  baselines. `Lane.parentId` exists as a forward hook and nothing implements it.
- **Keyboard is partial** — see follow-up 1.
- **DST**: `ticksOf` positions ticks via local `getHours()`, so a window spanning
  a DST transition computes against a 23- or 25-hour day. Not reachable with day
  or fortnight windows; real for week/quarter windows later.

## Follow-ups worth their own tasks

1. **Keyboard parity.** Working today: `⌘K`, undo/redo, copy/cut/duplicate/delete,
   PageUp/PageDown, Tab roving. Dead or wrong: arrow navigation between bars,
   `⌥`+arrow move/resize, select-all, Escape/Enter, 1–5 recolour, `n` to create.
   **The cause is structural, not a pile of bugs**: `calendar-app` still runs the
   day-column `projectEvents` for a timeline view, and `use-calendar-keys` /
   `use-selection` read *that* — so the keyboard layer is reasoning about a view
   that is not on screen. Needs a lane-aware projection/order source.

2. **`VIEW_OPTIONS` has no `timeline` entry** (`calendar/event-context-menu.tsx`).
   This is the real reason the view-switch menu group was omitted from the
   timeline: it would render with nothing selected and no route back. Add the
   entry, then thread `viewSetting`/`onSwitchView` into `TimelineApp`.

3. **Finish the context-menu dedup.** The byte-identical pure helpers were
   extracted to `calendar/context-menu-shared.tsx`, but roughly 200 lines of menu
   body remain duplicated between `event-context-menu.tsx` and
   `timeline-context-menu.tsx`. Merging them needs a pluggable `duplicate()`
   strategy — the calendar's has a three-way all-day / cross-midnight / normal
   branch the timeline has no analogue for. Deliberately deferred rather than
   forced. Worth doing: the two duplicate-related bugs found in review existed
   *because* of this duplication.

## Deferred minors

- `src/lib/compare.ts` — the FullCalendar row says the timeline uses "the same
  drag engine as the calendar". Directionally true (shared `craftBus`, springs,
  auto-scroll, constants) but they are literally two hooks, by deliberate design.
  On a public page naming competitors, under a file whose header demands every
  claim be checkable, prefer "the same drag primitives" or "the same engine design".
- `src/lib/compare.ts` — the Schedule-X `chooseThem` entry says their resource
  view "has shipped for longer" with no citation, where the rest of the file
  sources its claims.
- `GUTTER_WIDTH = 160` is duplicated as a local const in `timeline-app.tsx` and
  `timeline-grid.tsx`. They agree today; a drift silently reintroduces the 160px
  frame bug that caused two Criticals. Hoist to one exported constant.
- `lane.test.ts` covers the missing-field case for `laneOf` but not the
  empty-string branch of its `value !== ""` guard.
- No test asserts `calendarId` is actually set on a timeline-created booking (the
  mechanism is an object spread, so low risk).
- No rendered screenshot of the registry block itself; its correctness was
  inferred from the payload and types.
- `timeline-shade.ts`'s `offHoursBands` assumes non-zone-shifted window instants.

## Invariants — read before touching `packages/kloq/src/timeline/`

These were each bought with a Critical or Important finding. Two Criticals in this
feature were the same bug on different axes: a coordinate written in one frame onto
a node living in another, invisible in exactly the case anyone would check first
(lane 0, sub-row 0, no gutter offset).

1. Render gestures as **transform deltas** on existing bar nodes, and restore by
   **clearing** the transform. Never write absolute `left`/`top` on a bar — its
   containing block is its own `TimelineRow`. Absolute writes belong only to the
   separate create-draft node.
2. On settle, write **concrete px** for React-managed styles, never `""` — React
   only rewrites a style when its computed value changes.
3. `trackRef` is the **sole** horizontal origin; `canvasRect()` is vertical only.
   `trackRect()` has a silent fallback, so a missing ref is wrong by the gutter's
   width (160px = 120 minutes at the shipped scale) without failing loudly.
4. `easeTo` is the single lerp. Import constants and leaf helpers from
   `lib/drag-engine/` — never restate them (a round that did got the values wrong).
5. Any drag harness test must use a lane **other than 0**, a non-zero sub-row
   offset, **and** a non-zero track left — otherwise it passes against broken code.
6. Ask "does the shell actually pass this?", not "does the component accept it?".
   Five bugs in this feature were props or seams declared but never wired: four
   dead component slots, the panel's node registry, a frozen time label,
   `workingHours`, and `rovingId`. Every one passed a green suite.
