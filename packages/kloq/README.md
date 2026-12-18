# kloq

A calendar obsessed with micro-perfection, built on [coss ui](https://coss.com/ui).
Hand-tuned drag physics (create / move / resize / all-day spans), a Cron-grade
event panel, nineteen themes (including ports of Dracula, Nord, Tokyo Night,
Catppuccin, Gruvbox, Solarized and One), and a Figma-style design mode — all
swappable through typed component slots.

> **0.1.0 — read [Not yet supported](#not-yet-supported) first.** The API is
> unstable until 1.0; what's missing is listed, not hidden.

## Install

Two ways in. **npm** is the compiled build:

```bash
npm install @kloq/kloq
```

```tsx
// app/layout.tsx — once, in the root layout (CSS imported in a page only reaches that route)
import "@kloq/kloq/styles.css";
```

The **source registry** copies the whole calendar (engine, views, themes,
design mode) into your repo as source you can edit, through one shadcn CLI command.
Same component, same API — imports change from `@kloq/kloq/...` to
`@/components/kloq/...`:

Add this to `components.json`:

```json
{ "registries": { "@kloq": "https://www.kloq.dev/r/{name}.json" } }
```

This is the current registry host. After the move to coss.com/calendar, copy the updated
registry URL from the live installation guide.

```bash
npx shadcn@latest add @kloq/kloq
```

Every item is also a public URL, so the CLI can install with nothing in
`components.json` — the whole calendar, or one piece of it and whatever that
piece depends on:

```bash
npx shadcn@latest add https://www.kloq.dev/r/kloq.json        # everything
npx shadcn@latest add https://www.kloq.dev/r/core.json        # the headless time grid, no UI primitives
npx shadcn@latest add https://www.kloq.dev/r/month-view.json  # one piece
```

Or let the wizard ask: it runs the shadcn CLI for the pieces you tick and
prints the component that mounts them.

```bash
npx @kloq/kloq init                              # choose interactively
npx @kloq/kloq init --pieces month-view,toolbar  # or name them
npx @kloq/kloq init --all --dry-run              # print the command and the component, run nothing
npx @kloq/kloq list                              # what there is to choose
```

Run it from your app's root. Outside a terminal it needs `--all` or
`--pieces`. It installs by URL from kloq.dev; `--namespace` addresses items as
`@kloq/<item>`, and `--github` installs from the GitHub repository.
The [registry docs](https://www.kloq.dev/docs/registry) list every piece and
option.

A source install's stylesheet goes in your global CSS, after
`@import "tailwindcss"` — not in a layout, because it has to be part of your
Tailwind build. The wizard prints the lines with the paths for your project:

```css
@import "../components/kloq/styles/kloq.css";
@import "../components/kloq/styles/themes.css"; /* the named themes */
```

`core` is `<Kloq>` with nothing mounted. Each optional piece is a plugin you
pass in; `@/components/kloq` (and `@kloq/kloq` on npm) is the same component with
all of them already mounted:

```tsx
import { Kloq } from "@/components/kloq/core"; // npm: "@kloq/kloq/core"
import { monthView } from "@/components/kloq/month";
import { eventPanel } from "@/components/kloq/event-panel";

const plugins = [monthView, eventPanel]; // module-level: keep the array's identity

<Kloq plugins={plugins} />;
```

Assumes `react@^19`, `react-dom@^19` and Tailwind CSS v4 — the same
assumptions every shadcn project already meets. The registry route installs the five npm
dependencies (`@base-ui/react`, `class-variance-authority`, `clsx`,
`lucide-react`, `tailwind-merge`).

`kloq.css` is scoped: every token lives on `[data-kloq-root]` — the calendar
and the container its menus render into — and it never writes to `:root`,
`html`, `body` or `*`. To give the whole page kloq's look, put
`data-kloq-root` on `<body>` and also import `styles/tokens.css` for the
page-level resets.

Light/dark follows a `dark` class on `<html>` (`@custom-variant dark`), the
standard coss/Tailwind convention. Kloq leaves that class alone unless you
call `setScheme` — see [Light / dark](#light--dark). If `<html>` carries
neither `dark` nor `light`, the calendar follows the OS on its own, scoped
to itself.

Everything kloq keeps in `localStorage` (events in uncontrolled mode, theme,
scheme, density, zoom) goes through one prop: `storage={false}` keeps it all
in memory, `storage="acme-user-42"` namespaces the keys.

## Quick start

```tsx
import { Kloq } from "@kloq/kloq";

export default function Page() {
  return (
    <div className="h-dvh">
      <Kloq view="week" />
    </div>
  );
}
```

`<Kloq />` is a client component (`"use client"` is baked into every built
chunk, so it works in a Next.js server component tree without a wrapper).
One caveat: a server component can't read a property off a client export, so
the dotted forms — `Kloq.Toolbar`, `Kloq.Nav`, `Kloq.Reset` — work only in
`"use client"` files. From a server component, use the identical named
exports `KloqToolbar` / `KloqNav` / `KloqReset`.

**It renders no chrome and fills its container** (`h-full`), so give it a box
with a height. The app bar is opt-in, composed from parts that read the same
state the grid does:

```tsx
<div className="h-dvh">
  <Kloq>
    <Kloq.Toolbar>
      <h1 className="text-sm font-semibold">My calendar</h1>
      <div className="flex items-center gap-2">
        <Kloq.Nav />
        <Kloq.Reset />
      </div>
    </Kloq.Toolbar>
  </Kloq>
</div>
```

`<Kloq.Toolbar>` with no children gives you `<Kloq.Nav />` on the left and
`<Kloq.Reset />` on the right. The parts are children of `<Kloq>` rather than
siblings so the keyboard layer still counts a click on **Today** as landing
inside the calendar (and so design mode covers the bar). They're also exported
as `KloqToolbar` / `KloqNav` / `KloqReset`, and anything you build yourself can
read `useKloq()` for the live view, anchor date, `step`, `goToday`,
`switchView`, `jumpToDay` and `reset`.

## The event model

```ts
/** An `Instant` is a string: RFC 3339 with an offset, or `YYYY-MM-DD`. */
type Instant = string;

type CalEvent = TimedCalEvent | AllDayCalEvent;

interface TimedCalEvent extends CalEventCore {
  allDay?: false;
  /** offset-qualified — `"2026-08-07T09:00:00+01:00"` */
  start: Instant;
  end: Instant;
}

interface AllDayCalEvent extends CalEventCore {
  allDay: true;
  /** date-only — `"2026-08-07"` */
  start: Instant;
  /** date-only and **EXCLUSIVE**: a one-day event ends the NEXT day */
  end: Instant;
}

interface CalEventCore {
  id: string;
  title: string;
  description?: string;
  /** absent = take the calendar's colour (see Calendar sources) */
  color?: "blue" | "violet" | "emerald" | "amber" | "rose";
  /** IANA zone. RESERVED — stored, never converted; see the limits section. */
  timeZone?: string;

  /* ── details ─────────────────────────────────────────────────────── */
  location?: string;
  /** a video-call link; the panel shows a Join button for http(s) URLs */
  meetingUrl?: string;
  attendees?: Attendee[];
  /** free/busy. Absent means busy — read it with `isBusy(event)`. */
  busy?: boolean;
  /** panel refuses edits; the grid refuses drag, resize and duplicate */
  readOnly?: boolean;
  /** reserved for multi-calendar sources; no behaviour attached yet */
  calendarId?: string;
  /**
   * RFC 5545 `RRULE` value, no prefix — `"FREQ=WEEKLY;BYDAY=MO,WE"`.
   * Authored by the panel's recurrence field. See the caveat below.
   */
  rrule?: string;
}

interface Attendee {
  /** identity — the dedupe key and the ICS `mailto:` value */
  email: string;
  name?: string;
  /** absent === "pending" — read it with `attendeeStatus(attendee)` */
  status?: "accepted" | "declined" | "tentative" | "pending";
  /** RFC 5545 ROLE=OPT-PARTICIPANT */
  optional?: boolean;
}
```

Every field after `color` is optional and additive — existing stored events
and consumer code keep working untouched.

> **`rrule` is stored, not expanded.** The panel authors and round-trips the
> rule — presets, a custom builder, `UNTIL`/`COUNT` ends, and a live
> human-readable summary — but nothing turns it into occurrences yet, so a
> recurring event still renders exactly once, on its start day. A rule the
> builder can't express (`BYWEEKNO`, multi-valued `BYMONTHDAY`, …) is preserved
> verbatim and shown as a read-only "Custom rule" chip rather than rewritten.

### Instants, and the exclusive all-day end

Events carry real dates. A timed event is a pair of offset-qualified instants;
an all-day event is a pair of date-only strings whose `end` is **exclusive**,
the same convention RFC 5545 uses for a date-only `DTEND`:

```ts
// Thursday 6 Aug, 09:00–10:00
{ id: "a", title: "Standup", color: "blue",
  start: "2026-08-06T09:00:00+01:00", end: "2026-08-06T10:00:00+01:00" }

// OOO Thursday AND Friday — end is the Saturday
{ id: "b", title: "OOO", color: "rose", allDay: true,
  start: "2026-08-06", end: "2026-08-08" }
```

Rendering projects events into the current view as `PlacedEvent`s — visible
column plus minutes from midnight — and commits build instants again at that
boundary. Two behaviours fall out of that projection worth knowing:

- **Events outside the visible range are not rendered.** They stay in the
  store untouched; there is simply no column for them.
- **A timed event that crosses midnight is SPLIT**, into one `PlacedEvent`
  per calendar day it touches — each clipped to its own day and carrying
  `segment: { i, n }`. `n` counts the event's own days, not the visible ones,
  so the pieces keep their identity as you scroll. The cut edges are squared
  off (`continuesBefore(placed)` / `continuesAfter(placed)`) so the halves
  read as one event, and it stays ONE tab stop, one selection and one
  drag: grabbing either half moves the whole thing.

  A segment's id is its base id plus `@<index>` — and a placement that isn't
  split keeps its id byte for byte. See "Two kinds of id" below.

Durations are re-derived in **wall-clock minutes** on every move, resize and
duplicate, never as elapsed milliseconds — so a 1-hour meeting dragged across
a DST boundary is still one hour.

### Two kinds of id

`CalEvent.id` is a **store id**. `PlacedEvent.id` is a **placement id**, and
they are not always the same string:

| The placement is… | Its id is |
| --- | --- |
| an ordinary event inside one day | the store id, byte for byte |
| one occurrence of a series | `` `${storeId}#${occurrenceStart}` `` |
| one day of a cross-midnight event | `` `${base}@${segmentIndex}` `` |
| both at once | `` `${storeId}#${occurrenceStart}@${segmentIndex}` `` |

`store.get(placementId)` returns `undefined` for every form but the first,
**silently** — which has cost this codebase six separate bugs, one of them
destructive. So the two are different TYPES: `PlacedEvent.id` is a branded
`PlacementId`, `KloqStore.get/update/remove` take a `StoreId`, and the
compiler rejects the mistake. `masterIdOf(placementId)` is the bridge.

If you write a custom slot, read identity off `event.source.id` for anything
that touches the store, and use `event.id` for the DOM (`data-cal-event`,
`registerNode`, React keys) — those genuinely want one entry per box.

## Controlled vs uncontrolled

**Uncontrolled** (default) — an internal store owns the array, with persistence:

```tsx
<Kloq defaultEvents={myEvents} />
```

The store is created once per `<Kloq />` instance. `defaultEvents` is read on
first render only; later changes to it are ignored. Undo/redo is built in.

**Controlled** — passing `events` switches the internal store off entirely:

```tsx
const [events, setEvents] = useState<CalEvent[]>(initial);

<Kloq events={events} onEventsChange={setEvents} />;
```

In controlled mode `persistence` and `defaultEvents` are unused, the built-in
history is bypassed, and `⌘Z` / `⇧⌘Z` call your `onUndo` / `onRedo` (they do
nothing if you don't provide them). The in-app **Reset** button and the ⌘K reset
command are also no-ops in controlled mode — resetting is your business.

## Props

All props are optional; `<Kloq />` renders with sample seed events.

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `view` | `"week" \| "workweek" \| "day" \| "month" \| "agenda" \| "year" \| number` | — | **Controlled** when provided. `"workweek"` is Monday–Friday and pages seven days; `number` is a rolling n-day span, clamped to 2–14 and rounded. |
| `defaultView` | same as `view` | `"week"` | Uncontrolled starting view. Ignored when `view` is set. |
| `onViewChange` | `(view: KloqView) => void` | `undefined` | Fired whenever anything asks to change the view — the switcher, `d`/`w`/`m`/`a`/`y`, ⌘K, the context menu. Fires in both modes. |
| `weekStartsOn` | `number` | `1` (Monday) | `0` = Sunday … `6` = Saturday. Affects which week `view="week"` resolves to and which column a month grid starts on. |
| `date` | `Date` | — | **Controlled** anchor date when provided. `"week"` = the week containing it; `"workweek"` = its Monday–Friday; `"day"` = that day; n-day = n days starting there; `"month"` = its month; `"year"` = its year; `"agenda"` = 30 days starting there. |
| `defaultDate` | `Date` | today | Uncontrolled starting anchor. Ignored when `date` is set. |
| `onDateChange` | `(date: Date) => void` | `undefined` | Fired by ‹ ›, **Today**, `←`/`→`, `PageUp`/`PageDown`, `t`, ⌘K jump-to-day, clicking a month/agenda date, and a swipe across a day or week view, which reports the first day it landed on. Fires in both modes. |
| `onRangeChange` | `(start: Date, end: Date, visible: { start: Date; end: Date }) => void` | `undefined` | The fetch range `[start, end)`. Time-grid views include at least one adjacent page on each side for swiping; other views report the visible range. `visible` is the days on screen alone, for a host that loads them first. Fires once on mount and then on every view or date change. |
| `events` | `CalEvent[]` | `undefined` | Providing this enables controlled mode. |
| `onEventsChange` | `(events: CalEvent[]) => void` | `undefined` | Controlled mode only; called with the full next array. |
| `defaultEvents` | `CalEvent[]` | `SEED_EVENTS` | Uncontrolled starting events. Also what **Reset** restores to. |
| `persistence` | `false \| PersistenceAdapter` | `localStorageAdapter()` | Uncontrolled only. `false` = ephemeral. Default key: `kloq:events:v2`. |
| `onCommit` | `(change: KloqChange) => void \| Promise<void>` | `undefined` | Optimistic seam — reject to revert. See below. |
| `designMode` | `boolean \| { hint?: boolean }` | `true` | `false` disables ⌥D entirely; `{ hint: false }` keeps it but hides the corner pill. |
| `workingHours` | `{ start: number; end: number } \| false` | `{ start: 9, end: 17 }` | Hour numbers; `end` is exclusive. `false` disables the tint. The past-dim wash is always on and is not configurable. |
| `components` | `Partial<KloqComponents>` | `DEFAULT_COMPONENTS` | Slot overrides, merged over the defaults. |
| `onUndo` | `() => void` | `undefined` | Controlled mode only — ⌘Z calls this. Ignored when uncontrolled. |
| `onRedo` | `() => void` | `undefined` | Controlled mode only — ⇧⌘Z calls this. Ignored when uncontrolled. |
| `globalShortcuts` | `boolean` | `false` | Let ⌘K / ⌘Z / ⌥D fire while focus is outside the calendar. Everything else (arrows, `c`, `?`, `1`–`5`) is always scoped to the component, so an embedded `<Kloq />` never steals your page's keys. |
| `currentUserEmail` | `string` | — | Who "you" are. Enables the panel's RSVP control, makes conflict detection personal, and is what `showDeclinedEvents` filters against. |
| `showDeclinedEvents` | `boolean` | `true` | With `false` **and** a `currentUserEmail` that appears on an event's attendee list as `declined`, that event is drawn nowhere — grid, lane, month cells, year heat map. It stays in the store and stays findable through ⌘K search. |
| `showWeekNumbers` | `boolean` | `false` | ISO 8601 week numbers in the time grid's gutter corner. ISO, not "the nth week since 1 January" — the two disagree at both ends of a year. Month and year views don't draw them yet. |
| `allDayLane` | `boolean` | `true` | `false` leaves the all-day lane out of the day, week and n-day views. All-day events are not drawn there; month, agenda and year views still show them. |
| `creatable` | `boolean` | `true` | `false` and no gesture makes a new event: no drag, double-click, long-press or keyboard create, no ⌘K quick add, no paste, no duplicate. A click on empty time still fires `onSlotClick`; existing events move and resize as before. |
| `createOnSingleClick` | `boolean` | `false` | `true` lets a single click on an empty time-grid slot create a draft through the same constraint-checked quick-create path as double-click, and disables double-click create so a rapid double-click does not make two drafts. |
| `navigationKeys` | `"range" \| "day"` | `"range"` | What `←`/`→` step by: the whole visible range, or exactly one day whatever the view. `PageUp`/`PageDown` always step the range. |
| `responsive` | `boolean \| { breakpoint?: number; collapseTo?: KloqView }` | `true` | Collapse to a single day when the component's own box is narrower than 640px. The collapse is reported through `onViewChange` and undone on widening; your `view` is never rewritten. |

### Geometry and formatting

Every one of these is a prop; the old module constants (`HOUR_HEIGHT`,
`SNAP_MIN`, …) remain exported as the defaults.

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `children` | `ReactNode` | — | The chrome slot, rendered above the surface. See [Quick start](#quick-start). |
| `className` | `string` | — | Merged onto the root, which is `h-full`. |
| `hourHeight` | `number` | `64` | px per hour. Clamped to 8–480. Also drives the painted hour rules (`--kloq-hour-height`). |
| `dayStartHour` | `number` | `0` | First hour drawn, 0–23. |
| `dayEndHour` | `number` | `24` | Last hour drawn, exclusive, 1–24. Forced above `dayStartHour`. |
| `snapMinutes` | `number` | `15` | Drag/keyboard snap step. |
| `snapFineMinutes` | `number` | `5` | Snap with ⌥ held. |
| `minEventMinutes` | `number` | `15` | Shortest event a drag can produce. |
| `defaultEventMinutes` | `number` | `30` | Length of an event made without a drag — a click, a double-click, the keyboard, a menu — and of the slot `onSlotClick` reports and `constraints` are asked about. |
| `locale` | `string` | — | BCP 47 tag for every date and time label. Omit for `en-US`. |
| `hour12` | `boolean` | — | Force a 12- or 24-hour clock; omit and the locale decides. |
| `messages` | `KloqMessages` | — | Overrides for the calendar's own strings — any subset of the keys in `EN`. English for the rest. |
| `t` | `(key, values?) => string` | — | Your i18n library's own lookup, i18next's `t` as is. Return the key for a string you do not have. |

`dayStartHour`/`dayEndHour` **clip** the day: `<Kloq dayStartHour={7}
dayEndHour={20} />` draws 7am–8pm, the canvas is 13 hours tall, drags clamp to
the window, and events outside it are not placed at all. Everything above the
rendering layer still speaks in absolute minutes from midnight — 9am is `540`
in every configuration.

```tsx
<Kloq hourHeight={48} dayStartHour={7} dayEndHour={20} locale="en-GB" />
```

The resolved object (`KloqSettings`: `minutesToPx`, `durationToPx`,
`pxToMinutes`, `canvasHeight`, `formatRange`, …) is available to slot
components through `useKloqSettings()`, and buildable outside React with
`createSettings(config)`.

## Views

```tsx
<Kloq defaultView="week" weekStartsOn={1} />   // 7 columns (default)
<Kloq defaultView="workweek" />               // Monday–Friday, pages by week
<Kloq defaultView="day" />                     // one day, full width
<Kloq defaultView={9} defaultDate={someDate} />// n-day (2–14) from a date
<Kloq defaultView="month" />                   // 6×7 cells, +N more overflow
<Kloq defaultView="year" />                    // 12 mini-months, density heat map
<Kloq defaultView="agenda" />                  // 30-day list, empty days dropped
```

Switching views FLIP-morphs: shared blocks glide to their new columns (220ms),
entering blocks fade in, and the whole thing is skipped under
`prefers-reduced-motion: reduce`. Stepping the *range* is a different gesture
and gets a different treatment — a short directional slide of the surface,
because a step swaps the event set rather than re-laying out the same one.

**Month** packs each week row into slots measured from the real cell height, so
a multi-day event is one continuous bar rather than one chip per day, and the
`+N more` overflow is a real focusable button opening a popover of the hidden
events. **Agenda** groups chronologically by day and drops empty days, telling
you how many it dropped.

**Year** is twelve mini-months with a per-day density wash: click a day to
open it, a month heading to open that month. It is the one view that does not
run through `projectEvents` — 365 columns of placement to produce one integer
per day would make the roving index, the keyboard walk and the FLIP snapshot
all O(year) — so it aggregates straight off the store instead. That
aggregation is exported and pure:

```ts
import { densityByDay, loadOn } from "@kloq/kloq";

const density = densityByDay(events, { start, end });
loadOn(density, someDay); // { count: 3, minutes: 210, bucket: 2 }
```

Buckets are driven by booked **minutes**, not by event count — one eight-hour
offsite is a full day and three fifteen-minute standups are not — and the
ramp is `color-mix`ed from `--foreground`, so it holds in every theme. Colour
is never the only channel: each day's accessible name carries the real count.
Days outside their own mini-month are omitted rather than dimmed, because with
twelve months on screen the same day would otherwise be drawn twice, wearing
the same heat both times.

## Navigation

```tsx
// uncontrolled: the component owns view + date, and still reports out
<Kloq onViewChange={console.log} onDateChange={console.log} />

// controlled: nothing moves unless you move it
const [view, setView] = useState<KloqView>("week");
const [date, setDate] = useState(new Date());

<Kloq
  view={view}
  onViewChange={setView}
  date={date}
  onDateChange={setDate}
  onRangeChange={(start, end) => fetchEvents(start, end)}
/>;
```

‹ › step by the **current view's unit** — a day, n days, a week, a calendar
month, a year, or an agenda page. A month step normalises the anchor to the
1st and a year step to 1 January, so stepping from Jan 31 lands on February
rather than March 3, and stepping from 29 February can't drift to 1 March.

`←`/`→` follow the same unit by default; `navigationKeys="day"` makes them
move exactly one day whatever the view. `PageUp`/`PageDown` always step the
range.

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
<Kloq persistence={false} />                        // ephemeral
<Kloq persistence={localStorageAdapter("my:key")} /> // custom key

<Kloq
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

### Payload versioning

The stored payload is versioned:

```json
{ "v": 2, "events": [ /* CalEvent[] */ ] }
```

`load()` accepts that, and also a **bare array**, which is what v1 wrote before
events carried dates. A v1 event was `{ dayIndex, startMin, endMin }` — there
is no date in it, so it can't be read literally. `migrateV1(events, now)` maps
each `dayIndex` (canonical, Monday-based) onto the **Monday-start week
containing `now`**, using the same `resolveView` arithmetic everything else
uses, converts the minutes to instants, and turns v1's *inclusive*
`endDayIndex` into the *exclusive* all-day `end`. The result is written back
as v2 immediately, so the reinterpret happens once rather than sliding forward
a week at a time.

That is lossy on purpose — the alternative is discarding a user's events on
upgrade. The v1 key (`kloq:events:v1`) is read, not deleted.

Anything else — corrupt JSON, a version this build doesn't know, an object of
the wrong shape — loads as `null`, so the seeds stay. Individual malformed
events inside an otherwise valid payload are dropped rather than rendered.

`migrateV1`, `readPayload` and `isV2Event` are exported and pure, so a custom
adapter (a backend, IndexedDB) can reuse the same versioning.

## The optimistic `onCommit` seam

Every committed change is applied to the store immediately, then handed to
`onCommit`. If the returned promise **rejects**, kloq restores the previous
array and animates the affected blocks back: a FLIP spring from where the failed
commit put them (`springLinear()`, 320ms), followed by a 260ms shake.

```tsx
import { Kloq, type KloqChange } from "@kloq/kloq";

<Kloq
  onCommit={async (change: KloqChange) => {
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
type KloqChange =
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
| `EventBlock` | `event, dayCount, dayNamesShort, layout {col, cols}, selected, registerNode, onPointerDown` | `data-cal-event={id}` on the root, `registerNode(id, node)`, forward `onPointerDown(e, event)`, a `[data-slot="event-time"]` node for live label writes, `[data-resize-edge="start"\|"end"]` zones |
| `AllDayChip` | `event, dayCount, dayNamesShort, row, rowHeight, selected, registerNode, onPointerDown` | same, but `[data-lane-edge="left"\|"right"]` for horizontal resize; must use the same left/width math |
| `EventPanel` | `event, dayNamesLong, dayNamesShort, isNew, getAnchor, onClose, onToggleAllDay` | `getAnchor(id)` returns the live block node to anchor against; `onToggleAllDay(allDay)` promotes to / demotes from the all-day lane — the keyboard's only route in, since the drag gesture needs a pointer. Reuse `useAnchoredPanel`, `useFollowDrag`, `usePanelKeys`, `useTimeEdit`, `PANEL_WIDTH`, and `AttendeeChip` from `@kloq/kloq/event-panel` (or `@kloq/kloq`) when authoring a custom panel |
| `TimeGutter` | `minutesToPx, startHour, endHour, height` | position labels with the provided `minutesToPx` — never a re-derived scale |
| `DayHeader` | `date, index, isToday, nameShort` | `data-cal-day-header` on the root (used by the view-switch FLIP) |
| `NowIndicator` | `todayIndex, dayCount` | none |

`AttendeeChip` hides the RSVP status control when `onCycle` is omitted and the optional/required
toggle when `onToggleOptional` is omitted. Custom panels can expose only the choices they persist;
the remove action remains available when the chip is editable.

```tsx
import {
  Kloq,
  minutesToPx,
  type EventBlockProps,
} from "@kloq/kloq";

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

<Kloq components={{ EventBlock: MyEventBlock }} />;
```

Inside a slot, `useChronoStore()` gives you the commit surface
(`add` / `update` / `remove` / `get` / `reset`) — that's how the default event
panel writes. Calling it outside `<Kloq>` throws.

## Themes

Nineteen themes, each defined for **both light and dark**, varying colours,
radius, font and shadow. They are CSS blocks (`html[data-kloq-theme="…"]`)
shipped in `styles.css`; this module is just the metadata and the apply/persist
side.

Three families, distinguished by `theme.family`:

| family   | ids |
| -------- | --- |
| `coss`   | `coss` `midnight` `paper` `forest` `ultraviolet` `terminal` `rose` |
| `editor` | `dracula` `nord` `tokyo-night` `catppuccin` `gruvbox` `solarized` `one` |
| `saas`   | `calcom` `graphite` `ember` `geist` `ivory` |

The `editor` set are ports of well-known code-editor palettes, mapped onto the
same semantic tokens. Each one has a genuine upstream light *and* dark palette
— Alucard for Dracula, Tokyo Night Day, Catppuccin Latte, One Light, and so on
— so none of the light variants are invented. `theme.credit` names the
upstream project.

The `saas` set rebuilds the look of well-known products — Cal.com, and
Linear / Raycast / Vercel / ChatGPT under neutral names — from their public
CSS: radius, border alpha, shadow stacks and type were measured rather than
guessed. Geist reads `--font-geist-sans` and Cal.com reads `--font-cal-sans`
when the host defines them, and fall back to the theme's stack otherwise.

Every theme also sets `--shadow-xs` / `--shadow-sm` / `--shadow-md` /
`--shadow-lg` (built on `--shadow-color`), which every elevated surface —
popovers, menus, dialogs, cards, form controls, the drag lift — reads at
runtime. A flat theme sets them near-transparent; a heavy one stacks them.

```tsx
import {
  THEMES,      // [{ id, name, family, origin?, credit?, swatch }, …]
  getTheme,    // current id, "coss" when unset
  setTheme,
  THEME_RESTORE_SCRIPT,
} from "@kloq/kloq/themes";

setTheme("dracula");
```

### Light / dark

The theme axis and the light/dark axis are independent — every theme renders
in both. Scheme follows the coss convention of a `dark` class on `<html>`.

```tsx
import {
  getScheme,        // stored preference: "light" | "dark" | "system"
  resolveScheme,    // what's actually on screen: "light" | "dark"
  setScheme,
  toggleScheme,     // flips, resolving "system" first; returns the new scheme
  watchSystemScheme, // keeps "system" live; returns an unsubscribe
} from "@kloq/kloq/themes";

setScheme("dark");
setScheme("system"); // clears the preference and follows the OS
```

If you already drive a `dark` class yourself, ignore all of this — kloq only
touches the class once `setScheme` is called. `<Kloq />` calls
`watchSystemScheme()` on mount so "system" stays live; both axes are also
available from ⌘K.

`setTheme` stamps `<html data-kloq-theme>`, persists to `localStorage`
(`kloq-theme`), and — motion permitting — crossfades the swap over ~200ms.
`"coss"` is the default and is represented by the *absence* of the attribute.

To avoid a flash of the default theme, inline the restore script in your root
layout:

```tsx
<script dangerouslySetInnerHTML={{ __html: THEME_RESTORE_SCRIPT }} />
```

The design-mode inspector includes a theme picker, so you get theme switching
for free even without wiring your own UI.

## Design mode

`⌥D` toggles a Figma-style inspector over the calendar: hover inspection with a live computed-style readout (size, radius,
padding, type, gap), a craft-bus panel streaming drag state / time / velocity in
real time, an 8pt grid toggle, and the theme picker. It's on by default.

```tsx
<Kloq designMode={false} />           // off
<Kloq designMode={{ hint: false }} /> // on, without the corner pill
```

Wrap any non-calendar subtree to get the same inspector over your own UI —
annotate elements with `data-craft` / `data-craft-label`:

```tsx
import { KloqDesignMode } from "@kloq/kloq/design-mode";

<KloqDesignMode hint={false}>
  <YourApp />
</KloqDesignMode>;
```

### Network panel

Design mode grows a **Network** section when you register a simulator (or a real
network shim). Nothing renders when none is registered — this is how the demo
drives latency and failure rates against the `onCommit` seam.

```tsx
import { registerNetworkSim } from "@kloq/kloq/design-mode";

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
| `←` `→` | With a selection: walk to the nearest event in the next/previous column. With none: step the visible range |
| `PgUp` `PgDn` | Step the visible range, selection or not |
| `t` | Back to today |
| `d` `w` `m` `y` `a` | Day / week / month / year / agenda view |
| `⌥` + arrows | Nudge the selected event one snap step (all-day chips move a day at a time) |
| `⌥⇧↑` / `⌥⇧↓` | Grow / shrink the selected event from its end edge |
| `⌘Z` | Undo |
| `⇧⌘Z` | Redo |
| `⌘K` | Command menu (also works while typing) |
| `⌥D` | Toggle design mode |
| `?` | Shortcuts sheet |

Keys are bound on `window` and ignored while you're typing in an
input / textarea / select / `contenteditable` (except `⌘K`). `↑`/`↓` with no
selection select the first event of today, else the first event overall; `←`/`→`
with no selection step the range instead, the way they do elsewhere. Keyboard
motion runs on a shorter spring than pointer motion — a keypress has no momentum
to honor.

The `⌘K` menu covers: new event, go to today, jump to any visible day, switch
view, switch theme, toggle design mode, reset sample events, and the shortcuts
sheet.

## Recurrence

`CalEvent.rrule` holds an RFC 5545 rule; `exdates` excludes occurrences and
`recurrenceId` back-references a detached one.

Expansion is a **seam, not a dependency** — no `rrule` package is bundled. The
built-in engine covers everything the builder can author; a host that needs
more registers its own:

```ts
import { registerRecurrenceEngine, expandRecurrence, canExpand } from "@kloq/kloq";

registerRecurrenceEngine((event, range) => myEngine.expand(event, range));
```

It is bounded on purpose: `FREQ=DAILY` with no `UNTIL` over a decade-wide
window returns a prefix and reports `truncated`, rather than hanging.

A recurring instance's placement id is `` `${masterId}#${occurrenceStart}` ``,
which keeps React keys, the node registry and the FLIP snapshot correct without
a special case. **If you write to the store from a placement, resolve the
master first** — `masterIdOf(id)`, or `placed.source.id`:

```ts
store.update(masterIdOf(placed.id), { color: "rose" });   // ✅
store.update(placed.id, { color: "rose" });               // ✗ silently no-ops
```

Editing or deleting an occurrence asks the scope question — this event / this
and following / all events — and `editOccurrence`/`deleteOccurrence` return a
plan of ordinary store commits, so undo/redo and `onCommit` cover series edits
for free.

**Gestures ask too.** Dragging, resizing or ⌥-nudging one occurrence of a
series is ambiguous — this Wednesday, or every Wednesday? — so the commit is
*deferred*: the engine leaves the block welded exactly where you dropped it (a
dialog about a drop has to describe something still on screen), the dialog
asks, and the plan lands on your answer. Dismissing declines the drop and the
block springs home on the same physics Escape uses. That contract is the
engine's `CommitResult`:

```ts
type CommitResult = void | Promise<boolean>;
```

`void` commits synchronously, as a non-recurring event always has. A promise
means "not yet" — resolve `true` once the store is updated *and flushed*,
`false` to decline. A colour change never asks: colour belongs to the event.

## Reminders, conflicts and RSVP

```ts
reminders?: { minutesBefore: number; method?: "popup" | "email" }[]
organizer?: string
```

**Reminders compute, they never deliver.** `nextReminderAt(event, reminders,
now)` and `nextReminderAcross(events, now)` give you fire times; arming a timer
and raising a notification is the host's, exactly like `onCommit`.

`findConflicts(events, opts)` reports busy-time collisions. It is
attendee-aware — two events only clash *for a person* if they share guests —
and deliberately **never blocks**: a calendar that refuses a double-booking is
wrong, one that fails to mention it is unhelpful. Touching events don't warn
(intervals are half-open), and all-day banners are excluded by default, since a
banner labels a day rather than occupying hours.

## Multiple calendars

The component never owns provider auth. A host registers what it has connected
— real or mocked:

```ts
registerCalendarAccount(
  { id: "acct", label: "sean@cal.com", provider: "google" },
  { id: "personal", name: "Personal", color: "blue", isDefault: true },
  { id: "work", name: "Work", color: "violet" },
);
```

Events carry `calendarId`; an event's own colour wins and its calendar's fills
in for the events that have none (`CalEvent.color` is **optional** — absent
means "take my calendar's", which is what lets a source colour tint a whole
calendar while a colour you picked by hand stays picked). Hidden calendars
filter out of the grid.
An event whose `calendarId` is unknown stays **visible** — a half-loaded
account must never blank someone's week.

## Time zones

```tsx
<Kloq displayTimeZone="Asia/Tokyo" timeZones={["America/Los_Angeles", "UTC"]} />
```

`displayTimeZone` draws the whole calendar in another zone. `timeZones` adds
gutter columns beside the local one — DST-correct and right for half- and
quarter-hour zones, because offsets come from `Intl` rather than arithmetic.

`instantFromWallClock` resolves the two DST hazards explicitly: a **gap** (a
wall time that never happened) shifts forward past it, and an **overlap** (one
that happened twice) takes the earlier instant — matching Temporal, ICU and
java.time. `resolveWallClock` returns which case you hit if you need to ask.

## Quick add, search and selection

`parseQuickAdd("lunch with sam@x.com tomorrow 1pm at Padella", now)` returns a
draft plus `tokens` carrying exact source offsets, so a UI can underline what it
understood. `parseMoveTarget` is the same idea for relocating an existing
event — `"next tuesday"` keeps the time of day, `"3pm"` keeps the date, `"+2h"`
shifts, and the duration is always preserved.

Multi-select is ⌘-click, ⇧-click, ⇧-arrows, ⌘A and ⌘-drag for a marquee.
⌘C/⌘X/⌘V use the **system clipboard**, writing `text/calendar` and plain text,
so copying into an email does something sensible and pasting a real `.ics`
snippet works. A multi-event paste is **one** undo step, via `store.batch()`.

## ICS import

`parseICS(text)` is the inverse of `toICS` — pure, and it never throws:

```ts
const { events, skipped, warnings } = parseICS(await file.text());
```

Every drop is reported rather than silently swallowed: `VTODO`, cancelled
events and `RECURRENCE-ID` overrides are skipped, and `VALARM`/`EXDATE`/`X-*`
are noted as unrepresented. `TZID` is the one approximation — no tz database
ships with the component, and rejecting every zoned event would reject most
real files, so the wall clock is read as local and the zone name preserved on
`CalEvent.timeZone`.

## ICS export

```tsx
import { toICS, downloadICS } from "@kloq/kloq";

downloadICS(placedEvent, { prodId: "acme" });
const text = toICS(placedEvent);
```

Both take a `PlacedEvent` (what the slots receive) and read the dates off
`event.source`, the store event — so the export is never clipped to what the
view happened to be showing. Times are exported as floating local time (no TZ
conversion); all-day events pass their stored exclusive `DTEND` straight
through. Single event per file; there is no whole-calendar export.

The default event panel exposes this automatically (`⌘⇧E`).

## Exported helpers

From `kloq`:

| Export | What it is |
| --- | --- |
| `Kloq`, `KloqProps` | The component and its props |
| `CalEvent`, `TimedCalEvent`, `AllDayCalEvent`, `CalEventPatch`, `Instant`, `PlacedEvent`, `KloqView`, `ViewDescriptor` | Core types |
| `PlacementId`, `StoreId`, `asPlacementId(s)` | The two id kinds, kept apart by the compiler — see "Two kinds of id" |
| `continuesBefore(placed)` / `continuesAfter(placed)` | Is this placement's edge a midnight cut? What a custom `EventBlock` squares off |
| `masterIdOf(placementId)` / `withoutSegment(id)` / `segmentIndexOf(id)` | Placement id → store id, and the two suffixes individually |
| `nodesFor(registry, storeId)` / `nodeFor(...)` / `entriesFor(...)` | Every DOM node belonging to one store event — a series has one per occurrence, a split event one per day |
| `resolveView(view?, weekStartsOn?, date?, { locale }?)` | View → `{ dayCount, days, todayIndex, namesShort, namesLong }` |
| `instantAt(view, col, min)` / `dateOnlyAt(view, col)` / `dateOnlyAfter(view, col)` | Build an instant from a visible column. `dateOnlyAfter` is the exclusive all-day end |
| `instantPlus(instant, min)` / `wallMinutesBetween(a, b)` / `daysBetween(a, b)` | Wall-clock duration arithmetic — DST-safe by construction |
| `parseInstant(s)` / `isDateOnly(s)` / `toDateOnlyString(d)` / `minutesOfDate(d)` | Instant ↔ `Date` |
| `minutesToPx(min)` / `pxToMinutes(px)` | The DEFAULT px↔time mapping (64px/hour, 0–24). Configured geometry lives on `KloqSettings` |
| `formatMinutes(min, opts?)` / `formatRange(start, end, opts?)` | `"9:30 AM"` / `"9 AM – 10 AM"`. `opts` is `{ locale?, hour12? }`; omit it for the legacy en-US 12-hour output |
| `HOUR_HEIGHT` `SNAP_MIN` `SNAP_FINE_MIN` `MIN_EVENT_MIN` | `64` `15` `5` `15` — the defaults behind the config props |
| `KloqConfig`, `KloqSettings`, `createSettings(config?)`, `DEFAULT_CONFIG`, `DEFAULT_SETTINGS`, `useKloqSettings()` | Geometry + formatting configuration |
| `KloqToolbar`, `KloqNav`, `KloqReset`, `useKloq()`, `KloqChrome` | The composable app bar (also `Kloq.Toolbar` / `.Nav` / `.Reset`) |
| `EVENT_COLORS` | Per-color class/token map (`tint`, `bar`, `text`, `solid`, `ring`) |
| `springLinear(stiffness?, damping?, samples?)` | Damped spring sampled into a CSS `linear()` easing — defaults `380, 30, 40` |
| `useChronoStore()` | The commit surface, inside `<Kloq>` |
| `KloqStore`, `KloqChange`, `OnCommit`, `PersistenceAdapter` | Store types |
| `localStorageAdapter(key?, legacyKey?)` | Default persistence adapter; reads `{ v: 2, events }` and migrates a v1 payload |
| `migrateV1(raw, now?)`, `readPayload(raw, now?)`, `isV2Event(x)`, `PAYLOAD_VERSION`, `PayloadV2` | Payload versioning |
| `SEED_EVENTS`, `buildSeedEvents(now?)`, `newEventId()` | The sample data (anchored on the week containing `now`) and the id generator |
| `STORAGE_KEY` | `"kloq:events:v2"` — the default localStorage key |
| `DEFAULT_COMPONENTS` + the six `*Props` types | Slot defaults and contracts |
| `WorkingHours` | `{ start: number; end: number }` |
| `craftBus`, `CraftEvent`, `DragFrame`, `DragKind` | Zero-render drag telemetry: `subscribe`, `emit`, `.frame`, `.designMode` |
| `toICS`, `downloadICS`, `ToICSOptions` | ICS export |

From `@kloq/kloq/themes`: `THEMES`, `getTheme`, `setTheme`,
`THEME_RESTORE_SCRIPT`.

From `@kloq/kloq/design-mode`: `KloqDesignMode`,
`DesignModeProvider`, `DesignModeOverlay`, `DesignModeHint`, `useDesignMode`,
`registerNetworkSim`, `getNetworkSim`, `subscribeNetworkSim`,
`NetworkSimHandle`.

## Not yet supported

This is 0.1.0. Known gaps, so nothing surprises you:

- **Recurrence expansion covers what the builder emits**, not all of RFC 5545.
  `canExpand()` tells you; anything else needs `registerRecurrenceEngine`.
- **Thin per-operation callbacks.** `onEventsChange`, `onCommit`,
  `onViewChange`, `onDateChange` and `onRangeChange` exist; discrete
  create/update/delete callbacks and an imperative handle do not.
- **No continuous/infinite scroll** across weeks.
- **Reminders compute, they don't deliver.** `nextReminderAt` is the seam;
  arming a timer and showing a notification is the host's job, deliberately.
- **Scheduling links, conferencing providers and rooms** are modelled only
  where noted; there is no booking flow — and there will never be provider
  auth in this package.
- **Not virtualized.** The pure projection has been benchmarked at up to
  50,000 stored events, but rendering thousands of blocks in one visible range
  still needs host-side paging or a narrower view.
- **Accessibility is improving but incomplete.** What is in place: a polite and an assertive live
  region announcing every commit (drag, keyboard, create, delete, undo/redo,
  colour, view and range changes, and — assertively — an optimistic commit
  that came back rejected); a shared roving tabindex so the whole calendar is
  one tab stop; per-column `role="list"` structure with real day names; focus
  management across create, delete, undo, view switch and panel close; and a
  contrast guarantee for event text derived from the theme's own
  `--foreground`, checked across every colour × theme × scheme in the test
  suite. Not yet verified with a real screen reader.

`CalEvent.timeZone` is *provenance, not placement*: delete it and the calendar
renders identically, because the instants alone place the block. It records
the zone a wall-clock time was authored in, so "9am in London" can still say so
when you're reading the calendar in Tokyo.

## License

The npm package and source files delivered through the public kloq registry
are MIT licensed. The registry installs a copy of the license with the source.
