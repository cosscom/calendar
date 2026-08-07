# @sean-brydon/chrono

A calendar obsessed with micro-perfection, built on [coss ui](https://coss.com/ui).
Hand-tuned drag physics (create / move / resize / all-day spans), a Cron-grade
event panel, seven themes, and a Figma-style design mode — all swappable
through typed component slots.

> **0.1.0 — read [Not yet supported](#not-yet-supported) first.** Events are
> week-relative today, and `<Chrono />` renders its own app chrome. Both are
> being fixed; neither is hidden.

## Install

```bash
npm install @sean-brydon/chrono
```

Peer dependencies: `react@^19` and `react-dom@^19`.

```tsx
// app/layout.tsx (or wherever your global CSS is imported)
import "@sean-brydon/chrono/styles.css";
```

`styles.css` is prebuilt and self-contained — it ships the coss design tokens,
the base layer, the seven theme blocks, and every Tailwind utility the calendar
uses. You do **not** need Tailwind in your app to use chrono.

If you *do* run Tailwind v4, importing `styles.css` still works (utilities are
emitted in the `utilities` layer, so your own layer order is respected); there
is no "just scan the source" path yet — `dist/chrono.css` is not published, only
the compiled `dist/styles.css`.

Light/dark follows a `dark` class on `<html>` (`@custom-variant dark`), the
standard coss/Tailwind convention. Chrono does not toggle it for you.

## Quick start

```tsx
import { Chrono } from "@sean-brydon/chrono";

export default function Page() {
  return <Chrono view="week" />;
}
```

`<Chrono />` is a client component (`"use client"` is baked into every built
chunk, so it works in a Next.js server component tree without a wrapper). It
lays itself out at `h-dvh` and renders its own header — see
[Not yet supported](#not-yet-supported).

## The event model

```ts
interface CalEvent {
  id: string;
  title: string;
  description?: string;
  /** minutes from midnight, snapped (ignored when allDay) */
  startMin: number;
  endMin: number;
  /** day index within the visible week — canonical: 0 = Monday … 6 = Sunday */
  dayIndex: number;
  /** all-day banner event — lives in the lane, not the grid */
  allDay?: boolean;
  /** inclusive last day of a multi-day span; defaults to dayIndex */
  endDayIndex?: number;
  color: "blue" | "violet" | "emerald" | "amber" | "rose";
}
```

`dayIndex` is **always** canonical (Monday-based), regardless of the active view
or `weekStartsOn`. The view descriptor maps canonical days to visible columns;
events project in on render and commits convert back at that boundary, so a
stored event means the same thing in `view="day"`, `view={3}`, and
`weekStartsOn: 0`.

There is no date on an event. See the limits section.

## Controlled vs uncontrolled

**Uncontrolled** (default) — an internal store owns the array, with persistence:

```tsx
<Chrono defaultEvents={myEvents} />
```

The store is created once per `<Chrono />` instance. `defaultEvents` is read on
first render only; later changes to it are ignored. Undo/redo is built in.

**Controlled** — passing `events` switches the internal store off entirely:

```tsx
const [events, setEvents] = useState<CalEvent[]>(initial);

<Chrono events={events} onEventsChange={setEvents} />;
```

In controlled mode `persistence` and `defaultEvents` are unused, the built-in
history is bypassed, and `⌘Z` / `⇧⌘Z` call your `onUndo` / `onRedo` (they do
nothing if you don't provide them). The in-app **Reset** button and the ⌘K reset
command are also no-ops in controlled mode — resetting is your business.

## Props

All props are optional; `<Chrono />` renders with sample seed events.

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `view` | `"week" \| "day" \| number` | `"week"` | `number` is an n-day span, clamped to 2–7 and rounded. The in-app switcher owns the view after mount; changing the prop re-asserts it. |
| `weekStartsOn` | `number` | `1` (Monday) | `0` = Sunday … `6` = Saturday. Only affects `view="week"` column alignment, never `dayIndex`. |
| `date` | `Date` | `undefined` → today | Anchor date. `"week"` = the week containing it; `"day"` = that day; n-day = n days starting there. ⌘K "Jump to day" overrides it internally. |
| `events` | `CalEvent[]` | `undefined` | Providing this enables controlled mode. |
| `onEventsChange` | `(events: CalEvent[]) => void` | `undefined` | Controlled mode only; called with the full next array. |
| `defaultEvents` | `CalEvent[]` | `SEED_EVENTS` | Uncontrolled starting events. Also what **Reset** restores to. |
| `persistence` | `false \| PersistenceAdapter` | `localStorageAdapter()` | Uncontrolled only. `false` = ephemeral. Default key: `chrono:events:v1`. |
| `onCommit` | `(change: ChronoChange) => void \| Promise<void>` | `undefined` | Optimistic seam — reject to revert. See below. |
| `designMode` | `boolean \| { hint?: boolean }` | `true` | `false` disables ⌥D entirely; `{ hint: false }` keeps it but hides the corner pill. |
| `workingHours` | `{ start: number; end: number } \| false` | `{ start: 9, end: 17 }` | Hour numbers; `end` is exclusive. `false` disables the tint. The past-dim wash is always on and is not configurable. |
| `components` | `Partial<ChronoComponents>` | `DEFAULT_COMPONENTS` | Slot overrides, merged over the defaults. |
| `onUndo` | `() => void` | `undefined` | Controlled mode only — ⌘Z calls this. Ignored when uncontrolled. |
| `onRedo` | `() => void` | `undefined` | Controlled mode only — ⇧⌘Z calls this. Ignored when uncontrolled. |

Geometry is **not** props yet: `HOUR_HEIGHT` (64px/hour), the 0–24h day range,
`SNAP_MIN` (15), `SNAP_FINE_MIN` (5) and `MIN_EVENT_MIN` (15) are module
constants. They're exported so you can do the same math, not change it.

## Views

```tsx
<Chrono view="week" weekStartsOn={1} />  // 7 columns (default)
<Chrono view="day" />                    // one day, full width
<Chrono view={3} date={someDate} />      // n-day (2–7) starting at date
```

Switching views FLIP-morphs: shared blocks glide to their new columns (220ms),
entering blocks fade in, and the whole thing is skipped under
`prefers-reduced-motion: reduce`.

## Persistence (uncontrolled)

```ts
interface PersistenceAdapter {
  /** may be async; `null` means "no stored copy" — seeds stay */
  load(): CalEvent[] | null | Promise<CalEvent[] | null>;
  /** called only on committed changes — never mid-drag */
  save(events: CalEvent[]): void | Promise<void>;
  /** optional; reset falls back to save(defaultEvents) when absent */
  clear?(): void | Promise<void>;
}
```

```tsx
<Chrono persistence={false} />                        // ephemeral
<Chrono persistence={localStorageAdapter("my:key")} /> // custom key

<Chrono
  persistence={{
    load: () => fetch("/api/events").then((r) => r.json()), // async ok —
    save: (events) =>                                      // seeds render
      fetch("/api/events", {                               // until it lands
        method: "PUT",
        body: JSON.stringify(events),
      }),
  }}
/>
```

`load()` runs once, in a layout effect after mount — so SSR always renders the
seeds and hydration can't mismatch. `save()` fires only on committed changes
(drop, panel edit, delete, reset, undo/redo replay) — never mid-drag. The drag
engine writes transforms straight to the DOM and touches the store exactly once,
on drop.

`localStorageAdapter` swallows quota/private-mode errors and treats corrupt JSON
as "no stored copy".

## The optimistic `onCommit` seam

Every committed change is applied to the store immediately, then handed to
`onCommit`. If the returned promise **rejects**, chrono restores the previous
array and animates the affected blocks back: a FLIP spring from where the failed
commit put them (`springLinear()`, 320ms), followed by a 260ms shake.

```tsx
import { Chrono, type ChronoChange } from "@sean-brydon/chrono";

<Chrono
  onCommit={async (change: ChronoChange) => {
    switch (change.type) {
      case "add":
        return api.create(change.event);
      case "update":
        // change.prev is the full event before the patch
        return api.patch(change.id, change.patch);
      case "remove":
        return api.remove(change.event.id);
      case "reset":
        return api.reset();
    }
  }}
/>;
```

```ts
type ChronoChange =
  | { type: "add"; event: CalEvent }
  | { type: "update"; id: string; patch: Partial<Omit<CalEvent, "id">>; prev: CalEvent }
  | { type: "remove"; event: CalEvent }
  | { type: "reset" };
```

Notes:

- Returning a non-promise (or `undefined`) skips the seam — no revert path.
- The revert restores the whole pre-change array, not just the touched event.
- The seam works in **both** controlled and uncontrolled mode; controlled
  reverts are pushed back through `onEventsChange`.
- `{ type: "reset" }` is fire-and-forget: it is passed to `onCommit`, but a
  rejection does **not** revert a reset.
- Undo/redo replays do not re-enter `onCommit` — an undo is not a new commit.

## Component slots

Every visual piece swaps out; the engine keeps the physics. The contracts live
in `slots.ts`, and each documents the `data-` attributes and imperative hooks
the drag engine requires. Honor them and a custom component inherits the full
interaction model; skip them and the physics break.

| Slot | Props | Engine contract |
| --- | --- | --- |
| `EventBlock` | `event, dayCount, layout {col, cols}, selected, registerNode, onPointerDown` | `data-cal-event={id}` on the root, `registerNode(id, node)`, forward `onPointerDown(e, event)`, a `[data-slot="event-time"]` node for live label writes, `[data-resize-edge="start"\|"end"]` zones |
| `AllDayChip` | `event, dayCount, row, rowHeight, selected, registerNode, onPointerDown` | same, but `[data-lane-edge="left"\|"right"]` for horizontal resize; must use the same left/width math |
| `EventPanel` | `event, dayNamesLong, dayNamesShort, days?, isNew, getAnchor, onClose` | `getAnchor(id)` returns the live block node to anchor against; `days` (real dates per column) is what enables .ics export |
| `TimeGutter` | `minutesToPx, startHour, endHour, height` | position labels with the provided `minutesToPx` — never a re-derived scale |
| `DayHeader` | `date, index, isToday, nameShort` | `data-cal-day-header` on the root (used by the view-switch FLIP) |
| `NowIndicator` | `todayIndex, dayCount` | none |

```tsx
import {
  Chrono,
  minutesToPx,
  type EventBlockProps,
} from "@sean-brydon/chrono";

function MyEventBlock({
  event, dayCount, layout, selected, registerNode, onPointerDown,
}: EventBlockProps) {
  const top = minutesToPx(event.startMin);
  const height = minutesToPx(event.endMin - event.startMin);
  const slice = 100 / dayCount / layout.cols;
  const left = event.dayIndex * (100 / dayCount) + layout.col * slice;

  return (
    <div
      data-cal-event={event.id}                     // ← engine contract
      ref={(n) => registerNode(event.id, n)}        // ← engine contract
      onPointerDown={(e) => onPointerDown(e, event)}
      data-selected={selected || undefined}
      className="absolute rounded-lg border p-1 text-xs"
      style={{ top, height, left: `${left}%`, width: `${slice}%` }}
    >
      {event.title}
      <span data-slot="event-time" />               {/* live label target */}
      <div data-resize-edge="start" className="absolute -top-1 h-2 w-full cursor-ns-resize" />
      <div data-resize-edge="end" className="absolute -bottom-1 h-2 w-full cursor-ns-resize" />
    </div>
  );
}

<Chrono components={{ EventBlock: MyEventBlock }} />;
```

Inside a slot, `useChronoStore()` gives you the commit surface
(`add` / `update` / `remove` / `get` / `reset`) — that's how the default event
panel writes. Calling it outside `<Chrono>` throws.

## Themes

Seven themes, each defined for both light and dark, varying colors, radius and
font. They are CSS blocks (`html[data-chrono-theme="…"]`) shipped in
`styles.css`; this module is just the metadata and the apply/persist side.

```tsx
import {
  THEMES,      // [{ id, name, swatch: [bg, primary, accent] }, …]
  getTheme,    // current id, "coss" when unset
  setTheme,
  THEME_RESTORE_SCRIPT,
} from "@sean-brydon/chrono/themes";

setTheme("midnight");
// coss | midnight | paper | forest | ultraviolet | terminal | rose
```

`setTheme` stamps `<html data-chrono-theme>`, persists to `localStorage`
(`chrono-theme`), and — motion permitting — crossfades the swap over ~200ms.
`"coss"` is the default and is represented by the *absence* of the attribute.

To avoid a flash of the default theme, inline the restore script in your root
layout:

```tsx
<script dangerouslySetInnerHTML={{ __html: THEME_RESTORE_SCRIPT }} />
```

The design-mode inspector includes a theme picker, so you get theme switching
for free even without wiring your own UI.

## Design mode

`⌥D` toggles a Figma-style inspector over the calendar: annotation pins on the
craft details, hover inspection with a live computed-style readout (size, radius,
padding, type, gap), a craft-bus panel streaming drag state / time / velocity in
real time, an 8pt grid toggle, and the theme picker. It's on by default.

```tsx
<Chrono designMode={false} />           // off
<Chrono designMode={{ hint: false }} /> // on, without the corner pill
```

Wrap any non-calendar subtree to get the same inspector over your own UI —
annotate elements with `data-craft` / `data-craft-label`:

```tsx
import { ChronoDesignMode } from "@sean-brydon/chrono/design-mode";

<ChronoDesignMode hint={false}>
  <YourApp />
</ChronoDesignMode>;
```

### Network panel

Design mode grows a **Network** section when you register a simulator (or a real
network shim). Nothing renders when none is registered — this is how the demo
drives latency and failure rates against the `onCommit` seam.

```tsx
import { registerNetworkSim } from "@sean-brydon/chrono/design-mode";

useEffect(() => {
  registerNetworkSim({
    getLatency: () => server.latency,
    setLatency: (ms) => (server.latency = ms),
    getFailureRate: () => server.failureRate,   // 0..1
    setFailureRate: (r) => (server.failureRate = r),
    getInFlight: () => server.inFlight,
    getLastResult: () => server.lastResult,     // "ok" | "fail" | null
    subscribe: (fn) => server.subscribe(fn),
  });
  return () => registerNetworkSim(null);
}, []);
```

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| drag | Draw an event on the grid |
| `c` | New 30-min event at the next round hour |
| double-click | New 30-min event at the snapped slot under the cursor |
| `⌘↵` | Save the open event panel |
| `esc` | Close the panel / cancel the in-flight drag |
| `⇧⌘E` | Export the open event as `.ics` (panel open, dates known) |
| `1`–`5` | Recolor the selected event (blue, violet, emerald, amber, rose) |
| `⌥` + move-drag | Duplicate instead of move |
| `⌥` + create/resize-drag | Drop the snap to 5 minutes |
| `↑` `↓` | Walk selection chronologically within a column |
| `←` `→` | Walk selection to the nearest event in the next/previous column |
| `⌥` + arrows | Nudge the selected event one snap step (all-day chips move a day at a time) |
| `⌥⇧↑` / `⌥⇧↓` | Grow / shrink the selected event from its end edge |
| `⌘Z` | Undo |
| `⇧⌘Z` | Redo |
| `⌘K` | Command menu (also works while typing) |
| `⌥D` | Toggle design mode |
| `?` | Shortcuts sheet |

Keys are bound on `window` and ignored while you're typing in an
input / textarea / select / `contenteditable` (except `⌘K`). Arrow keys with no
selection select the first event of today, else the first event overall. Keyboard
motion runs on a shorter spring than pointer motion — a keypress has no momentum
to honor.

The `⌘K` menu covers: new event, go to today, jump to any visible day, switch
view, switch theme, toggle design mode, reset sample events, and the shortcuts
sheet.

## ICS export

```tsx
import { toICS, downloadICS, resolveView } from "@sean-brydon/chrono";

const view = resolveView("week", 1);       // real Date per visible column
downloadICS(event, { days: view.days, prodId: "acme" });
const text = toICS(event, { days: view.days });
```

`days` is required — it's how a week-relative `dayIndex` becomes a real date.
Times are exported as floating local time (no TZ conversion); all-day events use
date-only values with the exclusive `DTEND` the spec requires. Single event per
file; there is no whole-calendar export.

The default event panel exposes this automatically, because `<Chrono />` passes
the view's `days` down.

## Exported helpers

From `@sean-brydon/chrono`:

| Export | What it is |
| --- | --- |
| `Chrono`, `ChronoProps` | The component and its props |
| `CalEvent`, `ChronoView`, `ViewDescriptor` | Core types |
| `resolveView(view?, weekStartsOn?, date?)` | View → `{ dayCount, days, canonical, todayIndex, namesShort, namesLong, columnOf }` |
| `minutesToPx(min)` / `pxToMinutes(px)` | The grid's px↔time mapping |
| `formatMinutes(min)` / `formatRange(start, end)` | `"9:30 AM"` / `"9 AM – 10 AM"` — 12-hour, `en-US`, not localizable yet |
| `HOUR_HEIGHT` `SNAP_MIN` `SNAP_FINE_MIN` `MIN_EVENT_MIN` | `64` `15` `5` `15` |
| `EVENT_COLORS` | Per-color class/token map (`tint`, `bar`, `text`, `solid`, `ring`) |
| `springLinear(stiffness?, damping?, samples?)` | Damped spring sampled into a CSS `linear()` easing — defaults `380, 30, 40` |
| `useChronoStore()` | The commit surface, inside `<Chrono>` |
| `ChronoStore`, `ChronoChange`, `OnCommit`, `PersistenceAdapter` | Store types |
| `localStorageAdapter(key?)` | Default persistence adapter |
| `SEED_EVENTS`, `newEventId()` | The sample data and the id generator chrono uses |
| `DEFAULT_COMPONENTS` + the six `*Props` types | Slot defaults and contracts |
| `WorkingHours` | `{ start: number; end: number }` |
| `craftBus`, `CraftEvent`, `DragFrame`, `DragKind` | Zero-render drag telemetry: `subscribe`, `emit`, `.frame`, `.designMode` |
| `toICS`, `downloadICS`, `ToICSOptions` | ICS export |

From `@sean-brydon/chrono/themes`: `THEMES`, `getTheme`, `setTheme`,
`THEME_RESTORE_SCRIPT`.

From `@sean-brydon/chrono/design-mode`: `ChronoDesignMode`,
`DesignModeProvider`, `DesignModeOverlay`, `DesignModeHint`, `useDesignMode`,
`registerNetworkSim`, `getNetworkSim`, `subscribeNetworkSim`,
`NetworkSimHandle`, `PINS`, `PIN_ORDER`.

## Not yet supported

This is 0.1.0. The interaction craft is the finished part; the calendar surface
area is not. Known gaps, so nothing surprises you:

- **No real dates on events.** `CalEvent` is `{ dayIndex, startMin, endMin }` —
  week-relative. An event cannot exist outside the rendered week, and persisted
  positions mean a different week next week. Everything below depends on fixing
  this first.
- **No navigation.** There is no prev/next week or day. `date` anchors the view,
  and ⌘K can jump to a day inside it, but there are no `←`/`→` range controls
  and no `onDateChange` / `onRangeChange`.
- **No month or agenda view.** `week` / `day` / n-day (2–7) only.
- **No recurrence** (no RRULE, no series edit semantics).
- **No timezone support.** Times are floating local; DST is unrepresentable.
- **No multiple calendar sources**, per-source visibility, or colour inheritance.
  Five fixed palette keys, no custom colors.
- **Thin event model** — no location, attendees, meeting URL, busy/free, RSVP
  status, or read-only events.
- **Thin callback surface** — `onEventsChange` and `onCommit` only. No
  `onEventClick`, `onSlotClick`, `onSelectionChange`, `onViewChange`, no
  per-operation create/update/delete callbacks, no imperative handle.
- **No drop constraints** — nothing can refuse a drop (`isSlotDisabled` /
  `canDrop` / min-max date).
- **Not embeddable yet.** `<Chrono />` renders its own `<header>` (wordmark,
  Today, view switcher, Reset) at `h-dvh`. There is no headless/chrome-free
  mode, and geometry (hour height, day range, snap step) is constants rather
  than props.
- **No copy/paste, multi-select, search, or context menus.**
- **Mobile and touch are unpolished** — no long-press create, no touch-sized
  handles, no responsive collapse.
- **No accessibility pass** — no grid semantics, roving tabindex, or live-region
  announcements for drag/create/delete.
- **No tests.** None. Treat the API as unstable until 1.0.

Progress against these lives in [`PLAN.md`](../../PLAN.md) at the repo root.

## License

MIT
