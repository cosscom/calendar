# kloq — launch video plan

_Audit of everything showable, grounded in `packages/kloq` and the existing
`video/` Remotion project. Last updated: 2026-08-29._

## What the current video already covers (~53s)

Intro → Drag physics → Quick add → Keyboard shortcuts → Screen reader →
Themes → Outro. All built on a hand-drawn `CalendarMock`, not the real
component. That is the biggest lever below.

## Feature inventory

### 1. Performance — handle with care

What exists:

- Benches at **1k / 10k / 50k events** (`bench/pure.bench.ts`,
  `render-path.bench.ts`) across week / month / agenda / tz-shifted /
  20%-cross-midnight / 10%-recurring stores
- Zero-React-render drag loop (transforms written straight to DOM, one rAF),
  craft-bus telemetry
- Search index built lazily on open (VERIFY.md: the 340ms-at-50k fix)

Caveat: `PLAN.md` still lists **virtualization as unbuilt** and nothing has
been measured in a browser at thousands of events in one range. A "50,000
events, buttery" shot needs a real-browser capture first.

Shots:

- Seed 10k events, scroll the week, switch month → year → agenda with an FPS
  counter in frame
- Design-mode craft-bus inspector streaming drag velocity live
- Overlap layout at high density (cluster + greedy column assignment) in a
  "zoom out" shot

### 2. Smooth animations — the strongest material

The 15 design-mode pins are a shot list: "4px of intent", "Visible
magnetism", "The weld", "Origin ghost", "Ramped auto-scroll", "Mid-gesture
promotion" (timed → all-day lane morph), "Forgiving handles", "Failure has
physics" (optimistic commit fails → FLIP spring-back + shake), "Magnetic
alignment", "The keyboard spring", "Preview on the real thing", "Menus grow
from the pointer", "Chrome on demand", "Duration that keeps up", "Keys you
don't own".

Also:

- WAAPI settle springs sampled into CSS `linear()` easing — slow-mo shot with
  the easing curve drawn beside it
- Animated FLIP view switching, damped-spring jump-to-now, undo/redo animated
  back into place
- ⌥-drag duplicate ("ghost solidifies"), marquee select

### 3. Keybindings (~50 rows in the `?` sheet)

Groups: Create & edit · Select · Clipboard · Pointer · Navigate · Keyboard ·
App · Inside ⌘K. Highlights for a rapid-fire montage:

- `c` create, `1–5` recolor, `⌘↵` save, `⇧⌘E` export .ics
- `⌘A`, `⌘C/X/V/D` — system clipboard carries **.ics + text**, paste at the
  hovered slot
- `⌥ arrows` nudge, `⌥⇧↑↓` grow from the end, `⌥⇧⌘↑↓` grow from the start
- `⌘Z / ⇧⌘Z` undo/redo, `⌘K` palette, `⌥D` design mode, `?`
- **Remappable** keybinds + settings tabs — the "keys you don't own" pin
- Inside ⌘K: quick add, whole-store search, go-to-date, set theme

### 4. Views

`day · 3-day · n-day (2–14) · week · month · year · agenda`, all keyed.
Shot: hold one event selected, cycle every view, FLIP morph between each.
Month has multi-day bars + "+N more"; cross-midnight events split into
per-day segments.

### 5. Not in the video yet, deserves a scene

- **Quick add** is in, but not natural-language **"move to"** or the live
  token underlining
- **Time zones** — multi-zone gutter columns, per-event authored zone, all
  via `Intl` (no tz database shipped)
- **Recurrence** — RRULE builder, this/following/all scope
- **Optimistic sync** — FakeServer with latency/failure slider in design mode;
  the revert shake
- **Design mode** (`⌥D`) — pins, computed-style inspect, 8pt grid. The most
  unique feature and it has no scene
- **Themes** — 14 (Coss, Midnight, Paper, Forest, Ultraviolet, Terminal,
  Rosé, Dracula, Nord, Tokyo Night, Catppuccin, Gruvbox, Solarized, One) ×
  light/dark, 4.5:1 contrast floor measured across all × 5 colours
- **Touch** — long-press create, WCAG 2.2 targets, forced day view on narrow
  containers
- **Registry install** — `npx shadcn@latest add @kloq/kloq` as the closing
  shot; it is the whole story now
- Extras: ICS import/export, context menus, multi-select marquee, conflict
  detection / RSVP, settings dialog

## Suggested structure (~60–75s)

| # | Scene | Length |
|---|-------|--------|
| 1 | **Cold open** — one drag, slow-mo, spring curve overlaid | 3s |
| 2 | **"It's a component"** — `npx shadcn add @kloq/kloq`, source lands in a repo | 5s |
| 3 | **Physics montage** — weld, ghost, promotion, failure shake, alignment | 12s |
| 4 | **Keys** — rapid-fire chord overlay while the calendar responds | 10s |
| 5 | **Views** — cycle all seven with FLIP | 8s |
| 6 | **Scale** — 10k events, FPS counter, agenda search (only after a real capture) | 8s |
| 7 | **⌘K + quick add + time zones** | 10s |
| 8 | **Design mode** — flip ⌥D, pins bloom, inspector streams | 8s |
| 9 | **Themes** — 14 × 2 rapid cycle | 6s |
| 10 | **Outro** — a11y line ("announces once on drop"), install command, kloq.dev | 6s |

## Recommendations

1. Record the **real component** (Playwright / screen capture) for scenes 3, 6
   and 8 instead of extending `CalendarMock` — the mock can't fake spring
   easing or 10k events convincingly.
2. Run the render-path bench in a browser before scene 6 so the perf claim has
   a number behind it.

## Music

Current track: "Voxel Revolution" — Kevin MacLeod (incompetech.com), CC BY 4.0.
Keep the credit in the description wherever it's published.
