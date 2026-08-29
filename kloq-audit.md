# kloq — code-quality audit

_Read-only audit of `packages/kloq/src`. 2026-08-29. Nothing was changed._

## The numbers

| | |
|---|---|
| Source | 37,503 lines / 117 files (excluding tests + benches) |
| Comment lines | ~8,150 (**22%**); 14 files are 35–53% comment |
| Files over 1,000 lines | `use-drag-engine.ts` 3,091 · `calendar-app.tsx` 2,540 · `event-panel.tsx` 1,811 · `rrule.ts` 1,082 · `calendar-types.ts` 1,027 |
| Single functions over 1,000 lines | `useDragEngine` (2,561) · `CalendarAppInner` (~1,920) · `EventPanel` (1,360) |
| `eslint-disable` | 21 (all `exhaustive-deps` or `set-state-in-effect`) |
| `index.ts` exports | ~409 symbols; the docs site uses 11 |
| History-narrating comments ("used to", "previously", "no longer"…) | 50 hits |
| TODO/FIXME/HACK | 1 — the real TODOs are hidden in prose ("see the report", "PLAN.md 11b", "Tier 4 item 23", "not wired yet") |
| Tests | 45 files / 16.5k lines — **all on pure `lib/` modules**. `use-drag-engine`, `calendar-app`, `event-panel`, `use-selection`, `use-calendar-keys`, `kloq-command` have **zero unit tests**; only the two Playwright specs touch them |
| `prefers-reduced-motion` matched inline | 21 places |

Verdict: the *pure* half (`lib/`) is well-tested and mostly fine apart from
comment volume. The *React* half is three god-objects with hand-rolled state
plumbing, near-zero tests, and every closure rebuilt per render. That is where
"vibe coded" is true, and it's also where refactoring is riskiest.

## The five refactors that matter most

1. **Lift the drag engine out of React.** `useDragEngine` is a 2,561-line
   closure with ~60 nested functions re-created every render and then frozen
   by `useCallback(..., [])` + `eslint-disable`. It is a class pretending to
   be a hook. Make it `createDragEngine(getOpts)` in `lib/drag-engine/`,
   instantiate once in a `useRef`; the hook becomes ~40 lines. Split by
   gesture (create / move / resize × grid / lane) behind one
   `GestureHandlers<D> = { start, engage, frame, render, finish }` table so
   the three 6-way `if (d.kind === …)` chains disappear. Then the six copied
   `finish*` tails (~450 lines) collapse into one `settle()`.
2. **Break `CalendarAppInner` into hooks.** 35 props, 48 hook calls, 14 refs,
   6 lint suppressions, a 250-line `useDragEngine({...})` literal, a 72-line
   arrow inside JSX. Concrete split in §B. The keystone is
   `usePlacementCommits` + one `placementPatch()` helper: the cross-midnight
   "delta not absolute" rule is currently implemented four times and the
   split-segment announcement math three times.
3. **One store per `<Kloq>` instance.** Today: 8 nested contexts, an external
   event store, a module-global calendar-sources registry (two `<Kloq>`s
   share it), a mutable "seam" bag, `newId` zeroed by hand in 8 places, a
   `speakingSelection` decorator that half the call sites bypass, and six
   refs mirroring state (`switchViewRef`, `projectedRef`, `rangeCb`,
   `lastWhere`, `lastRoving`, `lastCount`). Replace with a
   `useSyncExternalStore`-backed `createKloqStore()` holding
   `{events, selection, newId, view, date, lastStep, commandOpen}` with pure
   reducers; controlled props sync in via one effect. Keep `Settings`,
   `Slots`, `Announce`, `RecurrenceScope` as contexts.
4. **Split `EventPanel`.** 19 refs / 10 effects group cleanly into
   `useAnchoredPanel`, `useFollowDrag`, `usePanelKeys`, `useTimeEdit`,
   `useGuestDraft`, and the *already-existing* `use-recurrence-scope.tsx`
   which the panel re-implements. Detail in §C.
5. **Cut comments by ~60% and trim the public API.** Delete every history
   sentence and tracker reference; cap file headers at ~3 lines; move the
   genuine "why" essays (constraints' three rules, projection split rules,
   zone semantics, live-region rationale) to one `docs/architecture.md`.
   Trim `index.ts` to the documented surface (§B.5).

Before any of 1–4: **write characterization tests.** The engine and app have
none. At minimum, jsdom tests for `use-selection`, `use-calendar-keys`
(`nudgePatch` is pure arithmetic once extracted), and the `placementPatch`
rule; keep the Playwright specs green throughout.

## Cross-cutting duplication (make these `lib/` modules first — cheap wins)

| New module | Replaces |
|---|---|
| `lib/springs.ts` | `springLinear`, `SPRING*`, `KEYBOARD_SPRING*`, `RESIZE_SPRING` currently living in the drag engine and imported from it by 6 unrelated files; `prefersReducedMotion()` (21 inline matches, 5 local `reducedMotion()` helpers); the `cubic-bezier(0.2, 0.8, 0.2, 1)` literal ×5+ |
| `lib/use-latest.ts` | the "ref synced to latest prop" idiom hand-written in `use-drag-engine`, `use-selection`, `use-marquee`, `use-calendar-keys`, `event-panel` ×4, `week-grid` ×2, `all-day-lane` |
| `lib/use-escape-capture.ts` | byte-identical capture-phase Escape effects in `calendar-field`, `reminder-field`, `rrule-builder` |
| `lib/event-text.ts` | `eventTitle()` (`title \|\| "Untitled"` ×9), `eventAriaLabel()` (4 assemblies), `plural(n, "event")` (×7), `FULL_DATE` formatter (×3 identical literals + one raw `toLocaleDateString`) |
| `lib/roving.ts` (exists, unused) | `rovingTabIndex` ternary inlined in `week-grid`, `all-day-lane`, `agenda-view`; `month-view` defines its own |
| `lib/auto-scroll.ts` | `EDGE_ZONE`/`EDGE_MAX_V` duplicated between `use-drag-engine` and `use-marquee` with *different* ramps |
| `calendar/event-surface.ts` | chip class stack + `left: calc(x% + 2px)` geometry copied across `event-block`, `all-day-chip`, `month-view` with magic 2/5 vs 3/6 |
| `calendar/use-event-activation.ts` | identical `ref/onPointerDown/onClick/onKeyDown` block in `event-block` and `all-day-chip` |
| `calendar/field-kit.tsx` | `GHOST_ROW` ×3 (already drifted), trigger markup ×3, read-only row ×3, popup body ×3 across the three field components + `GHOST_FIELD` in the panel |
| `<CalendarMenus>` | context-menu wiring copied into `month-view` and `agenda-view` because `useCalendarContextMenu` resolves slots by geometry — give it a `resolveSlot(e)` option |
| `<OverflowPopover>` / `<DayButton>` / `<Segmented>` / `<IconButtonWithHint>` / `<ColorDot>` | "+N more" ×2, day-drill button ×4, segmented control ×3 (one lacks roving), tooltip icon button ×6, colour swatch via inline style ×6 |

## A. Drag engine + interaction hooks

Files: `use-drag-engine.ts` (3,091), `use-selection.ts`, `use-marquee.ts`, `use-calendar-keys.ts`, `lib/craft-bus.ts`.

### Comments (21–30% per file)
- `use-drag-engine.ts:111-136` — 26-line essay on why the touch threshold is 12px, citing base-ui internals — one line per constant.
- `:598-615` — 18-line "three rules" manifesto inside the hook body — docs.
- `:885-896` — "Promotion used to fire on any column crossing…" — delete.
- `:1111-1121, 1144-1148, 1221-1229, 1254-1262, 1270-1283` — five stacked docblocks for the long-press affordance — one section header.
- `:2981-3001, 3012-3019` — 29 lines of product-tradeoff prose on a 14-line listener.
- `:3070-3082` — 13-line JSDoc on a one-line function.
- `use-calendar-keys.ts:270-276, 321-324, 348-353, 393-396, 421-428, 440-443, 496-504, 532-536` — eight rationale blocks inside one 290-line handler.
- `use-selection.ts:185-189, 200-205, 295-305, 370-383` — paragraphs restating what named functions do.
- History narration to delete: `use-drag-engine.ts:516, 704, 891, 3013`; `use-selection.ts:87, 482`.

### Size
Functions > 80 lines: `useDragEngine` 2,561 · listener effect 201 (`2868-3068`) · `finishMove` 162 · `onEventPointerDown` 145 · `finishResize` 117 · `renderDraft` 106 · `engage` 92 · `finishLaneResize` 90 · `finishCreate` 88 · `onKey` 290 (`use-calendar-keys.ts:241-530`, the entire hook is one `useEffect`).

Proposed layout — `lib/drag-engine/`:

| File | Contents | From |
|---|---|---|
| `lib/springs.ts` | spring constants, `springLinear`, `prefersReducedMotion` | 64-106, 138-140 |
| `types.ts` | six `*Drag` interfaces, `Drag`, `Shared`, `CommitResult`, `DragEngineOpts` | 144-354, 454-528 |
| `dom.ts` | `capturePointer`, `setTransformAll`, `animateAll`, `springHomeFrom`, `liftFrom`, `makeGhost()` (dedupes 4 `cloneNode` blocks), `blockHeightPx()` (7 sites) | 90-98, 387-452, 1586-1595 |
| `geometry.ts` | `dayFromX`, `spanPx`, `colStyles()` (formula ×4), `ease()` (lerp ×6), `nearestAligned` | 583-596, 1338-1362 |
| `constraints.ts` | `askAllowed` probe cache (typed key instead of hand-built strings ×7), `holdIfRefused()` (block ×4), `guardRelease` | 617-691, 861-883 |
| `press.ts` | long-press affordance | 111-136, 695-725, 1123-1268 |
| `guides.ts` | alignment guides | 1300-1335 |
| `gesture-create.ts` / `gesture-move.ts` / `gesture-resize.ts` | each `{start, engage, frame, render, finish}` for grid + lane | 771-1109, 1366-1796, 2130-2864 |
| `engine.ts` | `createDragEngine(getOpts)`: `Shared`, rAF loop, `engage`, `cleanup`, pointerdown starters, `attach()/detach()`, `cancel()` | 530-566, 727-767, 1800-2117, 2868-3068 |
| `calendar/use-drag-engine.ts` | ~40 lines | — |

`use-calendar-keys.ts`: split `onKey` into `dispatchClipboard`, `dispatchNudge`, `dispatchWalk`, and a pure, testable `nudgePatch(selected, key, mods, g)` (`404-487` is pure arithmetic; its three clamp expressions become one).

### Hooks / state
- `:1885-2117` — three pointerdown handlers `useCallback(..., [])` + `eslint-disable` capture first-render closures — fixed by the factory.
- `:3043-3048` — `cancelRef` exists only to smuggle `cancelDrag` out of an effect — becomes a method.
- `:310-339` — `Shared` mixes per-gesture fields (`press`, `holdSpan`, `scale`, `refused`, `alignCands`) with cross-gesture ones; `cleanup` resets seven fields by hand — move per-gesture fields onto `Drag` so cleanup is `s.drag = null`.
- `:1900-1907, 1944-1951, 2004-2011` — same 8-line "reset for new pointer" ×3 — `beginGesture(e)`.
- `:659-662, 2172, 2192, 2252, 2277-2280` — `document.body` data-attributes written from six places — `setBodyMode()`.
- `:1984-1999` — `readOnly` attaches ad-hoc `pointerup` listeners outside the engine — model as `kind: "click"`.
- `use-selection.ts:206-214` — derived value computed in render then `setState` *during render* when it differs — make `live` the only value.
- `use-selection.ts:223-241`, `use-calendar-keys.ts:169-205` — WAAPI animation helpers (`popIn`, `applyAnimated`) inside state hooks — `lib/animate.ts`.
- `use-calendar-keys.ts:333-344` — key handler queries the panel's DOM to animate a swatch — emit an event; the panel animates itself.
- `craft-bus.ts:40-63` + `design-mode-provider.tsx:45,60` — module singleton whose `enabled` flag is mirrored in React state — give the bus `subscribe/getSnapshot` for `useSyncExternalStore`.

### Duplication
- `:2414-2864` — four `finish*` bodies repeat release-guard → cleanup → cancelled-spring / commit-spring → `landCommit` (~450 lines) — `settle({node, siblings, from, to, cancelled, onRest, commit})`.
- `:2176-2188` = `:2201-2213` byte-identical ghost clone incl. comment; `:958-965` ≈ `:1635-1641`.
- `:2338-2341` = `:2392-2395` identical `onCanvasClick` payloads.
- `:1843-1868`, `:2917-2951` — 6-way `if/else` on `d.kind` picking a function ×3.
- `use-calendar-keys.ts:214-239` vs `510-514` — `timed` sort computed twice per keystroke.
- `use-selection.ts:247-257` vs `263-284` — `resolve`/`resolveForCopy` both build the rank map.

### Dead
Unused exported types: `DragEngineOpts`, `PasteAnchor`, `NudgeDelta`, `SelectionControllerOptions`, `MarqueeOptions`, `MarqueeHandle`, `PlacedEventPatch`, `CalendarKeysOpts`. `isAppleLike` exported, used locally. `isTyping` (`use-calendar-keys.ts:150-152`) is an alias of `isTypingEvent` with a 5-line docblock. Orphan docblock at `use-drag-engine.ts:481`.

## B. `calendar-app.tsx` + state layer

Files: `calendar-app.tsx` (2,540), `store-context.ts`, `settings-context.ts`, `constraints-context.ts`, `live-region.tsx`, `use-recurrence-scope.tsx`, `lib/calendar-store.ts`, `lib/calendar-config.ts`, `lib/calendar-sources.ts`, `lib/projection.ts`, `lib/selection.ts`, `index.ts`.

### Comments (24–56%)
- `calendar-app.tsx:1276-1304` — 28-line story of a past data-loss bug — two lines + changelog.
- `:1666-1703` — 12-line history of why ⌫ was a no-op, "(see the report)".
- `:161-347` (`KloqProps`) — `ssr` (308-336) and `showDeclinedEvents` (279-292) are multi-paragraph; `globalShortcuts` docblock (246-252) is orphaned above `responsive` while the real prop at 275 has none.
- `:783-808` — three stacked block comments before one `useIsClient()`.
- `:1453-1520` — 30 comment lines inside a 65-line callback, restating a rule repeated at 1577-1590 and 1947-1960.
- `lib/calendar-sources.ts:397-416` — "It used to be the other way round…".
- `lib/projection.ts:29, 82-84, 237-268` — "(PLAN.md 11b)", "noted in the report", "The other edge used to be…".
- `lib/calendar-config.ts:1-34, 76-82` — header narrates what "used to be module constants"; "Tier 4 item 23".
- `live-region.tsx:3-31`, `use-recurrence-scope.tsx:3-35`, `settings-context.ts:3-19`, `constraints-context.ts:3-25` — 18–33-line headers on 16–135-line files; "There were none." is a changelog sentence.

### Size — proposed split
`CalendarAppInner` (`617-2540`): 35 props, 59 imports, 356-line JSX return.

| New file | Moves | From |
|---|---|---|
| `kloq-props.ts` | `KloqProps`, `InnerProps`, `viewLabel`, `hasDeclined` | 152-361, 574-612 |
| `view-morph.ts` | `captureSnapshot`, `playViewMorph`, `playRangeSlide` (pure DOM) | 363-467 |
| `use-view-navigation.ts` | controlled/uncontrolled view+date, `switchView/jumpToDay/openMonth/step/goToday`, `lastStep`, `range`, `onRangeChange`, morph layout effect | 699-760, 1080-1265 |
| `use-event-store.ts` | seam ref, `InternalStore`/`controlledStore`, hydrate, `useHistory` gated on `!controlled` | 674-695, 1077-1079, 2086 |
| `use-visible-events.ts` | sources, `visibleEvents`, `coloured`, `projected`, `density` | 802-873, 1200-1213 |
| `use-placement-commits.ts` | `commitPlacement`, `toggleAllDay`, `onMoveByDays`, keyboard `updateEvent`, **new `placementPatch()`** | 1305-1388, 1813-1854, 1924-2064, 2246-2318 |
| `drag-commit-handlers.ts` | the `useDragEngine({...})` options literal | 1398-1637 |
| `use-focus-follow.ts` | `focusEvent`, roving-follow, count announce | 955-1003 |
| `use-revert-animation.ts` | `handleReverted` | 1006-1075 |
| `use-quick-create.ts` | `quickCreate`, `slotAtPointer`, `onCanvasDoubleClick` (currently duplicates `slotAtPointer`) | 1751-1810, 1856-1910 |
| `time-grid-surface.tsx` | header + lane + scroller + grid + SSR script + jump-to-now | 2323-2428 |
| `calendar-app.tsx` | composition only, ~350 lines | — |

### Hooks
- `:712-719, 1098` — `switchViewRef` exists because `switchView` is declared 380 lines later.
- `:1273-1274, 1098` — refs assigned **during render** (unsafe under concurrent rendering).
- `:983-990, 994-1003, 1251-1262` — `lastRoving`/`lastCount`/`lastWhere` refs diffing previous state inside effects — announce at the mutation site instead.
- `:1224-1243` — `rangeCb` ref + two effects + `eslint-disable` to call `onRangeChange` — one effect keyed on primitives + `useLatest`.
- `:1077-1079` — deps-less effect mutating `seam` every render.
- `:2086-2125` — mount layout effect does hydrate + stagger animation + scroll — three concerns.
- `:747-758, 769-781, 858-874` — three `useMemo`s with `eslint-disable`, keyed on derived strings.
- `:1646-1659` vs everything else — `withHistory/undo/redo` unmemoised while siblings are `useCallback`; `select` (2136) and inline arrows (`onMoveByDays`, `onSelectEvent`, `onEditTime`, `getAnchor`) defeat child memoisation.

### State
- `:2184-2188` — five nested providers + three in the wrapper = 8 contexts.
- `:1666-1745` — `speakingSelection` decorator; raw `selection.clear()` still called at `1086, 1104, 1116, 1141, 1159, 1411, 2161, 2501`, skipping announcements.
- `:686-693` — `controlledStore` facade rebuilt every host render, methods close over stale `events` (the store's own doc at `calendar-store.ts:307-313` admits `add` in a loop loses data).
- `:1131-1133` — `pendingSlide` ref duplicates `lastStep` state.
- `lib/calendar-sources.ts:140-158` — module-global registry; `newEventCalendarId()` (604-606) reads it from non-React code although the component already computes `onDefaultCalendar`.
- `constraints-context.ts` — `ConstraintsProvider` has zero call sites; `time-shade.tsx:86` always reads `EMPTY_SCOPE`. Wire it or delete it.
- Prop drilling: `projected.all`, `view`, `selectedId`, `registry` threaded into ~8 consumers; `calendar-app.tsx:2387` passes 19 props to `WeekGrid`, 12 to `AllDayLane`; `chrome.tsx:128-146` forwards 11 values from `useKloq()` into `CalendarNav` — put view constants on a `ViewContext`, let `CalendarNav` call `useKloq()` itself.

### Public API (`index.ts`, ~409 exports, 11 used)
- Deprecated `LEGACY_STORAGE_KEY` re-exported; its replacement `LEGACY_STORAGE_KEYS` isn't.
- Internals exported: `isV2Event`, `migrateV1`, `PAYLOAD_VERSION`; `craftBus`/`DragFrame` (belong on `kloq/design-mode`); `occurrenceKey`, `segmentKey`, `nodeFor`, `entriesFor`, `withoutSegment` (id-encoding + DOM registry); `resetLocalZoneCache` (test hook), `toMs`, `zonedDate`; `springLinear`, `useIsClient`, `GutterDateProvider`; year-grid rendering constants; ICS parser internals (`unfoldICS`, `parseContentLine`, …); 17 pure selection functions (partial slice — `remapSelection` missing).
- Naming: three prefixes for one domain (`KloqStore`/`CalEvent`/`PlacedEvent`), `useKloqStore` vs `useCalendarSources`, `PlacedOccurrence` duplicates `PlacedEvent` (projection's own comment says fold it). Internal component is `CalendarApp`, public is `Kloq` — rename the file.

### Duplication / dead
- Split-segment "where did the event land" IIFE ×3 (`1496-1518, 1614-1633, 2021-2049`); segment-delta commit rule ×4; `pendingMorph.current = captureSnapshot(); selection.clear(); setNewId(null)` ×5; `reset` ×2 (`2159`, `2500`); `onClose`/`onCancel` ×2; `commit()`/`add/update/remove` duplicated between `InternalStore` and `controlledStore` (`calendar-store.ts:422-429` vs `525-532`).
- `calendar-sources.ts:487-492` one-line wrapper used once; `:31-40` `CalendarColor = EventColor`; `selection.ts:117-121` trivial wrappers.

## C. UI: panel, menus, fields, views

Files: `event-panel.tsx` (1,811), `kloq-command.tsx`, `rrule-builder.tsx`, `event-context-menu.tsx`, `settings-dialog.tsx`, `calendar-list.tsx`, `calendar-field.tsx`, `reminder-field.tsx`, `month-view.tsx`, `week-grid.tsx`, `year-view.tsx`, `agenda-view.tsx`, `all-day-lane.tsx`, `event-block.tsx`, `nav.tsx`, `chrome.tsx`, `multi-tz-gutter.tsx`, `time-gutter.tsx`, `shortcuts-overlay.tsx`.

### Comments (9–44%; `time-gutter` 44%, `multi-tz-gutter` 38%, `event-block` 28%)
- `event-panel.tsx:400-472` — 73-line props interface, 60 lines prose; `onToggleAllDay` narrates "Promotion used to be a mid-drag gesture…".
- `:955-972` — 18-line essay above a 7-line effect. `:143-153` — 11-line design essay for a class string.
- `settings-dialog.tsx:3-27` — 25-line header with three manifestos ("**No Select, no RadioGroup.**").
- `rrule-builder.tsx:3-22`, `reminder-field.tsx:3-18`, `calendar-field.tsx:3-24` — the same "three rules of the house" pasted three times.
- `kloq-command.tsx:3-25` — quotes a "Notion Calendar teardown"; "a flat list of 14 themes stopped scaling".
- `time-gutter.tsx:7-45` — 39-line interface for 6 fields.
- `event-block.tsx:49-58, 209-213` — "Selection used to be a single id…", "The time label used to be `opacity-60`…" inside JSX.
- More history: `calendar-field.tsx:140-144, 214-216`; `event-context-menu.tsx:426-431`; `chrome.tsx:281-285`; `multi-tz-gutter.tsx:239-260`; `week-grid.tsx:262-265` ("exactly as before").
- Restating: `{/* location */}`, `{/* footer */}` (`event-panel.tsx:1120, 1454, 1482, 1740`).

### `EventPanel` split (474-1811 → ~250 lines)
19 refs by concern: positioning (`wrapRef, posRef, mountedRef`), live drag labels (`timeRef, dayRef, durRef, liveRef`), time edit (`timeInputRef`), field focus ×7, "latest prop" mirrors ×3 (`restoreRef, cancelRef, eventRef`).

| New file | From |
|---|---|
| `event-panel/attendee-chip.tsx` | 221-346 |
| `event-panel/rows.tsx` (`PropertyRow`, `ReadOnlyRow`, `GHOST_FIELD`, `formatDuration`) | 143-216, 348-398 |
| `use-anchored-panel.ts` (pos, mount/morph, scroll/resize, ResizeObserver) | 119-129, 762-876 |
| `use-follow-drag.ts` (craftBus subscription + settle) | 878-951 |
| `use-panel-keys.ts` (focus-new, announce, restore, Escape, ⌘⇧E) | 135-141, 973-1050 |
| `use-time-edit.ts` — collapse `timeEditing/timeDraft/timeInvalid` into `{draft, invalid} \| null` | 548-580 |
| reuse `use-recurrence-scope.tsx` — the panel re-implements it | 596-669 |
| `use-guest-draft.ts` | 178-203, 582-585, 717-758 |
| `event-panel/time-row.tsx` / `guests-section.tsx` / `property-stack.tsx` | 1153-1240, 1595-1736, 1280-1565 |

Also: key the panel subtree on `eventId` instead of `Disclosure.id` + `mountedRef` gymnastics; `nearby`/`conflicts` (688-715) is a store selector, not panel logic — `useConflictsFor()`.

### Other oversized units
- `kloq-command.tsx:184-905` — 722-line component; `commandActions` memo is 267 lines with **24 deps** → `buildCommandActions(ctx)`; 7 parallel `useState`s reset in two half-copies (220-228, 740) → one reducer; `isDark`/`themeId` mirror `lib/themes` module state, hand-synced in 3 handlers; `parseQuickAdd` runs 3× per keystroke (246-249, 318, 603, 625).
- `rrule-builder.tsx:347-784` — custom page 533-777 → own file; pure helpers 57-228 → `lib/rrule-builder-state.ts`.
- `event-context-menu.tsx:341-652` — `duplicate` (406-460) and `remove` (485-536) → `lib/event-menu-actions.ts`; `popIn/paintColor/springScrollTo` → `lib/menu-dom.ts`.
- `month-view.tsx` `MonthChipBar` — now hosts an inline lift/clone/spring/jiggle drag engine (~315 lines, working tree) → `use-month-chip-drag.ts` with an explicit `phase` field.
- `nav.tsx:106-125`, `event-context-menu.tsx:210-220` — `titleRef` + `lastTitle` + layout effect hand-rolling a slide — key the span on `title`.
- `chrome.tsx` — six unrelated exports → `chrome-context.tsx` + `chrome-controls.tsx`.

### Hooks
- `event-panel.tsx:1066-1090` — three `useRovingRadioGroup` `onCheck` bodies duplicated verbatim in the buttons' `onClick`.
- `:973-980, 744-746, 553` — three `requestAnimationFrame(() => ref.focus())` — `focusNextFrame()`.
- `:982-986` — announce effect with `[]` deps reading `isNew` — move to the open handler.
- `:1043` — ⌘⇧E on `window` bypasses `lib/keymap`, unlike every other shortcut.
- `kloq-command.tsx:219` — `useState(() => new Date(0))` overwritten in an effect (SSR hack in state).
- `event-context-menu.tsx:357-361`, `settings-dialog.tsx:228-232`, `use-roving-radiogroup.ts:51-56` — "reset when prop changes" in render ×3 — `useResetOnChange()`.
- `gutter-zone-labels.tsx:35-40` — state set from an effect only to avoid impure render; `isClient` already exists.
- `multi-tz-gutter.tsx:145-152` — `instantAtHour` closure rebuilt per render, called per hour twice.
- Dead refs: `rootRef` in `calendar-field.tsx:117,182`, `reminder-field.tsx:81,137`, `rrule-builder.tsx:360,478`.
- Lint suppressions: `event-panel.tsx:617,841,853,875,899,934`, `rrule-builder.tsx:375,377,380`, `calendar-list.tsx:281`.

### Real defects found on the way
- `month-view.tsx:560-565` — `chipsOf` queries `[role="grid"]` but the root is `role="table"` (`:168`) → always falls back to `document`.
- `chrome.tsx:165,188,193` — tooltips advertise `⇧⌘,` `⇧⌘.` `⇧⌘0` but nothing binds them — contradicts `shortcuts-overlay.tsx:175` "no dead keys advertised".
- `nav.tsx:269` — hard-coded `←/→` hint while `prev-period`/`next-period` are remappable.
- `settings-dialog.tsx:228-232` — `defaultSection` re-aim can never fire when uncontrolled.
- `settings-dialog.tsx:96-101` — `desktopNotifications`, `eventReminders`, `defaultReminderMinutes`, `dailyAgenda` written, read by nothing; `defaultReminderMinutes` never seeds `ReminderField`.
- `calendar-list.tsx:85,110,134` — `onToggleVisible`, `onSetDefaultAccount`, `allowSetDefault` never passed by any caller.
- `chrome.tsx:33-38` — `intentView` set at `calendar-app.tsx:2150`, never read.
- Unused imports: `event-panel.tsx:103,111` (`formatRange`, `CalEvent`), `event-context-menu.tsx:54`.
- `event-panel.tsx:1383,1437` — `onChange={() => {}}` on read-only fields.
- `time-gutter.tsx:75` — `legacyHour` == `hourLabel(h, 0, true)`; single-zone gutter hard-codes en-US 12h while multi-zone honours `hour12`; `GUTTER_WIDTH = 56` vs `w-14` class; column widths `62`/`46` as loose literals.
- Styling drift: colour swatches via inline `style` ×6 next to existing `c.bar` classes; `text-[9px]/[10px]/[11px]/[13px]` mixed with `text-xs` in the same components; `rrule-builder.tsx:242` dead `dark:hover:bg-transparent`.

## D. Pure libs + design mode

Files: `lib/*` (calendar-types 1,027 · rrule 1,082 · recurrence 966 · timezone 945 · quick-add 796 · ics-import 688 …), `design-mode/*`, `settings.ts`, `ui/*`.

The pure half is the healthiest code in the package — tested, no `any`, no `eslint-disable` — but it carries the heaviest comment load and the most scattered date math.

### Comments (20–58% per file)
`calendar-types.ts` is 545 comment / 389 code / 93 blank; only ~21 lines declare types — it is really date-math + view-resolution + time-formatting with a misleading name. Worst blocks:
- `calendar-types.ts:100-214` — 115 lines of field docs for 17 fields; `timeZone` alone is 39 lines with `##` headings.
- `:289-355` — ~60 lines on `PlacedEvent`/`PlacementId`/`StoreId` incl. "six separate silent bugs" enumerated — keep the id grammar (322-330).
- `:555-603` — 49-line `resolveView` doc arguing why year isn't projected.
- `:13-27, 65-70, 236-242, 413-418, 438-446, 893-904, 909-920, 940-947` — all history ("until now", "used to be spelled", "the old indirection is gone").
- `timezone.ts:1-52` — 52-line header; `:370-398` essay-length `resolveWallClock` doc; `:150-160, 199-207, 651-664, 794-802` paragraph self-justifications.
- `recurrence.ts:1-41` — header includes `## exdates — a field CalEvent does not have yet`, which is **now false** (`calendar-types.ts:164,172`), and "see the report in the PR".
- `rrule.ts:1-25, 533-540, 868-889` — "PLAN.md Tier 3 item 11a" / "Tier 1 item 3".
- `constraints.ts:1-66` — 66-line header (14% of the file) with a "Cost" section.
- `quick-add.ts:1-23, 273-292, 420-432, 607-612, 645-651`; `clipboard.ts:1-22, 91-103, 157-172, 223-230, 264-280` ("would have been ten lines and would have been wrong"); `density.ts` nine blocks incl. "Tier 4 item 23"; `reminders.ts` six blocks; `year-grid.ts:1-57`; `event-window.ts:1-48`; `date-format.ts:1-26`; `keymap.ts:1-37` ("used to be 500 lines of `e.key === 't'`"); `calendar-sources.ts:1-22, 43-93, 397-416`; `calendar-config.ts:1-34, 76-93, 179-213, 259-273`; `calendar-store.ts:30-40, 93-130, 151-174, 304-318`.
- `ics-import.ts:429, 502` — **user-visible** skip-reason strings cite "roadmap item 14" / "11c", both stale.
- `design-mode-overlay.tsx` — six ASCII section banners in one 678-line file; split the file instead.

### Split `calendar-types.ts`
| New file | From |
|---|---|
| `event-types.ts` (`Attendee`, `EventColor`, `Reminder`, `CalEvent*`, `isBusy`) | 44-252 |
| `placement.ts` (`PlacementId`, `StoreId`, `PlacedEvent`, `formatDaySpan`) + `PlacedOccurrence` from `projection.ts:79` + the key grammar from `recurrence.ts:175-282` | 289-436 |
| `view.ts` (`KloqView`, `viewKind`, `ViewDescriptor`, `resolveView`, `weekdayNames`) + anchor math from `navigation.ts:38-101` | 448-692 |
| `instant.ts` (`Instant`, `parseInstant`, `addDays`, `daysBetween`, `wallMinutesBetween`, `formatInstant`, …) | 693-907 |
| `grid-defaults.ts` | 909-938 |
| `time-format.ts` (`formatMinutes`, `formatRange`) merged with `timezone.ts:665-677` `hourLabel` | 940-1027 |

Also: `calendar-types.ts:3-11` ↔ `timezone.ts:54` is a circular import (`Instant` is just `string`; define it in `instant.ts`).

### Other cohesion
- `timezone.ts` has five responsibilities: Intl core (83-127, 165-232 → `intl.ts`, sharing one cache with `date-format.ts:30`), zone picker data (707-842, consumed only by demo/docs), `TimeZoneColumn` normalisation (844-879 → `calendar-config`), per-event zone semantics (881-945 → event types), and the `±HH:MM` suffix built twice (578-600 vs `calendar-types.ts:849-866`).
- `rrule.ts` vs `recurrence.ts` — mostly clean, but `daysInMonth` is defined in both (`rrule.ts:148`, `recurrence.ts:311`); `untilToDate/untilFromDate` (479-528) are only used by recurrence; five hard-coded en-US name tables (561-620) should come from `Intl`. `recurrence.ts:701-966` plan/scope semantics is a third responsibility → `recurrence-plan.ts`.
- `quick-add.ts:322-741` — `parseQuickAdd` is one 420-line function with 10 inline passes sharing closure state; the time-atom grammar is encoded twice and re-fed as strings three more times (186, 193, 633, 637, 641).
- `ics.ts` ↔ `ics-import.ts` — every primitive has its inverse under a different name in the other file (fold/unfold, escape/unescape, quoteParam, date stamp/parse, PARTSTAT tables); VCALENDAR envelope is written a third time in `clipboard.ts:120-126` → one `ics-format.ts`. `clipboard.ts:58-86` fabricates a fake `PlacedEvent` so `toICS` will accept a `CalEvent` — change `toICS`'s parameter instead. `ics.ts:188-199` `downloadICS` touches `document` from lib.
- `year-grid.ts:111-130` vs `calendar-types.ts:634-651` both build a 6×7 month grid; `agenda.ts:68-100` vs `month-grid.ts:101-156` identical bucket-by-day.

### Date math scattered — proposed `lib/date-math.ts`
The canonical helpers are **module-private** in `calendar-types.ts`, so they got re-implemented:
- `pad2` ×7 (`calendar-types:739`, `timezone:329`, `event-window:67`, `ics:30`, `rrule:142`, `rrule-builder.tsx:206`, inline `calendar-types:1002`)
- ms-per-day ×5 spellings (`MS_PER_DAY` ×2, `DAY`, `86_400_000`, `86400000`)
- `1440` bare literal ~40 places (`MINUTES_PER_DAY` exists in `reminders.ts:35` with a test-only consumer)
- `60_000` ×9; `sameDay` ×2; `clamp` ×3 + 5 hand-rolled; `daysInMonth` ×2; `startOfMonth/Year` ×10 inline; `setHours(0,0,0,0)` ×2 outside `startOfLocalDay`; `addDays` re-implemented in `quick-add` and `event-window`
- `Intl.DateTimeFormat` constructed outside the cache in `navigation.ts:103-149` (seven per render), `clipboard`, `timezone` ×7, `calendar-types` ×2; six unbounded formatter caches; `locale ?? "en-US"` ×3
- theme crossfade verbatim ×2 (`themes.ts:79-82`, `134-137`); two `<html>` restore scripts (`density.ts:297`, `themes.ts:175`)

### Module boundaries
- `"use client"` + React hooks inside `lib/`: `calendar-store.ts` (`useStoreEvents`), `calendar-sources.ts` (`useCalendarSources`), `use-is-client.ts`; `command-registry.ts:1` has the directive with no React use.
- Five process-global registries; only `command-registry` is justified (host code registers with no access to context):
  - `recurrence.ts:288-300` `registerRecurrenceEngine` — **zero registrants** outside docs, and `projection`/`year-grid` already accept `expand` as a parameter — delete.
  - `craft-bus.ts` — global; two `<Kloq>` instances cross-talk; `lastFrame`/`designMode` getters have zero readers — make per-instance via context.
  - `calendar-sources.ts:140-158` — global; `newEventCalendarId` exists because two components "are handed neither" — put on settings context.
  - `network-sim.ts:33-49` — one registrant, one reader — an inspector-section prop.
- Import-time side effects: `calendar-store.ts:138` `SEED_EVENTS = buildSeedEvents()` calls `new Date()` at import and feeds `getServerSnapshot`; `calendar-config.ts:376` `DEFAULT_SETTINGS` calls `localZone()` at import (freezes the server zone); `density.ts:310-376` singleton writes `<html>` + `localStorage`; `themes.ts:75-93,131-147` touch `document` without the guard the getters have; `ics.ts:131` `new Date()` uninjected.
- Design mode as a plugin — feasible with `DesignModeProvider({ scopeRef, pins?, sections?, bus? })`; blockers: calendar-specific pin copy in `pins.ts:14-75`; overlay imports `craftBus` + `formatDaySpan` (`design-mode-overlay.tsx:7,23,79-92,315-332`); global `MutationObserver` on `document.body` with `style`/`class` in the filter (`:40-57,93-99`) rescans the whole document every drag frame; `event-block.tsx:75-83` hard-codes demo seed ids (`"seed-standup"`) in the production component; `[data-craft='intent-threshold']` is the structural selector for the canvas root (`use-drag-engine.ts:394`); `calendar-app.tsx:12-16` imports the 678-line overlay eagerly while `kloq-design-mode.tsx` lazy-loads it; `.dm-*` styles live in `kloq.css:970-1070`.

### Types
- `Instant = string` is unbranded while `PlacementId`/`StoreId` are — `parseInstant("hello")` type-checks.
- `KloqView = "week" | … | number` forces `view as number` ×3.
- `CalEventPatch = Partial<Omit<CalEvent,"id">>` collapses the union → `as CalEvent` in `calendar-store`, `migrate`, `clipboard` ×3, `ics-import`, `recurrence` ×2 — one `applyPatch()`.
- `recurrence.ts:79-85, 277-282` — `RecurrenceFields`/`RecurringEvent` casts are obsolete now `CalEventCore` has the fields.
- Boolean-flag params: `shifted(allDay, …)`, `endFrom(allDay, …)`, `untilBefore(allDay, …)`, `hourLabel(h, m, hour12)`, `setAttendeeOptional(…, optional)`.
- `| false` sentinels: `expand?: ExpandRecurrenceFn | false`, `readonly string[] | false`, `PersistenceAdapter | false`.
- `weekStartsOn: number` (should be `0|…|6`); theme id bare `string` over a closed list; `Keymap` values wide `string` + `{} as Record<…>`; `SELF_PARTICIPANT` sentinel mixed into `string[]`; `Record<string, PinNote>` where a typo silently drops a pin.
- `quick-add.ts:305-320` `Found` is optional-everything with `impliedHour!`.

### Dead code
- Dead branches: `quick-add.ts:652` (`if (!found.location)` always true), `:699, 775, 796`; `ics-import.ts:597, 661-668, 687-689`; `constraints.ts:424, 452`; `navigation.ts:63-64` unreachable `default`; `year-grid.ts:151` `DENSITY_LEVELS = 4` hard-coded beside its source; `attendees.ts:53-58` doc contradicts the regex.
- Legacy storage keys read forever (`themes.ts:15-17,113-114,175-179`, `calendar-store.ts:167,173-174`) — migrate once and delete.
- `design-mode-provider.tsx:47-49` `setEnabled` no caller; `design-mode-overlay.tsx:641-666` unused `Row.className`; `kloq-design-mode.tsx` no consumer besides docs.
- ~60 exports with zero consumers (`DAY_NAMES_SHORT`, `DAY_START_HOUR`, 8 in `recurrence.ts`, 4 in `rrule.ts`, 9 in `clipboard.ts`, 7 in `color.ts`, 4 in `constraints.ts`, 5 in `density.ts`, …) and ~100 more exported only for tests (`constraints`, `density`, `color`, `event-palette`, `keyboard-scope`, …) — un-export or move to a `test-utils` entry.
- `ui/` — ~55 exported shadcn subcomponents with zero importers (12/14 `Card*`, 7 `Autocomplete*`, 8 `Command*`, 8 `ContextMenu*`, 6 `Dialog*`); `ui/menu.tsx:77-83` `closeOnClick = true` overrides base-ui behaviour in a primitive for one caller.

## Suggested order of work

1. **Zero-risk, one PR each:** `lib/date-math.ts` (export the private helpers, delete the copies), `lib/springs.ts`, `lib/use-latest.ts`, `lib/use-escape-capture.ts`, `lib/event-text.ts`, wire `lib/roving.ts`; delete unused imports/refs/exports (~60 dead, ~100 test-only) and the `registerRecurrenceEngine` global; fix the real defects in §C and the stale user-visible strings in `ics-import.ts`; strip history comments and tracker references (mechanical, reviewable by diff).
2. **Characterization tests** for `use-selection`, `use-calendar-keys` (`nudgePatch`), `placementPatch`, and a jsdom smoke for `<Kloq>` mount/select/nudge/undo.
3. **`calendar-types.ts` → six modules + `ics-format.ts` merge** (§D) — pure, fully covered by the existing lib tests.
4. **`EventPanel` split** (§C) — self-contained, no store changes.
5. **`CalendarAppInner` hook extraction** (§B) — start with `useViewNavigation` and `usePlacementCommits`; the 6 `eslint-disable`s disappear as a side effect.
6. **Drag engine factory** (§A) — biggest single win, biggest risk; do it after step 2 so the Playwright + jsdom suites catch regressions.
7. **Single store** (§B state) — last, once the hooks have made the state boundaries visible.
8. **`index.ts` trim** — a breaking change for registry consumers; batch it with 7.

Note: something else is editing this tree concurrently (`month-view.tsx` grew 672 → 857 lines and `lib/drag-physics.ts` appeared during the audit). Line references are against the working tree at audit time.
