import * as react from 'react';
import react__default, { ComponentType, RefObject } from 'react';
export { KloqScheme, KloqTheme, SCHEME_STORAGE_KEY, THEMES, THEME_RESTORE_SCRIPT, THEME_STORAGE_KEY, getScheme, getTheme, resolveScheme, setScheme, setTheme, toggleScheme, watchSystemScheme } from './themes.js';

/** Shared calendar domain types + grid constants. */
/** RSVP state for an invitee. Absent is treated as "pending". */
type AttendeeStatus = "accepted" | "declined" | "tentative" | "pending";
/**
 * One invitee. `email` is the identity — it's what dedupes a list and what
 * the ICS `ATTENDEE` property serialises as a `mailto:` value.
 */
interface Attendee {
    email: string;
    name?: string;
    status?: AttendeeStatus;
    /** RFC 5545 `ROLE=OPT-PARTICIPANT` — presence is nice-to-have, not required */
    optional?: boolean;
}
/**
 * How a reminder wants to reach you. The component NEVER delivers either —
 * see {@link Reminder}.
 */
type ReminderMethod = "popup" | "email";
/**
 * One alert on an event, as an offset from its start.
 *
 * `minutesBefore` is positive for "before" (10 = ten minutes before the
 * event), 0 for "at time of event", and negative for "after" — the same sign
 * convention RFC 5545's negative `TRIGGER` duration has, just flipped so the
 * common case reads without a minus sign.
 *
 * **This is data, not behaviour.** Nothing in the component schedules,
 * fires, or notifies. A host computes fire times with `nextReminderAt`
 * (`lib/reminders.ts`) and owns the timer / service worker / push channel —
 * the same seam shape as `onCommit` and `registerNetworkSim`.
 */
interface Reminder {
    minutesBefore: number;
    method?: ReminderMethod;
}
/**
 * Everything a stored event carries that has nothing to do with *when* it is.
 * The `when` is the discriminated part — see `CalEvent` below.
 */
interface CalEventCore {
    id: string;
    title: string;
    description?: string;
    /** palette key, resolved to coss theme tokens */
    color: "blue" | "violet" | "emerald" | "amber" | "rose";
    /** free-text place — a room, an address, "Zoom" */
    location?: string;
    /** video-call link; rendered as a Join affordance */
    meetingUrl?: string;
    /** invitees, in insertion order; `email` is the dedupe key */
    attendees?: Attendee[];
    /**
     * Who owns the invite — RFC 5545 `ORGANIZER`, as a bare address.
     *
     * Deliberately its own field rather than "the first attendee": the
     * attendee list is a *set* that gets sorted, deduped and removed from, so
     * a positional reading of it would silently reassign the role the first
     * time someone drops off the invite. An organiser also need not be an
     * attendee at all (a delegate booking a room), and the reverse — an
     * attendee list with no organiser — is just an event you own.
     */
    organizer?: string;
    /**
     * Alerts, as offsets from the start. Order and duplicates are not
     * meaningful; `normalizeReminders` (`lib/reminders.ts`) is what puts a
     * list in canonical form before it's stored.
     *
     * Nothing here delivers them — see {@link Reminder}.
     */
    reminders?: Reminder[];
    /** free/busy. Absent means busy — the default a calendar assumes. */
    busy?: boolean;
    /** the event can't be edited, moved, resized or deleted from this UI */
    readOnly?: boolean;
    /** source calendar this event belongs to (multi-calendar; no UI yet) */
    calendarId?: string;
    /**
     * RFC 5545 `RRULE` value, without the `RRULE:` prefix —
     * `"FREQ=WEEKLY;BYDAY=MO,WE"`. Authored by the recurrence builder
     * (`calendar/rrule-builder.tsx`) and parsed by `lib/rrule.ts`.
     *
     * The rule *field* only: nothing expands it yet, so a recurring event still
     * renders exactly once, on its own start day. Expansion is PLAN.md item 11b
     * and lands as a seam (`expandRecurrence`), not as behaviour hidden here.
     * A rule the builder can't express round-trips untouched and shows as a
     * read-only chip.
     */
    rrule?: string;
    /**
     * IANA zone the event is authored in (`"Europe/London"`). RESERVED: the
     * grid still draws in the viewer's local zone and nothing converts yet —
     * this exists so payloads written today survive the timezone work.
     */
    timeZone?: string;
}
/**
 * A timed event: two offset-qualified instants.
 * `"2026-08-07T09:00:00+01:00"` — the offset is always the one actually in
 * force at that moment, so the pair round-trips through `parseInstant`.
 */
interface TimedCalEvent extends CalEventCore {
    allDay?: false;
    start: Instant;
    end: Instant;
}
/**
 * An all-day event: two date-only instants, `"2026-08-07"`.
 *
 * **`end` is EXCLUSIVE** — the same convention RFC 5545 uses for a date-only
 * `DTEND`, and the reason a one-day event is `start: "…-07", end: "…-08"`.
 * Every lane surface below the projection is inclusive; the conversion lives
 * in exactly two places (`dateOnlyAfter` on commit, `endCol - 1` in the
 * projection) and nowhere else.
 */
interface AllDayCalEvent extends CalEventCore {
    allDay: true;
    start: Instant;
    end: Instant;
}
/**
 * A stored event. A discriminated union on `allDay`, because `startMin`/
 * `endMin` used to be required-but-meaningless on an all-day banner (the OOO
 * seed carried `0, 0`) and the compiler had nothing to say about it.
 */
type CalEvent = TimedCalEvent | AllDayCalEvent;
/**
 * A partial update. `Partial<Omit<CalEvent, "id">>` collapses the union, so
 * this is deliberately loose: it can express "make this all-day" and the
 * store re-asserts the union with a cast when it applies the spread.
 */
type CalEventPatch = Partial<Omit<CalEvent, "id">>;
/** Busy unless explicitly marked free — absent `busy` is busy. */
declare const isBusy: (e: Pick<CalEvent, "busy">) => boolean;
interface PlacedEvent {
    id: string;
    title: string;
    description?: string;
    color: CalEvent["color"];
    location?: string;
    meetingUrl?: string;
    attendees?: Attendee[];
    busy?: boolean;
    readOnly?: boolean;
    calendarId?: string;
    allDay: boolean;
    /** VISIBLE COLUMN, not a canonical weekday */
    dayIndex: number;
    /** inclusive last column; always `=== dayIndex` for a timed event */
    endDayIndex: number;
    startMin: number;
    endMin: number;
    /**
     * Which piece of a split event this is. Reserved for cross-midnight
     * splitting, which arrives with real instants — until then a placement
     * is always the whole event, so this is always `{ i: 0, n: 1 }`.
     */
    segment: {
        i: number;
        n: number;
    };
    /** the store event this placement came from */
    source: CalEvent;
}
type KloqView = "week" | "day" | "month" | "agenda" | number;
/**
 * What *shape* a view is, independent of how many days it happens to show.
 *
 * The distinction matters in exactly two places and nowhere else:
 *  - the renderer picks a surface (time grid / month cells / agenda list)
 *  - navigation steps by the view's own unit (a day, n days, a week, a
 *    month, an agenda page)
 *
 * `"days"` is the n-day view; its `dayCount` carries the n.
 */
type KloqViewKind = "day" | "days" | "week" | "month" | "agenda";
/**
 * n-day bounds. Notion's own menu goes to 9 with an "Other…" escape hatch,
 * so a hard clamp at 7 was a real limitation rather than a considered one.
 * Two is the floor because a 1-day n-view is just `"day"`.
 */
declare const MIN_N_DAY_VIEW = 2;
declare const MAX_N_DAY_VIEW = 14;
/** A month grid is always 6 rows of 7 — a stable height beats a jumping one. */
declare const MONTH_WEEKS = 6;
declare const MONTH_DAYS: number;
/** How many days one page of the agenda covers, and what ‹ › step by there. */
declare const AGENDA_DAYS = 30;
/** The shape of a view. `2` and `9` are both `"days"`; their `n` is `dayCount`. */
declare function viewKind(view: KloqView): KloqViewKind;
/** Does this view draw the scrollable hour grid (and therefore the lane, the
 *  now-line, and the drag engine)? Month and agenda do not. */
declare function isTimeGridView(view: KloqView | KloqViewKind): boolean;
interface ViewDescriptor {
    /** the view's shape — which surface renders, and what ‹ › step by */
    kind: KloqViewKind;
    /** visible column count */
    dayCount: number;
    /** actual date per column, local midnight, consecutive */
    days: Date[];
    /** column showing today, or -1 */
    todayIndex: number;
    /** per-column labels derived from real dates */
    namesShort: string[];
    namesLong: string[];
    /**
     * Month views only: local midnight on the 1st of the month being shown.
     * `days` for a month runs from the week-aligned cell *before* it to the one
     * after, so the month itself can't be read off `days[0]`.
     */
    month?: Date;
}
/**
 * The part of a view any date helper actually needs. Taking this rather than
 * a full `ViewDescriptor` lets the context menus — which are handed a bare
 * `days` array — build instants without inventing a descriptor.
 */
interface DayColumns {
    days: Date[];
}
/** Back up to the `weekStartsOn`-aligned start of `d`'s week. Never mutates. */
declare function startOfWeek(d: Date, weekStartsOn?: number): Date;
/**
 * Resolve a view into concrete columns.
 * - `"week"`:   weekStartsOn-aligned week containing `date` (7 columns)
 * - `"day"`:    just `date`, full width
 * - `n`:        n days starting at `date`, clamped to 2–14
 * - `"month"`:  the 6×7 grid covering `date`'s month, week-aligned, so the
 *               first and last rows carry adjacent-month days (42 columns)
 * - `"agenda"`: a rolling 30-day page starting at `date`
 *
 * Month and agenda return a *wide* descriptor on purpose: `projectEvents`
 * takes columns, so the same projection feeds every surface and nothing has
 * to grow a second placement path.
 */
declare function resolveView(view?: KloqView, weekStartsOn?: number, date?: Date): ViewDescriptor;
/**
 * A point in time, serialised.
 *
 *  - timed:   RFC 3339 with an offset — `"2026-02-11T09:30:00+01:00"`
 *             (a bare local datetime, no offset, is read as local time)
 *  - all-day: a date-only calendar day — `"2026-02-11"`
 */
type Instant = string;
/**
 * Is this instant a date-only (all-day) value rather than a moment?
 *
 * A shape check, not a validity check: `"2026-13-40"` matches, and then
 * rolls over in `parseInstant` the way `new Date(y, m, d)` does.
 */
declare function isDateOnly(s: Instant): boolean;
/**
 * Epoch milliseconds for an instant, or `NaN` if it can't be parsed
 * (same failure mode as `Date.parse`, so callers can `Number.isNaN` it).
 *
 * Date-only values resolve to LOCAL midnight — `new Date("2026-02-11")`
 * would give UTC midnight, which is the wrong day in half the world.
 */
declare function parseInstant(s: Instant): number;
/** Local calendar day of a Date as `"YYYY-MM-DD"`. */
declare function toDateOnlyString(d: Date): Instant;
/** Minutes from local midnight — the grid's y axis. Seconds are dropped. */
declare function minutesOfDate(d: Date): number;
/**
 * Whole local calendar days from `a` to `b`. Rounds, so a 23- or 25-hour DST
 * day still counts as one — the arithmetic a calendar means by "a day".
 */
declare function daysBetween(a: Date, b: Date): number;
/**
 * An event's duration in WALL-CLOCK minutes.
 *
 * Not elapsed milliseconds: a 1h meeting dragged across a spring-forward
 * boundary must stay 1h, and `end - start` in ms would make it 0h or 2h. So
 * the day difference is counted in calendar days and the remainder in
 * minutes-from-midnight, which is exactly what the grid draws.
 *
 * Returns 0 if either instant is unparseable.
 */
declare function wallMinutesBetween(start: Instant, end: Instant): number;
/**
 * The instant at `minutes` past midnight in visible column `col`.
 *
 * Wall-clock arithmetic, so DST does what a calendar expects: minutes are
 * added to local midnight and the offset is read off the RESULT. A time
 * that doesn't exist (spring-forward gap) normalises forward, exactly as
 * `Date` does; the emitted offset is always the one in force at that
 * moment, so the string round-trips through `parseInstant` unchanged.
 *
 * `minutes` outside 0–1439 rolls the date, so `1440` is midnight the
 * following day — the same convention the ICS exporter uses.
 */
declare function instantAt(view: DayColumns, col: number, minutes: number): Instant;
/**
 * `minutes` WALL-CLOCK minutes after `start`.
 *
 * This is how a commit builds an `end`: materialise the start, then step
 * forward by the duration. Stepping from *column midnight* twice instead
 * loses an hour in a spring-forward gap — 01:00 and 02:00 both normalise to
 * 02:00 on a day where 01:00 doesn't exist, and a 1h meeting dropped there
 * would store as 0h. Anchoring the second step on the FIRST one's result
 * means the gap is skipped once, not twice.
 *
 * Returns `start` unchanged if it can't be parsed.
 */
declare function instantPlus(start: Instant, minutes: number): Instant;
/** The date-only instant for visible column `col`. */
declare function dateOnlyAt(view: DayColumns, col: number): Instant;
/**
 * The date-only instant for the day AFTER visible column `col` — the
 * exclusive `end` an all-day span commits with.
 *
 * This is one of exactly two places the inclusive↔exclusive `+1` may live
 * (the other is `endDayIndex = endCol - 1` in the projection). It exists as
 * its own function rather than `dateOnlyAt(view, col + 1)` because
 * `dateOnlyAt` CLAMPS into the view: an all-day event ending on the last
 * column would clamp its exclusive end back onto its own start and render as
 * a zero-length chip. The day after the last column is outside the view by
 * construction, so it has to be computed, not looked up.
 */
declare function dateOnlyAfter(view: DayColumns, col: number): Instant;
declare const HOUR_HEIGHT = 64;
declare const SNAP_MIN = 15;
declare const SNAP_FINE_MIN = 5;
declare const MIN_EVENT_MIN = 15;
/** Default-geometry px↔time. Configured geometry lives on `KloqSettings`. */
declare const minutesToPx: (min: number) => number;
declare const pxToMinutes: (px: number) => number;
interface TimeFormatOptions {
    /** BCP 47 tag. Omit for the legacy en-US output. */
    locale?: string;
    /** Force a 12- or 24-hour clock. Omit and the locale decides. */
    hour12?: boolean;
}
/**
 * A minute-of-day as a clock label — `"9 AM"`, `"9:30 AM"`, or `"09:00"` and
 * `"13:30"` on a 24-hour clock.
 *
 * With no options this is the historical en-US 12-hour output and does no
 * `Intl` work at all. Pass `{ locale }`, `{ hour12 }` or both and it becomes
 * a real `toLocaleTimeString`: on a 12-hour clock the `:00` is dropped (a
 * calendar gutter reads "9 AM", not "9:00 AM"); on a 24-hour clock it never
 * is, because "09" alone doesn't read as a time.
 *
 * Minutes past 1440 wrap — `1440` is midnight, the convention the projection
 * and the ICS exporter already use.
 */
declare function formatMinutes(min: number, opts?: TimeFormatOptions): string;
/** `"9 AM – 10 AM"`. Same options, same defaults, as `formatMinutes`. */
declare function formatRange(startMin: number, endMin: number, opts?: TimeFormatOptions): string;

/**
 * Sample week, anchored on the Monday-start week containing *today* so the
 * demo always opens on a populated grid. Built through the same
 * `resolveView` arithmetic every other date path uses, so the seeds land on
 * real instants rather than a parallel notion of "day 0".
 *
 * Deliberately exercises every field the model supports — guests with mixed
 * RSVP, a location, a meeting link, free-not-busy, and a read-only all-day
 * span — so the panel's full surface is visible on first load rather than
 * only after you type something in.
 */
declare function buildSeedEvents(now?: Date): CalEvent[];
/** The default seeds, resolved once at module load. */
declare const SEED_EVENTS: CalEvent[];
interface PersistenceAdapter {
    /** May be async; `null` means "no stored copy" (seeds stay). */
    load(): CalEvent[] | null | Promise<CalEvent[] | null>;
    /** Called only on committed changes — never mid-drag. */
    save(events: CalEvent[]): void | Promise<void>;
    /** Optional: wipe the stored copy (reset falls back to save(seeds)). */
    clear?(): void | Promise<void>;
}
/**
 * Default key, bumped when `CalEvent` moved to real instants. The payload is
 * versioned too (`{ v: 2, events }`) so the next change doesn't need a third
 * key — this one exists because v1 shipped an unversioned bare array.
 */
declare const STORAGE_KEY = "kloq:events:v2";
/** @deprecated use {@link LEGACY_STORAGE_KEYS} */
declare const LEGACY_STORAGE_KEY: "kloq:events:v1";
/**
 * localStorage persistence with a one-way v1 → v2 migration.
 *
 * `load()` runs from `hydrate()` in a layout effect and never on the server,
 * so `new Date()` here is safe — and it is the whole input to the migration:
 * a v1 payload has no dates, only week-relative offsets, so its events land
 * on the week containing today. See `lib/migrate`.
 *
 * A migrated payload is written back as v2 immediately, so the reinterpret
 * happens once rather than sliding forward a week at a time.
 */
declare function localStorageAdapter(key?: string, legacyKeys?: readonly string[] | false): PersistenceAdapter;
type KloqChange = {
    type: "add";
    event: CalEvent;
} | {
    type: "update";
    id: string;
    patch: CalEventPatch;
    prev: CalEvent;
} | {
    type: "remove";
    event: CalEvent;
} | {
    type: "reset";
};
/**
 * Optimistic seam — commits apply instantly; if this rejects, the store
 * reverts the change and reports the affected ids so the UI can play the
 * revert animation.
 */
type OnCommit = (change: KloqChange) => void | Promise<void>;
interface KloqStore {
    subscribe(l: () => void): () => void;
    getSnapshot(): CalEvent[];
    getServerSnapshot(): CalEvent[];
    /** Swap in the persisted copy after mount (uncontrolled only; no-op otherwise). */
    hydrate(): void;
    reset(): void;
    add(event: CalEvent): void;
    update(id: string, patch: CalEventPatch): void;
    remove(id: string): void;
    get(id: string): CalEvent | undefined;
}
declare function newEventId(): string;

interface AllDayChipProps {
    event: PlacedEvent;
    /** visible column count from the view descriptor */
    dayCount: number;
    /**
     * Short day name PER VISIBLE COLUMN (`view.namesShort`). The chip's
     * accessible name is a day span, and both ends are columns — a canonical
     * Monday-first list announced the wrong days in a Sunday-start or n-day view.
     */
    dayNamesShort: string[];
    /** stacking row within the lane */
    row: number;
    rowHeight: number;
    selected: boolean;
    /**
     * Roving-tabindex value supplied by the owning lane. When omitted the chip
     * falls back to `selected ? 0 : -1`, so exactly one event stays tabbable.
     */
    tabIndex?: number;
    /**
     * Contract with the drag engine — a custom chip MUST:
     *  - spread `data-cal-event={event.id}` on its root
     *  - register its root via `registerNode(event.id, node)`
     *  - forward pointerdown via `onPointerDown(e, event)`
     *  - mark horizontal resize zones with `data-lane-edge="left" | "right"`
     *  - position itself with the same left/width calc so engine px math holds
     */
    registerNode: (id: string, node: HTMLElement | null) => void;
    onPointerDown: (e: react__default.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
}

interface DayHeaderProps {
    date: Date;
    /** visible column index */
    index: number;
    isToday: boolean;
    nameShort: string;
}

/** Event tint palette — tailwind scale colors, tuned per scheme. */
declare const EVENT_COLORS: Record<CalEvent["color"], {
    tint: string;
    bar: string;
    text: string;
    solid: string;
    ring: string;
}>;
interface EventLayout {
    /** column within an overlap cluster */
    col: number;
    cols: number;
}
interface EventBlockProps {
    event: PlacedEvent;
    /** visible column count from the view descriptor */
    dayCount: number;
    /**
     * Short day name PER VISIBLE COLUMN (`view.namesShort`) — the accessible
     * name says which day the block is on, and `dayIndex` is a column. Indexing
     * a canonical Monday-first list by a column announced the wrong day in any
     * `weekStartsOn: 0` week or n-day view.
     */
    dayNamesShort: string[];
    layout: EventLayout;
    selected: boolean;
    /**
     * Roving-tabindex value supplied by the owning grid. When omitted the block
     * falls back to `selected ? 0 : -1`, which keeps exactly one event in the
     * tab order without the parent having to coordinate anything.
     */
    tabIndex?: number;
    registerNode: (id: string, node: HTMLElement | null) => void;
    onPointerDown: (e: react__default.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
}

interface EventPanelProps {
    event: PlacedEvent;
    /** per-column labels from the view descriptor (event indices are columns) */
    dayNamesLong: string[];
    dayNamesShort: string[];
    /** true right after drag-create — focus + select the title */
    isNew: boolean;
    getAnchor: (id: string) => HTMLElement | null;
    onClose: () => void;
    /**
     * Escape — abandon rather than confirm. For a just-created event
     * (`isNew`) the host discards it entirely; for an existing one this is
     * the same as `onClose`. Falls back to `onClose` when not supplied.
     */
    onCancel?: () => void;
}

/** Current-time line across today's column. Tracks real time, 30s cadence. */
interface NowIndicatorProps {
    /** column showing today, or -1 */
    todayIndex: number;
    /** visible column count from the view descriptor */
    dayCount: number;
}

interface TimeGutterProps {
    /**
     * Contract with the engine's grid math — the scale is handed in so a
     * custom gutter cannot drift from it. `minutesToPx` is THE px↔time
     * mapping; labels must be positioned with it, not re-derived.
     */
    minutesToPx: (min: number) => number;
    /** first labeled hour (inclusive) */
    startHour: number;
    /** end of the axis (exclusive for labels) */
    endHour: number;
    /** total axis height in px, = minutesToPx(endHour * 60) */
    height: number;
}

interface KloqComponents {
    EventBlock: ComponentType<EventBlockProps>;
    AllDayChip: ComponentType<AllDayChipProps>;
    EventPanel: ComponentType<EventPanelProps>;
    TimeGutter: ComponentType<TimeGutterProps>;
    DayHeader: ComponentType<DayHeaderProps>;
    NowIndicator: ComponentType<NowIndicatorProps>;
}
declare const DEFAULT_COMPONENTS: KloqComponents;

interface WorkingHours {
    /** first working hour, inclusive (e.g. 9) */
    start: number;
    /** end of the working day, exclusive (e.g. 17) */
    end: number;
}

interface KloqProps {
    /**
     * The current view — `"day"`, `"week"`, `"month"`, `"agenda"`, or an n-day
     * span (2–14).
     *
     * CONTROLLED when provided: the prop is authoritative, the in-app switcher
     * and ⌘K only *request* a change through `onViewChange`, and nothing moves
     * until you pass a new value. Omit it and the component owns the view,
     * starting from `defaultView` — `onViewChange` still fires either way.
     */
    view?: KloqView;
    /** Uncontrolled starting view; default `"week"`. Ignored when `view` is set. */
    defaultView?: KloqView;
    /** Fired whenever something asks to change the view, controlled or not. */
    onViewChange?: (view: KloqView) => void;
    /**
     * Slot overrides — swap any visual piece while the engine keeps the
     * physics. See slots.ts for each contract.
     */
    components?: Partial<KloqComponents>;
    /** 0 = Sunday … 6 = Saturday; default Monday */
    weekStartsOn?: number;
    /**
     * Anchor date for the view. CONTROLLED when provided, exactly like `view`:
     * prev/next, Today, ⌘K jump-to-day and the arrow keys all report through
     * `onDateChange` and change nothing on their own.
     */
    date?: Date;
    /** Uncontrolled starting anchor; defaults to today. Ignored when `date` is set. */
    defaultDate?: Date;
    /** Fired whenever something asks to move the anchor date. */
    onDateChange?: (date: Date) => void;
    /**
     * The visible range changed — `[start, end)`, `end` being midnight after
     * the last visible day. Fires once on mount and then on every view or date
     * change, so a host with a real backend knows exactly what to fetch.
     */
    onRangeChange?: (start: Date, end: Date) => void;
    /**
     * Controlled events, carrying real instants. Providing this switches the
     * internal store off entirely — pair with `onEventsChange`.
     */
    events?: CalEvent[];
    onEventsChange?: (events: CalEvent[]) => void;
    /** Uncontrolled starting events; default: the sample seeds. */
    defaultEvents?: CalEvent[];
    /**
     * Uncontrolled persistence: `false` = ephemeral, omit = localStorage,
     * or bring your own adapter. `save` fires only on committed changes.
     */
    persistence?: false | PersistenceAdapter;
    /**
     * Optimistic seam — called on every committed change. Reject the
     * returned promise and the change reverts with the cancel spring + a
     * shake on the affected blocks.
     */
    onCommit?: OnCommit;
    /** Figma-style design mode (⌥D). Default on; `{ hint: false }` hides the pill. */
    designMode?: boolean | {
        hint?: boolean;
    };
    /**
     * Working-hours tint boundaries (default 9–17); `false` disables the
     * tint. The past-dim wash is always on and tracks the now-line.
     */
    workingHours?: WorkingHours | false;
    /**
     * Controlled-mode undo/redo — ⌘Z/⇧⌘Z call these when provided. In
     * uncontrolled mode history is built in and these are ignored.
     */
    onUndo?: () => void;
    onRedo?: () => void;
    /**
     * Let ⌘K / ⌘Z / ⌥D fire even when focus is outside the calendar. Off by
     * default: an embedded component has no business claiming page-wide keys.
     * Everything else (arrows, `c`, `?`, 1–5) is always scoped to the calendar
     * regardless of this flag.
     */
    globalShortcuts?: boolean;
}
declare function CalendarApp({ weekStartsOn, components, designMode, workingHours, globalShortcuts, ...storeProps }?: KloqProps): react.JSX.Element;

/** Damped-spring sampled into a CSS linear() easing so WAAPI can play it. */
declare function springLinear(stiffness?: number, damping?: number, samples?: number): string;

/** The active event store — slot components mutate through this. */
declare function useChronoStore(): KloqStore;

/**
 * Attendee helpers — pure, no React, no DOM.
 *
 * The panel's attendee row is a chip list, so everything it needs to render a
 * person (initials, a stable colour, a short label) and everything it needs to
 * mutate the list (parse, dedupe, remove, cycle RSVP) lives here where it can
 * be unit-tested without mounting anything.
 */

declare function isValidEmail(value: string): boolean;
/**
 * Append one entry, deduped by lowercased email. Returns `null` when the entry
 * is unparseable or already present — nothing changed, so nothing to commit.
 */
declare function addAttendee(list: readonly Attendee[] | undefined, raw: string): Attendee[] | null;
/** Append every parseable, non-duplicate entry in a pasted blob. */
declare function addAttendees(list: readonly Attendee[] | undefined, raw: string): Attendee[] | null;
declare function removeAttendee(list: readonly Attendee[] | undefined, email: string): Attendee[];
/** What to show as the person's name — display name, else the address. */
declare function attendeeLabel(a: Attendee): string;
/**
 * Two-letter initials.
 * - name: first letters of the first two words ("Sam Rivera" → "SR")
 * - single word / email local part: split on `. _ - +` first, else first two
 *   characters ("sam.rivera@x" → "SR", "sam@x" → "SA")
 */
declare function initialsFor(a: Pick<Attendee, "email" | "name">): string;
declare const attendeeStatus: (a: Attendee) => AttendeeStatus;
interface AttendeeSummary {
    total: number;
    accepted: number;
    declined: number;
    tentative: number;
    pending: number;
}
declare function summarize(list: readonly Attendee[] | undefined): AttendeeSummary;
/** "3 guests · 2 yes" — the one-line header above the chip list. */
declare function summaryLabel(list: readonly Attendee[] | undefined): string;

/**
 * Persisted-payload versioning.
 *
 * v1 stored a bare `CalEvent[]` where an event was `{ dayIndex, startMin,
 * endMin }` — week-relative. There is no date in that payload, so it cannot
 * be read literally; the only honest reading is "these positions describe
 * *a* week", and the only useful week to hand them to is the one the reader
 * is looking at now. So a v1 payload maps onto the Monday-start week
 * containing the migration date, using the same `resolveView` arithmetic
 * every other date path uses.
 *
 * That is a lossy but deliberate choice: the alternative is discarding a
 * user's events on upgrade, which is worse. It happens exactly once — the
 * result is written back as v2 immediately.
 *
 * v2 wraps the array: `{ v: 2, events }`. Everything here is defensive, on
 * purpose — this is the one code path whose input is a string a user could
 * have edited by hand, and a half-parsed event painting onto the grid is a
 * much worse failure than falling back to the seeds.
 */

/** The current persisted payload version. */
declare const PAYLOAD_VERSION = 2;
interface PayloadV2 {
    v: 2;
    events: CalEvent[];
}
/**
 * Is this a usable v2 event? Identity and the two instants have to be there
 * and parseable; everything else has a sane default.
 */
declare function isV2Event(x: unknown): x is CalEvent;
/**
 * Migrate a v1 payload onto the Monday-start week containing `now`.
 *
 * - a timed event becomes `instantAt(week, dayIndex, startMin/endMin)`
 * - an all-day event becomes a date-only start plus the EXCLUSIVE end
 *   `dateOnlyAfter(week, endDayIndex ?? dayIndex)` — v1's `endDayIndex` was
 *   inclusive, so this is the one place the `+1` enters a migrated payload
 * - anything that isn't recognisably a v1 event is dropped, not guessed at
 *
 * `dayIndex` is clamped into the week by `instantAt`/`dateOnlyAt`, so an
 * out-of-range index lands on the nearest real day rather than `undefined`.
 */
declare function migrateV1(raw: unknown, now?: Date): CalEvent[];
interface ReadResult {
    events: CalEvent[];
    /** true when the payload was v1 and the caller should write v2 back */
    migrated: boolean;
}
/**
 * Read a persisted payload of any known version.
 *
 * Accepts `{ v: 2, events }` and a bare array (v1). Returns `null` for
 * anything else — corrupt JSON, a future version, an object of the wrong
 * shape — so the caller keeps its seeds rather than rendering nonsense.
 */
declare function readPayload(raw: unknown, now?: Date): ReadResult | null;

/**
 * Minimal, correct iCalendar export for a single event.
 *
 * Takes a `PlacedEvent` because that is what every caller (panel, context
 * menu) is holding — but it reads the DATES off `event.source`, the store
 * event, which carries real instants. A placement is clamped to the visible
 * view; the export must not be. So an event that runs past midnight exports
 * its true end even though the grid drew it stopping at 24:00, and no caller
 * has to map a day index to a date any more.
 *
 * Times are emitted as FLOATING local time — the exporting machine's wall
 * clock, which is the clock the grid is drawn in. (`CalEvent.timeZone` is
 * reserved and not yet honoured; when it is, this is where `TZID` lands.)
 *
 * All-day events use date-only values with the exclusive DTEND the spec
 * requires — which is exactly how `CalEvent` already stores them, so the
 * value passes straight through. Output is CRLF-joined, text-escaped, and
 * folded per RFC 5545.
 */

interface ToICSOptions {
    /** PRODID owner; cosmetic */
    prodId?: string;
}
declare function toICS(event: PlacedEvent, { prodId }?: ToICSOptions): string;
/** Browser download helper for a single event. */
declare function downloadICS(event: PlacedEvent, opts?: ToICSOptions): void;

/**
 * craft-bus — the live wire between the drag engine and everything that
 * watches it (shader layer, design-mode inspector).
 *
 * The drag engine publishes at rAF cadence with zero React involvement;
 * subscribers read imperatively. React components that need these values
 * subscribe in an effect and write to refs / DOM directly — never setState
 * per frame.
 */
type DragKind = "create" | "move" | "resize-start" | "resize-end";
interface DragFrame {
    kind: DragKind;
    /** event id being manipulated ("draft" while creating) */
    id: string;
    /** pointer velocity in px/s, smoothed (EMA) */
    velocity: number;
    /** current block rect in calendar-content coordinates (px) */
    rect: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    /** snapped start/end minutes from midnight */
    startMin: number;
    endMin: number;
    /** day index within the visible range (0 = first column) */
    dayIndex: number;
    /** inclusive last day — present on all-day lane drags (rect is in lane coords) */
    endDayIndex?: number;
    /** raw pointer position in viewport coords */
    pointer: {
        x: number;
        y: number;
    };
}
type CraftEvent = {
    type: "drag:start";
    frame: DragFrame;
} | {
    type: "drag:frame";
    frame: DragFrame;
} | {
    type: "drag:end";
    frame: DragFrame;
    cancelled: boolean;
} | {
    type: "design-mode";
    enabled: boolean;
};
type Listener = (e: CraftEvent) => void;
declare const craftBus: {
    emit(e: CraftEvent): void;
    subscribe(l: Listener): () => void;
    /** last published drag frame, or null when idle */
    readonly frame: DragFrame | null;
    readonly designMode: boolean;
};

/**
 * Command registration — the ⌘K menu stays generic; anything outside the
 * calendar (a demo shell, a host app, a future settings surface) can push its
 * own actions in and they appear grouped alongside the built-ins.
 *
 * This exists because of a rule the roadmap borrows from Notion Calendar: *if
 * it's an action, it's in ⌘K*. Demo toggles living in a floating pill that ⌘K
 * knows nothing about is exactly the split that rule forbids.
 *
 * Mirrors `design-mode/network-sim.ts`: a module-level registry plus a
 * subscribe hook, so registering is a plain function call from an effect and
 * needs no context provider or prop threading.
 */
interface KloqCommand {
    /** stable identity — re-registering the same id replaces it in place */
    id: string;
    /** what the row says */
    label: string;
    /**
     * Extra words to match on that aren't in the label — synonyms, the
     * upstream name of a thing, whatever the user might actually type.
     */
    keywords?: string;
    /** shortcut hint rendered on the right, e.g. "⌘K". Purely cosmetic. */
    hint?: string;
    /**
     * Group heading. Unknown groups render after the built-in ones in
     * registration order.
     */
    group?: string;
    /** Sort key within a group; lower first. Defaults to 0. */
    order?: number;
    /**
     * Live state for toggle-ish commands. When present the row renders a
     * check, and the label should still describe the *action* ("Hide
     * weekends"), not the state.
     */
    checked?: boolean;
    /** Rendered dimmed and non-selectable. */
    disabled?: boolean;
    run: () => void;
}
/**
 * Register one or more commands. Returns an unregister function covering
 * exactly what this call added, which makes it a one-liner from an effect:
 *
 * ```ts
 * useEffect(() => registerCommands(
 *   { id: "demo:async", label: "Toggle async server", group: "Demo", run: toggle },
 * ), [toggle]);
 * ```
 */
declare function registerCommands(...commands: KloqCommand[]): () => void;
/** Current commands, in registration order. */
declare function getCommands(): KloqCommand[];
/** Fires whenever the set of registered commands changes. */
declare function subscribeCommands(listener: () => void): () => void;
/** Test/teardown helper — drops every registration. */
declare function clearCommands(): void;

/**
 * command-model — the pure half of the ⌘K menu.
 *
 * Grouping, ordering and query matching live here rather than in the React
 * component so the rules that decide *what the menu looks like* are unit
 * testable without rendering anything. The component's only job is to turn
 * these groups into rows.
 *
 * Two rules the menu is built on, stated once:
 *
 * - **Built-in groups have a fixed order; everything else follows.** A host
 *   app registering a "Demo" group can't reshuffle Calendar/Navigation/View
 *   above itself, and two host groups keep the order they were registered in.
 * - **Registration order is preserved inside a group.** The sort by `order`
 *   is stable, so commands that don't set one stay exactly where they were
 *   pushed — which is what makes a toggling command hold its slot.
 */
/**
 * Built-in group order. Anything not in this list renders after it, in the
 * order the groups were first seen (i.e. registration order).
 */
declare const COMMAND_GROUPS: readonly ["Quick add", "Events", "Calendar", "Navigation", "View", "Appearance", "App"];
type BuiltInCommandGroup = (typeof COMMAND_GROUPS)[number];
/** Group a registered command lands in when it doesn't name one. */
declare const DEFAULT_COMMAND_GROUP = "Commands";
/** The shape base-ui's grouped `items` prop wants. */
interface CommandGroupModel<T> {
    value: string;
    items: T[];
}
interface Groupable {
    group?: string;
    order?: number;
}
/**
 * Fold to a comparable form: lowercase, diacritics stripped, whitespace
 * collapsed. "Rosé" has to be findable by typing "rose".
 */
declare function normalizeQuery(input: string): string;
/**
 * Every whitespace-separated token of `query` must appear somewhere in
 * `haystack`. AND across tokens, substring within one — so "th week" finds
 * "Theme: …" but "week theme" finds it too, and order never matters.
 *
 * An empty query matches everything, which is what makes the unfiltered menu
 * the same code path as the filtered one.
 */
declare function matchesQuery(haystack: string, query: string): boolean;
/**
 * Bucket commands into ordered groups.
 *
 * Group order: `groupOrder` first, in that order, then unknown groups in the
 * order they first appear. Within a group: a **stable** sort on `order`
 * (default 0), so equal keys keep their input order.
 *
 * Empty groups are never emitted, so the caller can build every possible
 * group unconditionally and let the data decide what renders.
 */
declare function groupCommands<T extends Groupable>(commands: readonly T[], groupOrder?: readonly string[], fallbackGroup?: string): CommandGroupModel<T>[];

/**
 * Natural-language quick add — pure, no React, no DOM, no imports.
 *
 * `parseQuickAdd("lunch with sam@acme.com tomorrow 1pm for 90 minutes")` turns
 * one line of typing into a draft event plus the metadata a live preview needs:
 * the leftover title, the resolved start/end, and — the part that makes it feel
 * magic rather than guessy — the exact source offsets of every phrase we
 * consumed, so the input can underline what it understood as you type.
 *
 * Design rules, all deliberate:
 *
 * - **`now` is a parameter.** Nothing here calls `new Date()`. Every relative
 *   phrase ("tomorrow", "next friday", "at 3") resolves against the caller's
 *   clock, which makes the whole thing deterministic and testable.
 * - **Local time, always.** Dates are built with `new Date(y, m, d, h, min)` and
 *   day arithmetic goes through the constructor's overflow (`d + 7`), never
 *   `+ 86400000`. That is what keeps it correct across DST and identical in
 *   every timezone.
 * - **One left-to-right claim table.** Passes run in a fixed priority order and
 *   each one may only claim source ranges no earlier pass took. That is how
 *   `at 3pm` beats the location rule, and how an email that happens to contain
 *   `3pm` never gets read as a time.
 */
type QuickAddTokenKind = "date" | "time" | "duration" | "location" | "attendee";
interface QuickAddToken {
    /** Exact source text claimed, including connectors like `at` / `on` / `with`. */
    text: string;
    /** Inclusive start offset into the original input. */
    start: number;
    /** Exclusive end offset into the original input. */
    end: number;
    kind: QuickAddTokenKind;
}
interface QuickAddOptions {
    /**
     * How to read an all-numeric date like `12/08` when both halves could be a
     * month. Defaults to `"month-first"` (en-US). If either half is > 12 the
     * unambiguous reading wins regardless of this setting.
     */
    dateOrder?: "month-first" | "day-first";
    /** Fallback length for a start with no end. Defaults to 30, matching quick-create. */
    defaultDurationMin?: number;
}
interface QuickAddResult {
    /** The input with every consumed phrase stripped and the seams tidied. */
    title: string;
    /** `null` only for blank input — otherwise there is always a usable draft. */
    start: Date | null;
    end: Date | null;
    allDay: boolean;
    /** Length in minutes; `null` for all-day. */
    durationMin: number | null;
    /** Bare emails found anywhere in the input, deduped case-insensitively. */
    attendees: string[];
    location: string | null;
    /**
     * `"none"` — nothing at all was recognised; the UI should treat the whole
     * string as a title. `"full"` — we know *when*: a day and a time, or a day
     * and an explicit all-day. `"partial"` — something landed, but not both.
     */
    confidence: "none" | "partial" | "full";
    /** Every claimed span, sorted by source offset. */
    tokens: QuickAddToken[];
}
declare function parseQuickAdd(input: string, now: Date, opts?: QuickAddOptions): QuickAddResult;

/**
 * quick-add-view — the pure shape of what the quick-add field draws.
 *
 * Two things the input needs and neither React nor the parser should own:
 *
 * 1. **The highlight walk.** `parseQuickAdd` guarantees its tokens are
 *    sorted, disjoint and in bounds, with `input.slice(t.start, t.end) ===
 *    t.text`. That turns "underline what we understood" into a single
 *    left-to-right interleave with no searching, no regex, and no chance of
 *    highlighting the wrong "at" — which is exactly why the parser reports
 *    offsets instead of just values.
 * 2. **The preview line.** One string for the resolved when, plus the title
 *    and the extras we picked up, so the component renders and never derives.
 */

/** A run of the input: understood (`kind` set) or plain title text. */
interface QuickAddSegment {
    text: string;
    kind: QuickAddTokenKind | null;
}
/**
 * Interleave the input with its tokens.
 *
 * Concatenating every segment's text always reproduces the input exactly —
 * the property the caret alignment of the highlight overlay depends on, and
 * the one the tests pin.
 *
 * `confidence === "none"` is the caller's cue to skip this entirely and treat
 * the string as a title; passing no tokens here does the same thing.
 */
declare function highlightSegments(input: string, tokens: readonly QuickAddToken[]): QuickAddSegment[];
/** What the preview line under the field says. */
interface QuickAddPreview {
    /** The title as it will be saved; never blank. */
    title: string;
    /** Resolved date/time/duration, or `null` when there is nothing to show. */
    when: string | null;
    /** Everything else we understood — location, attendees. */
    chips: string[];
    /** Straight through from the parse, so the UI can tone itself down. */
    confidence: QuickAddResult["confidence"];
}
/** Title used when the input is all metadata and no name. */
declare const UNTITLED = "New event";
declare function quickAddPreview(result: QuickAddResult, now: Date): QuickAddPreview;

/** Default length of an event created from ⌘K, matching quick-create. */
declare const DEFAULT_QUICK_ADD_MIN = 30;

/**
 * event-search — find an event anywhere in the store, not just on screen.
 *
 * This only became possible when `CalEvent` started carrying real instants:
 * a week-relative event had nothing to navigate *to*. So the search is
 * deliberately unbounded by the visible range — that is the entire point —
 * and the ranking leans on the one thing a calendar always has, which is a
 * date: among equally good text matches, the one nearest *now* wins.
 *
 * Pure: no React, no DOM, `now` is a parameter.
 */

interface EventSearchResult {
    event: CalEvent;
    /** Higher is better. Only meaningful relative to other results. */
    score: number;
    /** Epoch ms of the event's start — the tie-breaker, exposed for callers. */
    start: number;
}
interface EventSearchOptions {
    /** Clock for the recency tie-break. Defaults to `new Date()`. */
    now?: Date;
    /** Max results. Defaults to 8 — a ⌘K group, not a results page. */
    limit?: number;
}
/**
 * Rank events against a query.
 *
 * Every token must land somewhere on the event (AND), and the event's score
 * is the sum of each token's best field. Ties break on distance from `now`,
 * then on the earlier start, then on id — so the order is total and stable
 * across renders, which matters when the list is a keyboard target.
 */
declare function searchEvents(events: readonly CalEvent[], query: string, opts?: EventSearchOptions): EventSearchResult[];
/** `90` → `"1h 30m"`. Whole hours drop the minutes; under an hour is bare. */
declare function formatDurationShort(minutes: number): string;
/**
 * "Fri, 8 Aug" — the year is only shown when it isn't the one we're standing
 * in, which is the difference between a date that reads as information and
 * one that reads as noise.
 */
declare function formatDayLabel(date: Date, now: Date): string;
/**
 * The one-line "when" string: `"Fri, 8 Aug · 1:00 PM – 2:00 PM · 1h"` for a
 * timed event, `"Fri, 8 Aug · All day"` for a one-day banner, and a day span
 * for a multi-day one.
 *
 * `end` is INCLUSIVE-as-displayed for all-day input here — callers holding a
 * store event pass `allDayDisplayEnd()` to convert the exclusive stored end
 * once, at the boundary, rather than sprinkling ±1 day through the UI.
 */
declare function formatWhen(start: Date, end: Date, allDay: boolean, now: Date): string;
/**
 * The last day an all-day event visually covers. The store keeps an
 * EXCLUSIVE end (RFC 5545); every label wants the inclusive one.
 */
declare function allDayDisplayEnd(startMs: number, endMs: number): Date;
/** `formatWhen` for a store event, handling the exclusive all-day end. */
declare function formatEventWhen(event: CalEvent, now: Date): string;

/**
 * RFC 5545 `RRULE` parsing, serialisation, and human-readable description.
 *
 * Pure strings and plain data — no React, no DOM, no other package imports.
 * The recurrence builder UI (PLAN.md Tier 3 item 11a) is a thin shell over
 * this file: presets come from {@link presetsFor}, the live summary from
 * {@link describeRRule}, and the "we can't edit this one" read-only chip from
 * {@link isExpressible}.
 *
 * Three deliberate rules of the house:
 *
 * 1. **Nothing throws on input.** {@link parseRRule} returns `null` for
 *    anything it cannot make sense of. The one exception is
 *    {@link serializeRRule}, which throws on `COUNT` + `UNTIL` together —
 *    that's a caller bug, not user input, and RFC 5545 §3.3.10 forbids it.
 * 2. **Nothing we didn't understand is silently dropped.** Unrecognised
 *    properties survive on {@link RRuleParts.extra} and are re-emitted by
 *    {@link serializeRRule}; `isExpressible` reports `false` so the UI shows
 *    the rule read-only instead of rewriting it.
 * 3. **No timezone conversion, anywhere.** `UNTIL` is kept as the literal
 *    calendar fields the rule spelled out (plus a flag for the `Z` suffix),
 *    so parse → serialise is byte-stable and descriptions read the same in
 *    every timezone. Use {@link untilToDate} / {@link untilFromDate} at the
 *    edges, which use floating local-time semantics like `ics.ts` does.
 */
/**
 * Supported frequencies.
 *
 * RFC 5545 also defines `SECONDLY`, `MINUTELY`, and `HOURLY`. A day-grid
 * calendar has no way to render or describe those, so they are rejected by
 * {@link parseRRule} rather than parsed into something we'd mis-summarise.
 */
type RRuleFreq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
/** RFC 5545 two-letter weekday codes, Sunday-first to match `Date#getDay`. */
type RRuleWeekday = "SU" | "MO" | "TU" | "WE" | "TH" | "FR" | "SA";
/**
 * One `BYDAY` entry.
 *
 * `ordinal` is the `2` in `2MO` ("the second Monday") or the `-1` in `-1FR`
 * ("the last Friday"). Absent means the plain weekday form.
 */
interface RRuleByDay {
    weekday: RRuleWeekday;
    ordinal?: number;
}
/**
 * `UNTIL`, kept as literal calendar fields rather than a `Date`.
 *
 * A `Date` would force a timezone decision at parse time and make
 * `20261212T000000Z` round-trip differently either side of the date line.
 * `utc` records whether the source carried the `Z` suffix so serialisation
 * reproduces the exact form it was given.
 */
interface RRuleUntil {
    /** Four-digit year. */
    year: number;
    /** 1–12, *not* zero-based — this mirrors the wire format, not `Date`. */
    month: number;
    /** 1–31, validated against the real length of the month. */
    day: number;
    /** Present iff the source used the date-*time* form. */
    time?: {
        hour: number;
        minute: number;
        second: number;
    };
    /** Present iff the date-time form carried the `Z` (UTC) suffix. */
    utc?: boolean;
}
/** A property we parsed structurally but do not model. Preserved verbatim. */
interface RRuleExtra {
    name: string;
    value: string;
}
/** Structured form of an `RRULE`. Every field beyond `freq` is optional. */
interface RRuleParts {
    freq: RRuleFreq;
    /** Omitted when 1 (the RFC default). Always a positive integer. */
    interval?: number;
    byDay?: RRuleByDay[];
    /** 1–31, or -1…-31 counting back from the end of the month. */
    byMonthDay?: number[];
    /** 1–12. */
    byMonth?: number[];
    /** Non-zero, -366…366. */
    bySetPos?: number[];
    /** Mutually exclusive with {@link until}. */
    count?: number;
    /** Mutually exclusive with {@link count}. */
    until?: RRuleUntil;
    /** Week start. Omitted when `MO` (the RFC default). */
    wkst?: RRuleWeekday;
    /**
     * Properties outside the modelled set (`BYHOUR`, `BYWEEKNO`, `RSCALE`, …).
     * Round-tripped untouched; their presence makes {@link isExpressible} false.
     */
    extra?: RRuleExtra[];
}
/** Index-aligned with `Date#getDay()`: `WEEKDAY_CODES[0] === "SU"`. */
declare const WEEKDAY_CODES: readonly RRuleWeekday[];
/** `Date#getDay()` → RFC code. */
declare const weekdayCodeOf: (date: Date) => RRuleWeekday;
/**
 * Parses an `RRULE` into {@link RRuleParts}, or `null` if it is unusable.
 *
 * Tolerant of a leading `RRULE:` (or `RRULE;…:`-free variants), of lowercase,
 * of surrounding whitespace, and of a trailing `;`. Strict about everything
 * that would change the meaning of the rule: a missing or unsupported `FREQ`,
 * an out-of-range `BYMONTH`, a `BYDAY` token like `XX`, a duplicated property,
 * or `COUNT` and `UNTIL` in the same rule all yield `null`.
 *
 * Unrecognised-but-well-formed properties are kept on `extra` rather than
 * dropped, so a rule we cannot edit still survives a round-trip intact.
 */
declare const parseRRule: (rule: string) => RRuleParts | null;
interface SerializeOptions {
    /** Emit the `RRULE:` content-line prefix. Off by default. */
    prefix?: boolean;
}
/**
 * Serialises {@link RRuleParts} into an `RRULE` value.
 *
 * Property order is fixed (`FREQ`, `INTERVAL`, `WKST`, `BYMONTH`,
 * `BYMONTHDAY`, `BYDAY`, `BYSETPOS`, `COUNT`/`UNTIL`, then preserved extras)
 * so two equivalent rules serialise identically and diffs stay readable.
 * Defaults are omitted: `INTERVAL=1` and `WKST=MO` never appear.
 *
 * @throws {RangeError} if `count` and `until` are both set — RFC 5545 §3.3.10
 * allows at most one, and silently picking a winner would lose a user's
 * intent. The builder's "Ends" control is a radio group for this reason; use
 * {@link withEnd} to move between the two.
 */
declare const serializeRRule: (parts: RRuleParts, opts?: SerializeOptions) => string;
/** The two mutually exclusive ways a series can end. */
type RRuleEnd = {
    type: "never";
} | {
    type: "count";
    count: number;
} | {
    type: "until";
    until: RRuleUntil;
};
/**
 * Returns a copy of `parts` with exactly one end condition set.
 *
 * The builder's Never / On date / After N radio group should route through
 * this — it is the only way to be sure the losing branch is cleared.
 */
declare const withEnd: (parts: RRuleParts, end: RRuleEnd) => RRuleParts;
/** Reads the end condition off a rule. */
declare const endOf: (parts: RRuleParts) => RRuleEnd;
/**
 * {@link RRuleUntil} → a local `Date`, floating-time semantics.
 *
 * The fields are read as wall-clock values in the ambient zone — the same
 * convention `ics.ts` uses for `DTSTART`. A `Z`-suffixed `UNTIL` is *not*
 * shifted: doing so would move the calendar day the user picked, which is the
 * one thing the "until 12 Dec 2026" summary must never do.
 */
declare const untilToDate: (until: RRuleUntil) => Date;
interface UntilFromDateOptions {
    /** Emit the date-time form (`…THHMMSS`). Default: date-only. */
    withTime?: boolean;
    /** Append the `Z` suffix when emitting a time. Default: true. */
    utc?: boolean;
}
/** A local `Date` → {@link RRuleUntil}, reading wall-clock fields. */
declare const untilFromDate: (date: Date, opts?: UntilFromDateOptions) => RRuleUntil;
/**
 * Locale-ish inputs for {@link describeRRule}.
 *
 * Every name the summary can emit is injectable. Nothing in this file calls
 * `toLocaleDateString` — PLAN.md Tier 1 item 3 is about removing those, and
 * a hardcoded `"en-US"` deep inside a pure library is exactly the shape of
 * bug that item describes.
 */
interface DescribeOptions {
    /** Long weekday names, Sunday-first. */
    weekdays?: readonly string[];
    /** Short weekday names, Sunday-first. Used by the weekly summary. */
    weekdaysShort?: readonly string[];
    /** Long month names, January-first. */
    months?: readonly string[];
    /** Short month names, January-first. Used by the default `UNTIL` format. */
    monthsShort?: readonly string[];
    /** Positional words for `1MO`…`5MO`, first entry = "first". */
    ordinals?: readonly string[];
    /** Word for the `-1` ordinal. */
    lastOrdinal?: string;
    /** `UNTIL` → display string. Default: `12 Dec 2026`. */
    formatUntil?: (until: RRuleUntil) => string;
    /** Returned for rules that do not parse. Default: `"Custom rule"`. */
    fallback?: string;
}
/** en-US defaults. Exported so a host can spread-and-override one field. */
declare const DEFAULT_DESCRIBE_OPTIONS: {
    readonly weekdays: readonly ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    readonly weekdaysShort: readonly ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    readonly months: readonly ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    readonly monthsShort: readonly ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    readonly ordinals: readonly ["first", "second", "third", "fourth", "fifth"];
    readonly lastOrdinal: "last";
    readonly fallback: "Custom rule";
};
/**
 * A human-readable summary of a rule — "Every 2 weeks on Mon and Wed, until
 * 12 Dec 2026".
 *
 * Accepts either an `RRULE` string or already-parsed {@link RRuleParts}. An
 * unparseable string returns `opts.fallback` (`"Custom rule"`), which is
 * precisely what the read-only chip should show.
 *
 * The summary never converts timezones: `UNTIL` is rendered from the literal
 * calendar fields in the rule.
 */
declare const describeRRule: (rule: string | RRuleParts, opts?: DescribeOptions) => string;
/**
 * Can the builder UI round-trip this rule without losing anything?
 *
 * PLAN.md requires that a rule we cannot represent degrades to a read-only
 * "Custom rule" chip rather than being silently rewritten, and this is the
 * predicate that gate hangs off. It is deliberately conservative: `true` is a
 * promise that opening the builder and pressing Save reproduces the same
 * rule, so anything the controls cannot show is `false`.
 *
 * Not expressible, by design:
 * - any property outside the modelled set (`BYHOUR`, `BYWEEKNO`, `BYYEARDAY`,
 *   `RSCALE`, …) — kept on `extra`, never editable
 * - multi-valued `BYMONTH` / `BYMONTHDAY` / `BYSETPOS` (the controls are
 *   single-select)
 * - ordinals beyond ±5 (`BYDAY=20MO`) — the "nth" picker stops at fifth/last
 * - `BYDAY` combined with `BYMONTHDAY`, or `BYSETPOS` without `BYDAY`
 * - `BYMONTH` outside `FREQ=YEARLY`, `BYMONTHDAY` under DAILY/WEEKLY,
 *   `BYDAY` under DAILY — no control exists for those combinations
 * - both an ordinal `BYDAY` *and* a `BYSETPOS` (two ways of saying the same
 *   thing, and we would have to pick one on save)
 */
declare const isExpressible: (rule: string | RRuleParts | null | undefined) => boolean;
type PresetId = "none" | "daily" | "weekly" | "weekdays" | "monthly-day" | "monthly-nth" | "yearly" | "custom";
/** Menu order, top to bottom. */
declare const PRESET_IDS: readonly PresetId[];
interface RRulePreset {
    id: PresetId;
    /** Menu label, already interpolated with the anchor date. */
    label: string;
    /**
     * The rule this preset applies. `null` for `none` ("Does not repeat") and
     * for `custom`, which opens the builder instead of committing a rule.
     */
    rule: string | null;
}
interface PresetOptions extends DescribeOptions {
    /** Label for the "no recurrence" entry. */
    noneLabel?: string;
    /** Label for the entry that opens the custom builder. */
    customLabel?: string;
}
/**
 * Which occurrence of its weekday a date is, within its month.
 *
 * Returns `-1` when it is the *last* one — the 29th of a 31-day month is
 * both "the fifth Tuesday" and "the last Tuesday", and every calendar app
 * offers the second reading because it is the one that survives short months.
 */
declare const nthWeekdayOfMonth: (date: Date) => number;
/**
 * The preset menu for an event starting on `date`.
 *
 * Labels follow the spec's menu (Does not repeat · Daily · Weekly on
 * &lt;day&gt; · Every weekday · Monthly on day N · Monthly on the &lt;nth&gt;
 * &lt;weekday&gt; · Annually on &lt;date&gt; · Custom…), so they are *not*
 * the {@link describeRRule} summaries — a menu wants "Daily", the summary
 * under it wants "Every day".
 */
declare const presetsFor: (date: Date, opts?: PresetOptions) => RRulePreset[];
/**
 * Which preset (if any) a rule corresponds to, for highlighting the menu.
 *
 * Compares normalised serialisations against {@link presetsFor}, so
 * `rrule:freq=weekly;byday=mo` matches the Monday preset. Returns `"none"`
 * for an absent rule and `"custom"` for anything that is a real rule but not
 * one of the presets — including rules the builder cannot express, which is
 * the state that renders the read-only chip.
 */
declare const presetIdFor: (rule: string | RRuleParts | null | undefined, date: Date) => PresetId;

/**
 * navigation — stepping the visible range, and naming it.
 *
 * All pure, all local-time, and all deliberately outside the component: the
 * anchor date is a value, so `‹`, `›`, `Today`, `←`/`→`, `PageUp`/`PageDown`
 * and a controlled `onDateChange` consumer are all the same one function.
 *
 * Two rules the rest of the calendar depends on:
 *
 *  - **A step moves by the view's own unit.** Day → a day, n-day → n days,
 *    week → a week, month → a *calendar* month, agenda → an agenda page.
 *    Adding 30 days to a month view would drift off the 1st within a year.
 *  - **A month anchor is normalised to the 1st.** `resolveView` only reads
 *    the anchor's month, so keeping the day-of-month around is dead state
 *    that makes Jan 31 → Feb 31 → Mar 3 style bugs possible. Stepping from
 *    the 1st can't overflow.
 */

/** Direction of travel. `-1` is back, `1` is forward — no zero step. */
type StepDirection = -1 | 1;
/**
 * The anchor date one step of `view` away from `date`.
 *
 * Returns a fresh local-midnight `Date`; never mutates the input. For a month
 * view the result is always the 1st (see the header note).
 */
declare function stepAnchor(view: KloqView, date: Date, dir: StepDirection, n?: number): Date;
/**
 * The anchor a view should sit on to show *today*.
 *
 * Only month differs: `Today` there means "this month", and the anchor is
 * normalised to the 1st exactly like a step is.
 */
declare function todayAnchor(view: KloqView, now?: Date): Date;
/** The visible range: `[start, end)`, end being midnight after the last column. */
declare function rangeOfView(view: Pick<ViewDescriptor, "days">): {
    start: Date;
    end: Date;
};
/**
 * The title over the range — what the top bar says you're looking at.
 *
 * Month view names its month even though the grid shows a few days either
 * side of it (that's what the dimming is for). Every other view names the
 * span, collapsing the parts the two ends share:
 *
 *   same month   → `February 2026`
 *   same year    → `Feb – Mar 2026`
 *   spans years  → `Dec 2025 – Jan 2026`
 *   single day   → `Thursday, February 12, 2026`
 */
declare function formatViewTitle(view: Pick<ViewDescriptor, "kind" | "days" | "month">, locale?: string): string;
/**
 * "Previous week" / "Next month" — the accessible name on the ‹ › buttons.
 * A bare chevron labelled "Previous" tells a screen-reader user nothing about
 * how far they're about to move.
 */
declare function stepLabel(view: KloqView, dir: StepDirection): string;

/**
 * month-grid — packing a month's events into 6×7 cells.
 *
 * The month view reuses the ordinary projection: `resolveView("month", …)`
 * hands back 42 consecutive columns, `projectEvents` places everything into
 * them, and this module turns those column placements into chips with a row
 * (`slot`) inside each cell. Nothing here touches the DOM, so the packing —
 * which is the part that actually goes wrong — is unit-testable.
 *
 * Three rules:
 *
 *  - **A multi-day event is one bar, not one chip per day.** It's placed at
 *    the same slot across every column it covers *within a week row*, and
 *    re-placed independently in the next row (which is why a span crossing a
 *    Sunday can change height). `continuesBefore`/`continuesAfter` are what
 *    the renderer squares the ends off with.
 *  - **Longest-and-earliest first.** All-day spans reserve their slots before
 *    timed events fill in around them; otherwise a 5-day bar can't find a
 *    contiguous row and shreds into overflow while single chips sit above it.
 *  - **`+N more` costs a row.** When a day has hidden events, the chip in the
 *    day's last slot is demoted so the overflow control has somewhere to
 *    live. Demoting frees a whole bar (it can't half-disappear), which can
 *    push a neighbouring day into overflow, so the pass runs to a fixed
 *    point.
 */

interface MonthChip {
    event: PlacedEvent;
    /** week row, `Math.floor(dayIndex / 7)` */
    week: number;
    /** first column of this row segment, 0–6 */
    startCol: number;
    /** last column of this row segment, inclusive, 0–6 */
    endCol: number;
    /** first visible day index this segment covers (0-based over the whole grid) */
    startDay: number;
    /** last visible day index, inclusive */
    endDay: number;
    /** stacking row within the cell */
    slot: number;
    /** the event began before this segment — square off the leading edge */
    continuesBefore: boolean;
    /** the event runs past this segment — square off the trailing edge */
    continuesAfter: boolean;
}
interface MonthLayout {
    /** every bar to draw, in assignment order */
    chips: MonthChip[];
    /** per day index: how many of its events have no chip */
    overflow: number[];
    /** per day index: every event on that day, in display order */
    byDay: PlacedEvent[][];
}
/**
 * Display order within a day: all-day banners first, then chronological,
 * then by title so the order is stable frame to frame (two events at 09:00
 * must not swap places on re-render).
 */
declare function compareForDay(a: PlacedEvent, b: PlacedEvent): number;
interface MonthLayoutOptions {
    /** columns in the grid — 42 for a normal month */
    dayCount: number;
    /** chip rows a cell can show before `+N more` takes over */
    slots: number;
}
declare function layoutMonth(events: readonly PlacedEvent[], { dayCount, slots }: MonthLayoutOptions): MonthLayout;
/**
 * Events hidden on `day`, in display order — what the `+N more` control
 * opens. Derived rather than stored so it can never disagree with `chips`.
 */
declare function hiddenOn(layout: MonthLayout, day: number): PlacedEvent[];

/**
 * agenda — a chronological list, grouped by day.
 *
 * The schedule view is the simplest surface in the calendar and the most
 * useful one on a phone: no geometry, no overlap, just "what's next". Its
 * only real decisions are which days to show and in what order events sit
 * inside a day, so both live here where they can be tested.
 *
 *  - **Empty days are dropped.** A schedule that lists twenty blank
 *    Wednesdays is a worse schedule. `firstDay`/`lastDay` on the result let
 *    the renderer still say what range it searched.
 *  - **A multi-day event appears on every day it covers.** That's the point
 *    of an agenda — "am I on holiday on Thursday" has to be answerable by
 *    looking at Thursday. `continues` marks the repeats so they can be
 *    labelled "continues" rather than read as five separate holidays.
 */

interface AgendaEntry {
    event: PlacedEvent;
    /** this day is not the event's first — it began before this row */
    continuesBefore: boolean;
    /** the event runs past this day */
    continuesAfter: boolean;
}
interface AgendaDay {
    /** visible column index this day sits at */
    dayIndex: number;
    date: Date;
    /** `view.namesLong[dayIndex]` — never a canonical weekday name */
    nameLong: string;
    isToday: boolean;
    entries: AgendaEntry[];
}
interface Agenda {
    /** days that have at least one event, in order; empty days are omitted */
    days: AgendaDay[];
    /** how many days in the range had nothing on them */
    emptyDays: number;
    /** the searched range, so the UI can name it even when it's all empty */
    firstDay?: Date;
    lastDay?: Date;
}
declare function groupAgenda(events: readonly PlacedEvent[], view: Pick<ViewDescriptor, "days" | "dayCount" | "namesLong" | "todayIndex">): Agenda;

/**
 * The instant → column projection: the one place store events become
 * `PlacedEvent`s.
 *
 * The store keeps real instants. The engine, the grid, the lane, the panel
 * and the keyboard layer all work in visible-column space. This function is
 * the boundary, and it is pure so it can be tested without rendering — but it
 * has exactly ONE caller, a `useMemo` in `calendar-app`. Nothing in the drag
 * engine may call it: `alignCandidates` and `moveTargets` run inside the rAF
 * loop and must keep reading precomputed numbers.
 *
 * Three rules live here and nowhere else:
 *
 *  - **All-day `end` is exclusive.** Every lane surface below this point is
 *    inclusive, so the conversion is `endDayIndex = endColExclusive - 1`.
 *    Its only counterpart is `dateOnlyAfter` on the commit side. A `+1` or
 *    `-1` anywhere else gives intermittently one-day-too-long chips.
 *  - **Cross-midnight timed events CLAMP to their start day**, `endMin`
 *    capped at 24:00. Splitting one event into two placements is what
 *    `PlacedEvent.segment` is reserved for; until then a placement is always
 *    the whole event and `segment` is `{ i: 0, n: 1 }`.
 *  - **Anything that doesn't overlap the view is dropped**, as is anything
 *    whose instants don't parse. A calendar can hold events for any date;
 *    only the visible ones are placed.
 */

interface Projection {
    /** every placed event, in store order */
    all: PlacedEvent[];
    /** grid events only — a STABLE array; the engine reads it every rAF */
    timed: PlacedEvent[];
    /** lane events only */
    allDay: PlacedEvent[];
}
declare function projectEvents(events: readonly CalEvent[], view: Pick<ViewDescriptor, "days" | "dayCount">): Projection;

declare function useIsClient(): boolean;

/** Wall-clock time of an instant in a given IANA zone. */
declare function zoneTimeAt(instant: Date, timeZone: string): {
    hour: number;
    minute: number;
};
/**
 * Short zone label for the column heading — "BST", "PDT", "GMT+5:30".
 * `Intl` already picks the DST-correct abbreviation for the instant.
 */
declare function zoneAbbr(instant: Date, timeZone: string): string;
/**
 * Hour label. Minutes are shown only when the zone is offset fractionally —
 * a column of "9:00 10:00 11:00" is noise when every row is on the hour.
 */
declare function formatZoneTime(hour: number, minute: number, hour12: boolean): string;
interface TimeZoneColumn {
    /** IANA zone id, e.g. "Asia/Tokyo" */
    timeZone: string;
    /** Override the auto-derived heading ("BST", "JST", …) */
    label?: string;
}
interface MultiTimeZoneGutterProps extends TimeGutterProps {
    /**
     * Extra zones, rendered left of the local column in the order given.
     * The local column is always rightmost and always the axis truth.
     */
    zones?: (string | TimeZoneColumn)[];
    /** 12- or 24-hour labels. Default 12-hour, matching the built-in gutter. */
    hour12?: boolean;
    /**
     * The day the axis represents. Offsets are DST-dependent, so this decides
     * whether London reads GMT or BST. Defaults to today.
     *
     * The `TimeGutter` slot contract does not carry a date yet, so a gutter
     * placed in a week view showing a DST changeover will use today's offset
     * for every column until it does.
     */
    date?: Date;
}
declare function MultiTimeZoneGutter({ minutesToPx, startHour, endHour, height, zones, hour12, date, }: MultiTimeZoneGutterProps): react.JSX.Element;
/**
 * Bind zones once and hand the result straight to `components.TimeGutter`:
 *
 * ```tsx
 * <Kloq components={{
 *   TimeGutter: createMultiTimeZoneGutter(["America/Los_Angeles", "Asia/Tokyo"]),
 * }} />
 * ```
 */
declare function createMultiTimeZoneGutter(zones: (string | TimeZoneColumn)[], opts?: {
    hour12?: boolean;
}): (props: TimeGutterProps) => react.JSX.Element;

interface RRuleBuilderProps {
    /** The event's `RRULE` (no `RRULE:` prefix needed), or absent for none. */
    value?: string;
    /**
     * The event's start — the anchor every preset label and every default
     * by-part is derived from ("Monthly on the third Tuesday" needs a Tuesday).
     */
    date: Date;
    /** Commit. `undefined` clears recurrence entirely. */
    onChange: (rule: string | undefined) => void;
    /** Renders the summary as static text with no controls. */
    readOnly?: boolean;
    /**
     * Forwarded to `describeRRule` / `presetsFor` — weekday and month names,
     * the `UNTIL` format, and the two menu labels, for non-en-US hosts.
     */
    describeOptions?: PresetOptions;
    /** So the panel's add-a-field row can focus the trigger after revealing it. */
    triggerRef?: RefObject<HTMLButtonElement | null>;
    className?: string;
}
declare function RRuleBuilder({ value, date, onChange, readOnly, describeOptions, triggerRef, className, }: RRuleBuilderProps): react.JSX.Element;

export { AGENDA_DAYS, type Agenda, type AgendaDay, type AgendaEntry, type AllDayCalEvent, type AllDayChipProps, type Attendee, type AttendeeStatus, type AttendeeSummary, type BuiltInCommandGroup, COMMAND_GROUPS, type CalEvent, type CalEventPatch, type CommandGroupModel, type CraftEvent, DEFAULT_COMMAND_GROUP, DEFAULT_COMPONENTS, DEFAULT_DESCRIBE_OPTIONS, DEFAULT_QUICK_ADD_MIN, type DayHeaderProps, type DescribeOptions, type DragFrame, type DragKind, EVENT_COLORS, type EventBlockProps, type EventPanelProps, type EventSearchOptions, type EventSearchResult, HOUR_HEIGHT, type Instant, CalendarApp as Kloq, type KloqChange, type KloqCommand, type KloqComponents, type KloqProps, type KloqStore, type KloqView, type KloqViewKind, LEGACY_STORAGE_KEY, MAX_N_DAY_VIEW, MIN_EVENT_MIN, MIN_N_DAY_VIEW, MONTH_DAYS, MONTH_WEEKS, type MonthChip, type MonthLayout, MultiTimeZoneGutter, type MultiTimeZoneGutterProps, type NowIndicatorProps, type OnCommit, PAYLOAD_VERSION, PRESET_IDS, type PayloadV2, type PersistenceAdapter, type PlacedEvent, type PresetId, type Projection, type QuickAddOptions, type QuickAddPreview, type QuickAddResult, type QuickAddSegment, type QuickAddToken, type QuickAddTokenKind, RRuleBuilder, type RRuleBuilderProps, type RRuleByDay, type RRuleEnd, type RRuleFreq, type RRuleParts, type RRulePreset, type RRuleUntil, type RRuleWeekday, SEED_EVENTS, SNAP_FINE_MIN, SNAP_MIN, STORAGE_KEY, type StepDirection, type TimeGutterProps, type TimeZoneColumn, type TimedCalEvent, type ToICSOptions, UNTITLED, type ViewDescriptor, WEEKDAY_CODES, type WorkingHours, addAttendee, addAttendees, allDayDisplayEnd, attendeeLabel, attendeeStatus, buildSeedEvents, clearCommands, compareForDay, craftBus, createMultiTimeZoneGutter, dateOnlyAfter, dateOnlyAt, daysBetween, describeRRule, downloadICS, endOf, formatDayLabel, formatDurationShort, formatEventWhen, formatMinutes, formatRange, formatViewTitle, formatWhen, formatZoneTime, getCommands, groupAgenda, groupCommands, hiddenOn, highlightSegments, initialsFor, instantAt, instantPlus, isBusy, isDateOnly, isExpressible, isTimeGridView, isV2Event, isValidEmail, layoutMonth, localStorageAdapter, matchesQuery, migrateV1, minutesOfDate, minutesToPx, newEventId, normalizeQuery, nthWeekdayOfMonth, parseInstant, parseQuickAdd, parseRRule, presetIdFor, presetsFor, projectEvents, pxToMinutes, quickAddPreview, rangeOfView, readPayload, registerCommands, removeAttendee, resolveView, searchEvents, serializeRRule, springLinear, startOfWeek, stepAnchor, stepLabel, subscribeCommands, summarize, summaryLabel, toDateOnlyString, toICS, todayAnchor, untilFromDate, untilToDate, useChronoStore, useIsClient, viewKind, wallMinutesBetween, weekdayCodeOf, withEnd, zoneAbbr, zoneTimeAt };
