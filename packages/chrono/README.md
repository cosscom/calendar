# @sean-brydon/chrono

A calendar obsessed with micro-perfection, built on [coss ui](https://coss.com/ui).
Hand-tuned drag physics (create / move / resize / all-day spans), a Cron-grade
event panel, seven themes, and a Figma-style design mode — all swappable
through typed component slots.

## Install

```bash
npm install @sean-brydon/chrono
```

```tsx
// app/layout.tsx (or your CSS pipeline)
import "@sean-brydon/chrono/styles.css";
```

Tailwind v4 users: instead of the prebuilt stylesheet you can let your own
pipeline generate the utilities — add
`@source "../node_modules/@sean-brydon/chrono/dist";` to your CSS and import
the token/theme layer from the stylesheet as usual.

## Quick start

```tsx
import { Chrono } from "@sean-brydon/chrono";

// Uncontrolled — internal store, localStorage persistence
export default function Page() {
  return <Chrono view="week" />;
}
```

```tsx
// Controlled — you own the events (zustand, server state, anything)
const [events, setEvents] = useState<CalEvent[]>(initial);
<Chrono events={events} onEventsChange={setEvents} />;
```

`CalEvent.dayIndex` is canonical: `0 = Monday … 6 = Sunday`, regardless of the
active view or `weekStartsOn`.

## Persistence adapters (uncontrolled)

```tsx
<Chrono persistence={false} />                      // ephemeral
<Chrono persistence={localStorageAdapter("mine")} /> // custom key (default)

<Chrono
  persistence={{
    load: () => fetch("/api/events").then((r) => r.json()), // async ok —
    save: (events) =>                                       // seeds render
      fetch("/api/events", {                                // until it lands
        method: "PUT",
        body: JSON.stringify(events),
      }),
  }}
/>
```

`save` fires only on committed changes — drop, panel edit, delete, reset —
never mid-drag.

### Optimistic commits

```tsx
<Chrono
  onCommit={async (change) => {
    await api.apply(change); // reject → the change reverts, the block
  }}                         //   springs back and shakes
/>
```

## Views

```tsx
<Chrono view="week" weekStartsOn={1} />  // 7 columns (default)
<Chrono view="day" />                    // today, full width
<Chrono view={3} date={someDate} />      // n-day (2–7) from a date
```

The in-calendar switcher morphs between views — event blocks FLIP-glide to
their new columns.

## Component slots

Every visual piece swaps out; the engine keeps the physics. Contracts live in
`slots.ts` — each documents the `data-` attributes and hooks the drag engine
requires.

```tsx
import {
  Chrono,
  useChronoStore,
  type EventBlockProps,
} from "@sean-brydon/chrono";

function MyEventBlock({
  event, dayCount, layout, selected, registerNode, onPointerDown,
}: EventBlockProps) {
  const top = minutesToPx(event.startMin);
  const height = minutesToPx(event.endMin - event.startMin);
  const width = 100 / dayCount / layout.cols;
  const left = event.dayIndex * (100 / dayCount) + layout.col * width;
  return (
    <div
      data-cal-event={event.id}                    // ← engine contract
      ref={(n) => registerNode(event.id, n)}       // ← engine contract
      onPointerDown={(e) => onPointerDown(e, event)}
      className="absolute rounded-lg border-2 border-dashed p-1 text-xs"
      style={{ top, height, left: `${left}%`, width: `${width}%` }}
    >
      {event.title}
      <span data-slot="event-time" />              {/* live label target */}
      <div data-resize-edge="start" className="absolute -top-1 h-2 w-full cursor-ns-resize" />
      <div data-resize-edge="end" className="absolute -bottom-1 h-2 w-full cursor-ns-resize" />
    </div>
  );
}

<Chrono components={{ EventBlock: MyEventBlock }} />;
```

Slots: `EventBlock`, `AllDayChip`, `EventPanel`, `TimeGutter`, `DayHeader`,
`NowIndicator`. `TimeGutter` receives the engine's `minutesToPx` scale so a
custom axis can't drift from the grid math.

## Themes

```tsx
import { THEMES, setTheme, THEME_RESTORE_SCRIPT } from "@sean-brydon/chrono/themes";

setTheme("midnight"); // coss | midnight | paper | forest | ultraviolet | terminal | rose
```

Themes persist to localStorage. To avoid a flash on load, inline the restore
script in your root layout:

```tsx
<script dangerouslySetInnerHTML={{ __html: THEME_RESTORE_SCRIPT }} />
```

## Design mode

`⌥D` — annotation pins, hover measurements, live drag telemetry, the theme
picker. On by default:

```tsx
<Chrono designMode={false} />           // off
<Chrono designMode={{ hint: false }} /> // on, without the corner pill
```

Or wrap any non-calendar subtree:

```tsx
import { ChronoDesignMode } from "@sean-brydon/chrono/design-mode";

<ChronoDesignMode>
  <YourApp />
</ChronoDesignMode>;
```

## License

MIT
