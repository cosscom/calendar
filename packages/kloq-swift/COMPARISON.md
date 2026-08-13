# kloq (React) vs. KloqSwift — feature comparison

An honest ledger of what the SwiftUI replica reproduces, what it approximates,
and what it does not attempt. "kloq" below means the web component in
`packages/kloq`; "KloqSwift" means this package.

**Legend** — ✅ replicated · 🟡 approximated / partial · ❌ not ported

## Views & layout

| Feature | kloq | KloqSwift | Notes |
| --- | :-: | :-: | --- |
| Week grid (hour lines, day columns) | ✅ | ✅ | Same layering: washes → lines → blocks. |
| Day view | ✅ | ✅ | The week grid at `dayCount = 1`. |
| n-day view (2–6 days) | ✅ | ❌ | Trivial to add (`KloqView` case + dayCount); omitted to keep the switcher four-up. |
| Month view with `+N more` | ✅ | 🟡 | Chips + overflow count; the web's popover listing hidden events and its measured (ResizeObserver) slot count are not ported — slots are fixed at 3. |
| Agenda view | ✅ | ✅ | Grouped, empty days dropped, sticky headings via `List` sections. |
| Year view (density heat map) | ✅ | ❌ | Pure aggregation lives in `lib/year-grid`; a port is mechanical but out of scope. |
| All-day lane with spanning chips | ✅ | 🟡 | Spans + exclusive-end conversion replicated; no lane drag (move/resize) and no `+N more` overflow rows. |
| Overlap layout (clusters → columns) | ✅ | ✅ | Same greedy cluster/column algorithm, reduced (`layoutDay`). |
| Cross-midnight events split into segments | ✅ | ❌ | KloqSwift draws an event only in its start day's column. |
| Time gutter (skip-first-hour rule) | ✅ | ✅ | Same "no half-clipped label at y=0" rule. |
| Multi-timezone gutter columns | ✅ | ❌ | The web version's Intl-backed zone math has no port here. |
| Past wash / off-hours tint / now line | ✅ | ✅ | Same three washes; now line ticks every 30 s. |
| Initial scroll to the working morning | ✅ | ✅ | `ScrollViewReader` to 8 AM vs. the web's 7:30 px scroll. |

## Interactions

| Feature | kloq | KloqSwift | Notes |
| --- | :-: | :-: | --- |
| Drag to move (snap, live ghost) | ✅ | 🟡 | SwiftUI `DragGesture` + spring settle (stiffness 170 / damping 26 — the house constants). The web engine's rAF loop, weld, align guides, edge auto-scroll, and refusal clamp are not reproduced. |
| Resize by edge (bottom grip on hover) | ✅ | 🟡 | Bottom edge only; the web also resizes the top edge. |
| Drag-create on empty canvas | ✅ | ✅ | Dashed draft, snapped commit, min duration. |
| Marquee multi-select (⌘-drag) | ✅ | ❌ | Single selection only. |
| Drag between grid and all-day lane | ✅ | ❌ | |
| Optimistic sync + revert spring/shake | ✅ | ❌ | KloqSwift has no async seam; commits are local. |
| Undo/redo history | ✅ | ❌ | SwiftUI's `UndoManager` is the natural host; not wired. |
| Context menus (right-click) | ✅ | ❌ | `contextMenu {}` makes this cheap to add. |
| Keyboard: arrows step range, T today, 1–4 views, Esc, Delete | ✅ | ✅ | `onKeyPress` + `onDeleteCommand`. |
| Keyboard event nudging / roving focus between blocks | ✅ | ❌ | The web's placement-id roving index has no equivalent here yet. |
| Remappable keybindings | ✅ | ❌ | |
| ⌘K command palette | ✅ | ❌ | The registry/command-model is pure TS; a Swift port would be a new design. |
| Natural-language quick add | ✅ | ❌ | The parser is pure TS — runnable via JavaScriptCore if fidelity matters, else a Swift rewrite. |

## Data & model

| Feature | kloq | KloqSwift | Notes |
| --- | :-: | :-: | --- |
| Timed vs all-day union, exclusive all-day end | ✅ | ✅ | Same convention, same conversion point. |
| Event palette (5 colors, tint/bar/ink roles) | ✅ | ✅ | Role-for-role translation; the web's contrast-matrix tests are not ported. |
| Controlled/uncontrolled store, persistence adapters | ✅ | ❌ | `@Observable` store, seeds only. SwiftData/CloudKit would be the native analogue. |
| Recurrence (RRULE parse/describe/expand, scoped edits) | ✅ | ❌ | The largest gap. RFC 5545 in Swift is a project of its own. |
| ICS import/export | ✅ | ❌ | |
| Timezone layer (display zone, wall-clock ↔ instant) | ✅ | ❌ | Swift's `Calendar`/`TimeZone` could host a port; KloqSwift uses the device zone only. |
| Conflicts / attendees / reminders / event search | ✅ | ❌ | |

## Chrome & theming

| Feature | kloq | KloqSwift | Notes |
| --- | :-: | :-: | --- |
| Toolbar (title, chevrons, Today, view switcher) | ✅ | ✅ | Segmented `Picker`; title animates via `contentTransition(.numericText())`. |
| Light/dark schemes | ✅ | ✅ | Free via SwiftUI semantic colors + adaptive tints. |
| 14 named themes | ✅ | ❌ | One theme; the token table would translate to a `KloqTheme` environment value. |
| Density (comfortable/compact) | ✅ | 🟡 | `hourHeight` is a knob on `KloqGeometry`; no UI to change it. |
| Settings dialog, event panel, slots system, design mode | ✅ | ❌ | The slot architecture (swap any visual piece) is the web component's deepest structural feature and has no SwiftUI counterpart here. |
| Accessibility | ✅ | 🟡 | Blocks/chips carry accessible labels and traits; the web's live-region announcements, SR-only unavailable lists and roving tabindex have no port. |

## The honest summary

KloqSwift reproduces the **look and the core feel** — the grid anatomy, the
block anatomy, the palette, the spring constants, drag/resize/create, four
views, the keyboard basics — in ~1,300 lines against the web component's
~19,000 (plus its test suite of 2,881). The gap is not the pixels; it is the
engine (weld/guides/refusals/optimistic revert), the calendar mathematics
(recurrence, timezones, ICS), and the product surface (⌘K, quick add, slots,
themes, settings). Reaching parity is a rewrite measured in months; this
replica is the fair basis for deciding whether that rewrite is worth it.
