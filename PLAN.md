# kloq — plan & status

_Last updated: 2026-11-26_

## Status

`@kloq/kloq` is on npm at 0.1.1. It ships as a compiled package and, through the shadcn registry,
as source: all of it, or one piece at a time. Changes since then are in
[`packages/kloq/CHANGELOG.md`](packages/kloq/CHANGELOG.md).

Both structural problems the original plan was built around are fixed: events carry real
instants, and `<Kloq>` is an embeddable component, not an app. Every view the plan listed is
built (day, week, n-day, month, year, schedule, and the resource timeline), along with drop
constraints, the discrete callbacks (`onEventClick`, `onSlotClick`, `onSelectionChange`), the
`showWeekNumbers` / `showDeclinedEvents` / `navigationKeys` props, live regions, and a roving
tab stop through the grid.

## What is left before 1.0

1. **The manual pass.** [`VERIFY.md`](./VERIFY.md) lists the checks no test can answer: screen
   readers, real touch hardware, clipboard across browsers, recurrence edge cases. None has been
   run.
2. **Going public.** The repository is private while the package is public, so the package's
   `repository` and `bugs` links and the "install from GitHub" path do not work for anyone
   outside it.
3. **npm housekeeping.** `0.1.0` wants a deprecation notice pointing at `0.1.1`, and
   `0.0.0-stage` is a placeholder that should not be installable.
4. **The timeline's stated limits.** No virtualization, tick labels that drift across a
   daylight-saving change, and three keyboard gaps
   ([what is not here](content/docs/timeline.mdx)). Each is either fixed or kept as a
   documented limit.
5. **The stylesheet is 299 kB.** Measure what a typical install uses, and whether the themes can
   ship separately.
6. **No imperative handle.** `createEvent` and `scrollTo` from outside the component are not
   built.
7. **Next.js Cache Components.** A calendar outside a `<Suspense>` boundary refuses to
   prerender. Documented, not solved.

---

Everything below this line is the plan as it was written on 2026-08-07. It is kept for its
reasoning. Its claims about what is and is not built are out of date; the two sections above are
the current ones.

## The original goal

**Goal:** a full calendar **app you can drop in as a component** — obsessed with
micro-perfection, built on coss ui, shipped as `kloq` with a demo
that shows off the craft and a Figma-style design mode that annotates it live.

Two things have to be true at once, and today only the first is:

1. **The craft bar** — every interaction gets threshold, snap easing, springs,
   reduced-motion, and a design-mode pin. ✅ this is the strong part.
2. **The calendar bar** — real dates, navigation, month/agenda, multiple
   calendars, recurrence, a proper prop/callback surface. ⚠️ this is the gap.

## Where we are

### Shipped (pushed through `d36f114`)

- **Drag engine** (`packages/kloq/src/calendar/use-drag-engine.ts`)
  - create / move / resize / lane-create / lane-move / lane-resize
  - 4px intent threshold, 15-min snap (`⌥` = 5-min), eased snap magnetism,
    pointer weld, origin ghost, ramped edge auto-scroll, capture-phase Escape,
    WAAPI settle springs (damped spring sampled into CSS `linear()`)
  - invariants: no DOM writes pre-threshold, concrete-px restores (never `""`),
    zero React state mid-drag, craft-bus frames every rAF
- **All-day lane** — multi-day chips, drag-create/move/resize, and mid-gesture
  grid↔lane **promotion** (FLIP morph composing over the live weld)
- **Overlap layout** — cluster + greedy column assignment (`week-grid.tsx`)
- **Event panel** — anchored beside the block, grows out of the event, follows
  per-frame during drags, `⌘↵` save, Esc close, color swatches, description
- **Undo/redo** (`⌘Z`/`⇧⌘Z`, animated), `⌥`-drag duplicate, alignment guides,
  quick-create (dblclick / `c`), color keys 1–5, keyboard nav + nudge,
  `⌘K` command menu, `?` shortcuts overlay
- **Design mode** (`⌥D`) — annotation pins, hover inspect with computed-style
  readout, craft-bus inspector, 8pt grid, theme picker, Network panel via
  `registerNetworkSim()`
- **Themes** — 7 × light/dark, radius/font variation, pre-paint restore script
- **Time context** — past dimming tracking the now-line, `workingHours` tint,
  jump-to-now pill (damped-spring scroll)
- **Async story** — `onCommit` optimistic seam, sync pulse, revert = FLIP
  capture → spring back + shake, demo `FakeServer` with latency/failure
- **npm package** — workspaces (`packages/kloq` + root demo), tsup ESM + d.ts,
  `"use client"` preserved, controlled/uncontrolled + `persistence` adapter,
  `view: "week" | "day" | 2–7`, `weekStartsOn`, `date`, animated FLIP view
  switching, slots (`EventBlock` `AllDayChip` `EventPanel` `TimeGutter`
  `DayHeader` `NowIndicator`), ICS export

### Landed since `d36f114`

Committed locally, not pushed. `npm test` is 2657 across ~40 files;
typecheck, `next build` and `build:lib` are all clean.

**Foundations** — real ISO instants on `CalEvent` (a discriminated union on
`allDay`, exclusive all-day end) with a versioned localStorage migration;
`PlacedEvent` split from the store type so the engine stays numeric;
`<Kloq>` renders no chrome and is `h-full`, with composable
`Kloq.Toolbar/Nav/Reset`; config props (`hourHeight`, clipped
`dayStartHour`/`dayEndHour`, snap sizes, `locale`, `hour12`); keyboard layer
scoped to the component; `view`/`date` genuinely controlled with
`onViewChange`/`onDateChange`/`onRangeChange`.

**Views & time** — month and agenda views, real prev/next navigation
stepping by the current view's unit, a month/year picker on the range title,
n-day lifted to 2–14, display time zone, multi-zone gutter columns,
per-event authored zone.

**Calendar features** — recurrence (RRULE builder, bounded expansion behind
a `registerRecurrenceEngine` seam, this/following/all scope semantics),
reminders (compute-only, `nextReminderAt` is the seam), attendee-aware
conflict detection, RSVP, multi-calendar sources + multi-account grouping,
ICS import *and* a full-fidelity export, a settings dialog.

**Interaction** — context menus, multi-select (⌘/⇧-click, ⌘-drag marquee,
⌘A), system-clipboard copy/paste/cut as one undo step, whole-store search,
natural-language quick add with live token underlining, natural-language
"move to", density + zoom, long-press create on touch, forced day view on a
narrow container.

**Quality** — 14 themes with light/dark, a light/dark/system scheme layer,
accessibility (live regions, per-column list semantics, roving tabindex,
focus management, a measured 4.5:1 contrast floor across 14 themes × 2
schemes × 5 colours), WCAG 2.2 touch targets, and a documented README.

**Removed deliberately** — scheduling links and the availability engine
(2026-08-07): not competing with Cal.com. Recoverable from history.

## What's actually left

Both structural problems this plan was built around are fixed: events carry
real instants, and `<Kloq>` is an embeddable component rather than an app.

Remaining, in rough order:

1. **Year view** — the last unbuilt view.
2. **Virtualization** — nothing has been measured against thousands of
   events in one range. Measure before optimising; a change that doesn't move
   a number shouldn't ship.
3. **Three settings with UI but no prop** — `showWeekNumbers`,
   `showDeclinedEvents`, `navigationKeys`.
4. **Drop constraints** — `isSlotDisabled` / `canDrop` / min-max date. The
   grid still can't express "no meetings here".
5. ~~**Cross-midnight events are clamped, not split.**~~ ✅ Done. The
   projection emits one placement per calendar day an event's WALL-CLOCK span
   touches, each clipped to its own day and carrying `segment: { i, n }`; `n`
   counts the event's days rather than the visible ones, so ids don't change
   as you scroll and `continuesBefore`/`continuesAfter` — the same vocabulary
   `lib/month-grid.ts` already used for multi-day bars — mean "past midnight"
   rather than "off the edge of the view". Segment ids extend the recurrence
   compound-id scheme rather than inventing a second one: `` `${base}@${i}` ``,
   composing as `master#occurrenceStart@1`, with an unsplit placement keeping
   its id byte for byte.

   The prerequisite, and the more valuable half: **placement ids are branded.**
   `PlacedEvent.id` is a `PlacementId`, `KloqStore.get/update/remove` take a
   `StoreId` (`string & { __placement?: never }` — satisfied by any ordinary
   string and by nothing carrying the brand), and `masterIdOf` is the only
   bridge. It caught the sixth instance of the bug the moment splitting
   landed: `useSelectionController.resolve` looked up `store.get(placementId)`,
   so ⌥-arrow nudge, ⌘C, ⌘D, ⌫ and the 1–5 colour keys would all have
   silently done nothing on an 11pm–1am event. It also caught a live ordering
   bug that predates this work — `resolve` ranked the RESOLVED events by
   placement-id reading order, so every recurring instance got rank 0 and a
   multi-occurrence copy came out in selection order rather than reading order.

   One event is now N nodes as the ordinary case, so `nodesFor`/`entriesFor`
   drive the optimistic-revert spring, history's FLIP replay and the ⌘V
   pop-in; the view-switch snapshot keys off `data-cal-event` and needed
   nothing. A split event is ONE tab stop, one `⌘A` member and one marquee
   hit (`selectionOrder` keeps the first VISIBLE segment, not `i === 0` — an
   event that began the night before the view has no segment 0 on screen),
   while selection HIGHLIGHT is by event key so both halves light up.

   Dragging: grabbing either half moves the whole event. The far side is
   welded to the same `translate()` for the whole gesture (a move is a uniform
   wall-clock shift, so one transform is exactly right for both), and the
   commit is a DELTA rather than an absolute write — writing the dropped
   block's position would have redefined the meeting as the segment. Resize
   handles don't render on a cut edge, and `commitResize` refuses to write one
   even if they did.
6. **Discrete callbacks and an imperative handle** — `onEventClick`,
   `onSlotClick`, `onSelectionChange`, `createEvent`, `scrollTo`.
7. **Verification a machine can't do here** — screen-reader passes, real
   touch devices, the clipboard across browsers. The full ordered checklist is
   [`VERIFY.md`](./VERIFY.md), risk-first: recurrence, then constraints, then
   touch. Nothing in it is answerable by the test suite.
8. **Publish** — offered and **declined on 2026-08-07**: not yet.

   Not an open task; a decision that has been made. The package is staged
   and `kloq` is still free on npm — `npm publish -w kloq` (add
   `--tag next` to claim the name while leaving `latest` free).

   Two things are awkward to change *after* a publish, so settle them first:
   - the **GitHub repo is still `chrono`** while everything else is `kloq`.
     Renaming it re-breaks the `repository`/`bugs` URLs that were just fixed.
   - **VERIFY.md's remaining sections** — screen readers, real touch
     hardware, cross-browser clipboard — are the paths with the least
     evidence behind them. 14 browser tests cover the highest-risk flows;
     a screen reader and an actual phone are what this environment can't
     stand in for.

## Roadmap

### Tier 1 — foundations (blocking; do in order)

1. **Real date model** — `CalEvent.start`/`end` as real instants; `dayIndex`
   becomes a derived view concern. Touches engine, store, lane, ICS, history,
   persistence (needs a migration for the localStorage v1 shape).
2. ~~**Embeddable split**~~ ✅ Done. `<Kloq />` is `h-full` and renders no
   chrome. The app bar is `<Kloq.Toolbar>` / `<Kloq.Nav>` / `<Kloq.Reset>`,
   passed as CHILDREN of `<Kloq>` (so the keyboard-scope ownership test and
   design mode still cover it) and reading a `ChromeProvider` context —
   `useKloq()` is public, nothing is prop-drilled. Breaking: the built-in
   header and the `h-dvh` root are gone; a host now supplies the height box
   and the wordmark.
2b. ~~**Scope the keyboard layer to the component.**~~ ✅ Done.
   `lib/keyboard-scope.ts` holds the shared ownership predicate; both the
   calendar and design mode listen on `document` and act only when the
   calendar owns the keyboard. The subtle part: a strict
   `root.contains(activeElement)` test would have killed the keyboard layer
   for mouse users, because clicking the grid leaves focus on `<body>` — so
   there's a third "unowned" state resolved by whether the last pointer press
   landed inside the root. ⌘K/⌘Z/⌥D are opt-in globals via
   `KloqProps.globalShortcuts` (default `false`).

3. ~~**Config props**~~ ✅ Done. `hourHeight`, `dayStartHour`/`dayEndHour`,
   `snapMinutes`, `snapFineMinutes`, `minEventMinutes`, `locale`, `hour12`
   resolve into one `KloqSettings` (`lib/calendar-config.ts`), shared by
   context and read by the drag engine out of its existing options ref — no
   per-frame work. The clipped range lives entirely in that object:
   `minutesToPx` is window-relative, `durationToPx` is not, and the split is
   invisible at the 0–24 default (which is how it stays easy to get wrong).
   `formatMinutes`/`formatRange`/`resolveView` take an optional trailing
   options argument; with it omitted the en-US output is byte-identical.
   Still on the module defaults: `use-calendar-keys.ts` and
   `event-panel.tsx` (owned elsewhere).
4. **Navigation** — prev/next day/week, `←`/`→` keys, `onDateChange`,
   mini-month picker (`@daypicker/react` is already a dep, unused), and
   auto-advance when a drag hits the edge of the range.
5. **Data contract** — `onRangeChange(visibleStart, visibleEnd)` so a consumer
   with a real backend knows what to fetch. Loading state for a pending range.

### Tier 1b — known API defects (found writing the README, verified)

- **`view` and `date` are not actually controlled.** `viewSetting`/`dateSetting`
  (`calendar-app.tsx:252-256`) are local state that shadows the props after
  mount; the in-app switcher and ⌘K jump-to-day write to them and nothing is
  reported out. A consumer can neither observe nor veto a view/date change.
  Fixed by items 4 and 10 together — do them as one change.
- ~~**The documented Tailwind CSS path doesn't work.**~~ ✅ The misleading
  advice in `src/styles/entry.css` is gone and the README documents only the
  working path (`import "kloq/styles.css"`). If we ever want
  Tailwind users to compose `kloq.css` into their own pipeline, it has to be
  copied into `dist` and added to `exports` first — noted in the file.
- **Mode-conditional props fail silently.** `onUndo`/`onRedo` are ignored in
  uncontrolled mode; `onEventsChange` is ignored in uncontrolled mode. No
  type-level signal. Consider splitting the props union by mode.
- **`CalEvent` should be a discriminated union.** `startMin`/`endMin` are
  required but meaningless when `allDay` (the OOO seed carries `0, 0`), and
  `endDayIndex` is inclusive on the type but exclusive in ICS `DTEND`. Fold
  into item 1 — it's the same refactor.
- **`reset` rejection doesn't revert** through the `onCommit` seam, and
  undo/redo replay (`replaceAll`) bypasses the seam entirely.
- Exported helpers `formatMinutes`/`resolveView` hardcode `en-US` and 12-hour
  time — covered by item 3, but they're public API today.

### Tier 2 — views & time navigation

6. **Views** — the component ships only day / 2–7 / week today.
   - **Month view** — 6×7 cell grid, overflow "+N more", drag between cells
   - **Year view** — 12 mini-months, heat/density per day, click to drill in
   - **Agenda / schedule view** — a chronological list, the mobile default
   - **Multi-week** and continuous/infinite vertical scroll across weeks
7. **Navigation** — prev/next stepping by the *current* view's unit (day, week,
   month, year), `←`/`→` and `PageUp`/`PageDown`, a mini-month date picker
   (`@daypicker/react` is already a dep, unused), a sidebar mini-calendar, and
   auto-advance when a drag reaches the edge of the range. `onDateChange` +
   `onViewChange` so the host can drive and observe both. (Tier 1 item 4 is the
   minimum slice of this; the rest lands here.)
8. **Timezone** — display tz separate from event tz, DST-correct arithmetic,
   a second tz column in the gutter (the demo fakes this today), per-event tz
   on the panel, and "show times in <tz>" as a first-class setting. Depends
   entirely on item 1.

### Tier 3 — the actual calendar-app feature set

The gap between "a very good week grid" and Amie/Cron/Notion Calendar.

9. **Event model** — `location`, `attendees`, `meetingUrl`, `busy | free`,
   `status`/RSVP, `readOnly`, `calendarId`, `recurrence`, `reminders`,
   `attachments`, `visibility`. Rich-text description.
10. **Multiple calendars** — sources with per-source visibility toggles,
    colour inheritance, a sidebar calendar list, default-calendar selection,
    and drag-between-calendars.
11. **Recurrence** — the single largest feature in the list. Three separable
    pieces; ship them in this order.

    **11a. RRULE builder (UI).** Worth doing even before we own expansion —
    it's self-contained, demos beautifully, and it's the part users touch.
    - **Presets first**, custom second: Does not repeat · Daily · Weekly on
      `<day>` · Every weekday · Monthly on day `N` · Monthly on the `<nth>`
      `<weekday>` · Annually on `<date>` · Custom…
    - **Custom builder**: "Repeat every `[N]` `[day|week|month|year]`", then
      - weekly → a `S M T W T F S` day-toggle row (`BYDAY`)
      - monthly → "on day 15" (`BYMONTHDAY`) vs "on the third Tuesday"
        (`BYDAY` + `BYSETPOS`), including **last** `<weekday>` (`BYSETPOS=-1`)
      - yearly → `BYMONTH` + the monthly options
    - **Ends**: Never · On `<date>` (`UNTIL`) · After `[N]` occurrences
      (`COUNT`) — mutually exclusive per RFC 5545
    - **Live human-readable summary** — "Every 2 weeks on Mon, Wed, until
      12 Dec 2026". This is the whole trick: the summary is what people
      actually read, and it doubles as the panel's collapsed state.
    - **Round-trips**: parse an existing `RRULE` string into builder state and
      serialise back out, losslessly for everything the UI can express, and
      degrade to a read-only "Custom rule" chip for anything it can't (never
      silently drop a rule we didn't understand).
    - Pure `lib/rrule.ts` (parse / serialise / describe) so it's unit-testable
      without rendering — this is exactly the layer our test suite is good at.

    **11b. Expansion.** Turning a rule into instances over a visible range.
    **Do not take a dependency on the `rrule` package** — it's heavy for a
    component whose selling point is craft. Ship the seam instead: accept
    pre-expanded instances by default, and expose an optional
    `expandRecurrence(event, range)` hook so a consumer can bring `rrule`,
    their backend, or ours. A hand-rolled subset covering the builder's own
    output is a reasonable v1.

    **11c. Instance semantics.** `EXDATE` exceptions, per-instance overrides
    (`RECURRENCE-ID`), and the **"this event / this and following / all
    events"** scope dialog on both edit and delete. This is where recurrence
    gets genuinely hard, and where the drag engine meets it: dragging one
    instance of a series has to ask the scope question *after* the drop, with
    the option to spring back on cancel.

    Also: the panel needs the instance stepper Notion has (`‹ Every week on
    Mon ›`) to walk between occurrences without leaving the panel.
12. **Invites & attendees** — RSVP accept/decline/tentative, organiser vs
    guest permissions, optional guests, guest list privacy, and the
    "N guests, M accepted" summary.
13. **Scheduling intelligence** — free/busy overlay, conflict/double-booking
    detection, a "find a time" assistant, travel-time and buffer blocks,
    working locations, and OOO/focus-time event types.
14. **Reminders & notifications** — per-event alerts, defaults per calendar,
    and the seam for a host to actually deliver them.
15. **Import / sync seams** — ICS *import* (only export exists today) and
    whole-calendar export. The component should NOT own Google/Outlook/CalDAV
    sync, but it must expose the data contract that makes it possible:
    `onRangeChange` fetching, a stable event identity, conflict resolution on
    the optimistic seam, and an offline/pending state per event.
16. **Natural-language quick add** — "lunch with sam tomorrow 1pm" parsed into
    a draft. An Amie/Notion hallmark and a very high-leverage demo moment.
17. **Constraints** — `isSlotDisabled` / `canDrop` / min-max date; the engine
    must be able to refuse a drop and spring back.
18. **Callback surface** — `onEventClick`, `onEventDoubleClick`, `onSlotClick`,
    `onSelectionChange`, `onViewChange`, discrete create/update/delete
    alongside the bulk `onEventsChange`. Public imperative handle
    (`createEvent`, `selectEvent`, `setView`, `scrollTo`).

### Tier 4 — interaction & polish

19. **Context menus** — coss `context-menu`, vendored into the package.
    Event/chip: Edit, Duplicate, inline colour row, Copy as ICS, Delete with
    `Kbd` hints. Empty grid: New event here (snapped), Paste, Jump to now, view
    switches. Opens pointer-origin-correct; every action routes through store
    commits so undo/redo covers it.
20. **Copy / paste** (`⌘C`/`⌘V`/`⌘D`) and **multi-select** (shift-click,
    marquee) with bulk move/delete.
21. **Search / filter** events — across the whole store, not just the visible
    range, surfaced through ⌘K.
22. **Mobile & touch** — long-press to create, touch-sized handles, responsive
    collapse to day/agenda view. The 8px resize handles are under the WCAG 2.2
    target minimum.
23. **Density & zoom** — compact/comfortable, adjustable `hourHeight` as a
    live control rather than a build-time constant.
24. **Performance** — virtualize the grid and the event layer. Nothing here has
    been measured against thousands of events; a real calendar hits that.
25. **Integration pass** — everything together: demo toggles into ⌘K, revert
    spring verified visually, theme × time-shade, shortcut collisions.

### Tier 5 — ship quality (before publish, not after)

26. **Tests** — the pure layer is now covered (133 tests: view resolution,
    overlap clustering, ICS, store/history). Start with the pure layer (view resolution,
    overlap clustering, ICS, store/history reducers), then engine-level
    gesture tests.
27. **A11y** — full audit done; findings below, ranked. Release blockers:
    - **Grid is semantically invisible.** Event blocks (`event-block.tsx:92`)
      and chips (`all-day-chip.tsx:41`) are bare `div`s — no role, no
      `tabIndex`, no accessible name, no `aria-selected` (selection is `ring-2`
      colour alone). Tab skips the entire calendar. Fix with a roving-tabindex
      grid/list + `aria-label` from title + day + `formatRange` — *not*
      `role="application"`.
    - **Event panel is an unlabelled dialog** (`event-panel.tsx:284`) — no
      `role`, no focus move in, no focus restore out; after delete focus is
      lost to `<body>`. Its Escape is on `window`, so one Escape closes it
      *and* the ⌘K dialog.
    - **No live regions at all.** Needs one polite + one assertive node and an
      `announce()` helper on the commit path, covering drag/keyboard commit,
      create, delete, undo/redo, view/date change, colour change, and
      (assertive) optimistic-revert failure.
    - **⌘K dialog has no accessible name** (`kloq-command.tsx:164` — no
      `DialogTitle`; the shortcuts overlay does this right at `:74`).
    - **Design-mode overlay is `aria-hidden` but focusable**
      (`design-mode-overlay.tsx:540`) — wraps a Switch, Slider, and 10+
      buttons. Keyboard reachable, screen-reader silent: WCAG 4.1.2 failure.
      Also: no Escape to exit, no `isTyping` guard on ⌥D.
    ~~`+N more` overflow chips unreachable~~ ✅ both the all-day lane and
    month view now use a real focusable button opening a popover.
    Pre-1.0: reduced motion suppresses the *only* failed-commit signal
    (`calendar-app.tsx:309`); keyboard has no Delete, no start-edge resize, no
    all-day toggle (all-day is pointer-only), no ⌘D duplicate; `+N more`
    event text colour (`event-block.tsx:12-51`)
    is hardcoded Tailwind over theme-token backgrounds with no contrast
    guarantee across 5 colours × 7 themes × 2 modes, worsened by `opacity-60`
    on the time label and the past-shade wash; focus unmanaged across view
    switch/create/undo; drag ghost clones aren't `aria-hidden`
    (`use-drag-engine.ts:1098`).
    Nice to have: two unguarded WAAPI sites (`use-calendar-keys.ts:175`,
    `event-panel.tsx:165`) — every other animation honours reduced motion;
    theme swatches should be a `radiogroup`; 8px resize handles are under the
    WCAG 2.2 target minimum (fold into item 16).
28. **Docs** — package README with prop tables and slot recipes, demo landing
    copy, GIF/video capture.
29. **npm publish** — explicitly gated on Sean saying go.
30. **Launch thread** — design mode toggled mid-drag, the promotion morph,
    chaos panel at 50% failure, theme swap crossfade.

## Reference teardown — Notion Calendar

Pulled from screenshots of the real thing (2026-08-07). Everything here is a
concrete todo; items already tiered above are marked. This is the bar for
"fully functional", and most of it is component surface, not app chrome.

### Shell & sidebar

- Collapsible left sidebar with a collapse toggle, **search**, and a compose
  (new event) button
- **Mini-month picker** with prev/next chevrons, today badged, adjacent-month
  days dimmed → Tier 2 item 7
- **Account grouping**: multiple calendar accounts, each with its own calendar
  list (`sean@cal.com` Default, `Cal.com`, `Team`, `Holidays in United
  Kingdom`, `Who is out`), per-calendar colour dot and visibility toggle,
  a **default calendar**, and "Add calendar account" → Tier 3 item 10
- **External event sources** ("Add Notion database") — argues for a generic
  *event source* plugin seam rather than hardcoded providers → Tier 3 item 15
- **"Meet with…"** scheduling assistant input → Tier 3 item 13

### Top bar

- View dropdown + **Today** button + prev/next chevrons stepping by view unit
- Month + year title reflecting the visible range
- Timezone label (`BST`) in the gutter corner, plus a **`±` control to add a
  second timezone column** — we fake dual-tz in the demo today → Tier 2 item 8

### Grid

- **All-day lane that collapses/expands** with a control, and handles *many*
  stacked multi-day spans (the screenshot has 8+). Ours caps at `MAX_ROWS`
  (`all-day-lane.tsx:91`) and renders a `+N more` count — but that count is a
  `pointer-events-none` span, so the hidden chips are unreachable by mouse,
  keyboard, or screen reader. Needs to become a real expander.
- **Now-line carries a time label** in a red pill in the gutter (`7:57 AM`)
- **Today's column header badged**, not just tinted
- **Emoji and avatars inline in event titles** — argues the title should
  render rich content, not just text
- **Marquee multi-select** — "Drag to select multiple events" → Tier 4 item 20

### Event panel — the biggest gap

Ours has title, description, colour, time. Notion's has all of:

- **Event type selector** (Event / Task) — tasks-on-calendar is an Amie/Notion
  hallmark and a genuinely different block type
- **Duration shown inline** next to the range (`30min`, `1h 30min`)
- Explicit **All-day / Time zone / Repeat** toggles on the create form
- **Per-event timezone** with a revert affordance → Tier 2 item 8
- **Recurrence summary** (`Every week on Mon`) with **chevrons to step through
  instances** → Tier 3 item 11
- **Participants**: count + RSVP tally (`8 participants, 7 yes, 1 awaiting`),
  avatars with status badges, **Organiser** role, "See all N", **own RSVP as
  Yes/No/Maybe**, mail-all, and **rooms/resources** alongside people
  → Tier 3 item 12
- **"Propose new time"** → Tier 3 item 13
- **Conferencing** — attached Google Meet with a room code; needs a provider
  seam, not a hardcoded integration
- **Meeting notes** + an AI-notes hook — pure seam for us
- **Links and attachments** → Tier 3 item 9
- **Calendar assignment** with colour dot → Tier 3 item 10
- **Busy/free** and **visibility** (default/private/public) → Tier 3 item 9
- **Reminders** with offsets (`10min before`) → Tier 3 item 14

### View menu & view settings

- View dropdown: Day (`1`/`D`), Week (`0`/`W`), **Month** (`M`), and a
  **Number of days** submenu going to **9 days** with `2`–`9` shortcuts plus
  "Other…". **Our `KloqView` hard-clamps to 2–7** (`calendar-types.ts`
  `Math.max(2, Math.min(7, …))`) — a real, arbitrary limitation to lift.
- **Hide weekends** (`⇧⌘E`)
- **Hide declined events** (`⇧⌘D`) — needs RSVP status first
- **Week numbers** toggle
- **Start week on…** as a *setting*, not just a prop
- **Zoom hours in / out** (`⇧⌘.` / `⇧⌘,`) and **Default hour size** (`⇧⌘0`)
  — live `hourHeight`, which Tier 4 item 23 covers
- **Left-align today in view** (`⌥T`) — a scroll/alignment mode
- **Select all visible** (`⌘A`)
- **Collapse all-day section** (`⇧⌘A`)
- **Hide sidebar** (`` ` ``)

### ⌘K as the complete surface

The strongest principle in these screens: **every single setting and action is
in ⌘K, grouped, with its shortcut shown** — Calendar, Navigation, Time zones,
App, Calendars, View. Ours has a subset. Worth adopting wholesale as a rule:
*if it's an action, it's in ⌘K.*

Actions ours lacks: Go to date… (`.`), Go to today (`T`), Meet with… (`F`),
Show teammate calendar… (`P`), **Travel to time zone…** (`Z`), Show additional
time zones…, Set theme… (ours lists themes flat — a nested picker scales
better now that there are 14), and per-calendar **Hide "<name>" calendar**.

### Scheduling links (very on-brand)

- **Create recurring scheduling link…** and **Create one-off scheduling
  link…** (`S`). This is Cal.com's core primitive; a calendar component that
  can express availability windows and emit a booking link is a genuinely
  differentiated seam.

### Settings surface

- A real settings dialog: **General** (calendar view toggles, start-week,
  navigation key behaviour, meeting definition, language), **Profile**,
  **Notifications**, **Conferencing**.
- **Calendar accounts** section: per-account default conferencing, default
  workspace, the calendar list with colours and a **Default** badge, and
  disconnect.
- "Events with participants are considered meetings" — a derived **meeting**
  concept distinct from a plain event.
- **Context panel**: show the upcoming meeting N hours ahead.
- **Language** — i18n, which Tier 1 item 3 only partly covers.

### Integrations: mock, not real

Confirmed direction — the component must not own Google/Outlook/CalDAV auth.
Ship a **provider seam** (`registerCalendarSource()`, mirroring the existing
`registerNetworkSim()`), and have the demo register **mock accounts** with
fake calendars, colours, and a Default badge. That proves the multi-account /
multi-calendar / conferencing / scheduling-link surfaces end to end without a
single real OAuth flow, and keeps the published package dependency-free.

### New todos this teardown adds that weren't in the roadmap

- Event **type** system (Event vs Task) and task-specific rendering
- **Rooms / resources** as first-class attendees
- **Conferencing provider seam** (generate/attach/join a meeting link)
- **Meeting-notes seam**
- **Duration display** and duration-first editing
- **All-day lane overflow + collapse** (also fixes a real dropped-chip bug)
- **Now-line time label** in the gutter
- **Rich event titles** (emoji/avatar inline)
- **Multi-account** grouping above multi-calendar
- **Visibility** field
- **Lift the 2–7 day clamp** on `KloqView` (Notion goes to 9 + arbitrary)
- **Hide weekends / declined events / week numbers** toggles
- **Live hour zoom** with shortcuts, and a "left-align today" scroll mode
- **Scheduling links** (recurring + one-off) — the Cal.com-shaped seam
- **Settings dialog** + a **context panel** for the upcoming meeting
- **`registerCalendarSource()`** provider seam, exercised by mock accounts in
  the demo — no real OAuth in the package, ever
- **⌘K completeness rule**: every action and setting reachable there
- **RRULE builder** with presets, a custom builder, `UNTIL`/`COUNT` ends, and
  a live human-readable summary — see Tier 3 item 11a

## Backlog (discussed, not scheduled)

- Move-drag into the lane promoting a timed event to all-day (create-only today)
- Sat→Sun wrap for spans under `weekStartsOn: 0` (renders clamped)
- Cross-midnight follow-ups: the engine previews only the grabbed segment
  during a RESIZE (the far half catches up on commit), and the marquee's
  pre-drop outline paints only the lead segment
- Overlap columns animating into the split
- Infinite/continuous scroll across weeks; multi-week view
- Cross-posting the calendar as a devl.dev showcase entry

## Working agreements

- Micro-perfection bar: every interaction detail gets the full treatment
  (threshold, snap easing, springs, reduced-motion alternative) and lands a
  design-mode pin when it's novel
- coss components only for UI surfaces; tokens only, no hardcoded colors
- Engine discipline: pointer capture, one rAF loop, direct DOM writes,
  commit to React on drop; WAAPI for anything design mode should sample
- New public props/callbacks land with a README entry in the same commit
