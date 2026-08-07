# chrono — plan & status

_Last updated: 2026-08-07_

**Goal:** a calendar obsessed with micro-perfection, built on coss ui, shipped
as an npm package (`@sean-brydon/chrono`) with a demo app that shows off the
craft — and a Figma-style design mode that annotates it live. Twitter-ready.

## Where we are

### Shipped (pushed)

- **Drag engine** (`packages/chrono/src/calendar/use-drag-engine.ts`)
  - create / move / resize / lane-create / lane-move / lane-resize
  - 4px intent threshold, 15-min snap (`⌥` = 5-min), eased snap magnetism,
    pointer weld, origin ghost, ramped edge auto-scroll, capture-phase Escape,
    WAAPI settle springs (damped spring sampled into CSS `linear()`)
  - invariants: no DOM writes pre-threshold, concrete-px restores (never `""`),
    zero React state mid-drag, craft-bus frames every rAF
- **All-day lane** — multi-day chips, drag-create/move/resize, and mid-gesture
  grid↔lane **promotion** (FLIP morph composing over the live weld via CSS
  `translate` + WAAPI `transform`)
- **Event panel** — anchored beside the block, grows out of the event, follows
  per-frame during drags, `⌘↵` save, Esc close, color swatches, description
- **Design mode** (`⌥D`) — annotation pins (7), hover inspect with multi-line
  computed-style readout (size/radius/padding/type/gap/border), craft-bus
  inspector (state, time, velocity + live bar), 8pt grid, theme picker
- **Themes** — 7 (`coss` `midnight` `paper` `forest` `ultraviolet` `terminal`
  `rosé`), light+dark each, radius/font variation, pre-paint restore script
- **npm package restructure** — workspaces: `packages/chrono` + root demo app
  (consumes source via tsconfig paths; `exports` dist-shaped; tsup ESM + d.ts,
  `"use client"` preserved)
  - controlled (`events`/`onEventsChange`) / uncontrolled (`defaultEvents` +
    `persistence` adapter, `localStorageAdapter` default, async load)
  - `onCommit` optimistic seam with animated revert
  - `view: "week" | "day" | 2–7`, `weekStartsOn`, `date` — engine runs in
    column space; animated FLIP view switching
  - slots: `EventBlock` `AllDayChip` `EventPanel` `TimeGutter` `DayHeader`
    `NowIndicator` (typed contracts in `slots.ts`)

### Committed locally, NOT pushed (Wave B — 5 commits)

- Past dimming tracking the now-line + `workingHours` prop
- Jump-to-now pill (damped-spring scroll)
- Async demo: `FakeServer` (latency/failure), sync pulse on in-flight blocks,
  optimistic revert = pre-revert FLIP capture → spring back + shake, toast
- Design-mode **Network panel** via generic `registerNetworkSim()` API
- Dual-timezone `TimeGutter` demo override; ICS export (`toICS`, `⌘⇧E`)
- Pin: "optimistic-revert"

### In flight (Wave A fork — resumed after a stall; tree has its WIP)

- Undo/redo (`⌘Z`/`⇧⌘Z`, animated undo, history in store, imperative handle
  for controlled mode)
- `⌥`-drag duplicate (reversible mid-gesture; ⌥ = duplicate on move,
  fine-snap on create/resize)
- Alignment guides (cross-event edge alignment, hairline + magnetic bias)
- Quick-create (dblclick 30-min; `c` key at next round hour)
- Color keys 1–5; keyboard nav (arrows walk events, ⌥arrows nudge,
  snappier keyboard spring); `⌘K` command menu; `?` shortcuts overlay
- Pins: "align-guides", "keyboard-spring"

⚠️ HEAD currently doesn't build on its own — `calendar-app` (committed)
imports `chrono-command` / `shortcuts-overlay` which are still untracked
Wave A WIP. **Do not push until Wave A commits.**

## Todo

1. ~~**Land Wave A** → full build + typecheck → push everything~~ ✅ pushed at `3ccedf3`
2. **Context menus** — coss `context-menu` (already vendored in the demo's ui
   set; vendor into the package) on:
   - **Event block / all-day chip**: Edit, Duplicate (⌥-drag's sibling),
     color swatch row inline in the menu, Copy as ICS, Delete — with `Kbd`
     hints mirroring the keyboard layer
   - **Empty grid**: New event here (at the right-clicked slot, snapped),
     Paste? (only if we grow copy/paste), Jump to now, view switches
   - Same micro-perfection bar: opens from the pointer with origin-correct
     scale, submenu color row previews live on hover, and every action routes
     through the same store commits so undo/redo covers it
3. **Integration pass** — play with every feature together; fix seams
   (e.g. move demo toggles into ⌘K, verify revert spring visually, theme ×
   time-shade interactions, shortcut collisions)
3. **Docs** — package README polish, demo landing copy, GIF/video capture
   for the launch thread
4. **npm publish** — explicitly gated on Sean saying go
5. **Launch thread** — the money shot: toggle design mode mid-drag; the
   promotion morph; chaos panel at 50% failure; theme swap crossfade

## Backlog (discussed, not scheduled)

- Move-drag into the lane promoting a timed event to all-day (create-only today)
- Sat→Sun wrap for spans under `weekStartsOn: 0` (renders clamped)
- Overlap columns animating into the split
- Month view; mobile/touch pass; a11y audit (screen-reader announcements)
- Cross-posting the calendar as a devl.dev showcase entry

## Working agreements

- Micro-perfection bar: every interaction detail gets the full treatment
  (threshold, snap easing, springs, reduced-motion alternative) and lands a
  design-mode pin when it's novel
- coss components only for UI surfaces; tokens only, no hardcoded colors
- Engine discipline: pointer capture, one rAF loop, direct DOM writes,
  commit to React on drop; WAAPI for anything design mode should sample
