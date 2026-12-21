# Changelog

Every change to `@kloq/kloq` that someone using it would notice. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Until 1.0, a minor version may change the API;
anything that does is listed under **Changed**.

## Unreleased

### Added

- `<Kloq paging={false}>` disables sideways swipe and scroll paging in time-grid views.
- **`shadeDay` tints whole day columns.** `<Kloq shadeDay={(day) => …}>` paints every day it
  returns `true` for, in `--muted`, so it stays visible on dark. It is paint only: unlike the
  `constraints` hatch, it refuses nothing, so you can still create, move and resize events inside it.
- **Every string is translatable.** Each label, tooltip, menu item, accessible name and
  live-region sentence is a key in one typed English dictionary, exported as `EN`. English is the
  only language shipped. `<Kloq messages>` overrides any subset of the keys; `<Kloq t>` takes your
  i18n library's own lookup, i18next's `t` as is. A key is read from `messages`, then asked of
  `t`, then printed in English.
- **The dictionary is i18next's JSON format**: flat `snake_case` keys, `{{name}}` placeholders,
  `_one` / `_other` plural suffixes. It also ships as `@kloq/kloq/messages/en.json`, to add to an
  i18next project as a namespace.
- `KloqLocale`: `locale`, `messages`, `t` and `hour12` for a `SettingsDialog` or `CalendarList`
  rendered outside `<Kloq>`.
- `createTranslator`, the types `KloqMessages`, `KloqLocaleMessages`, `KloqMessageKey`,
  `KloqPluralKey`, `KloqTranslator` and `KloqTranslate`, and `useKloqSettings().t`.
- Label helpers that take the translator last: `viewLabel`, `viewCommandLabel`, `keyActionLabel`,
  `keyGroupLabel`, `commandGroupLabel`, `statusLabel`, `rsvpLabel`, `quickAddKindLabel`,
  `conferencingName`. The exported tables (`VIEW_META`, `KEY_ACTIONS`,
  `RSVP_CHOICES`, …) keep their English `label` fields.
- The calendar's root and its portal container carry `lang` when `locale` is set.
- **Timeline constraints name the row.** On a timeline every slot now carries `laneId`:
  `slot.laneId` in `isSlotDisabled`, `target.laneId` in `canDrop`. It is the row the gesture
  would land on, so a rule can refuse a place and not only a time. On the calendar's own grid it
  is `undefined`.
- **The timeline's axis is exported.** `createHorizontalAxis`, `axisLabels`, `minutesFromStart`
  and `instantAtMinute` (with the `AxisLabels` type) from the package root and `/core`, for a
  slot that draws against time.
- `TimelineHeaderProps.axis`: the header slot is handed the same axis the rows use.
- **`onRangeChange` is handed the visible days.** A third argument, `visible`, is the
  `{ start, end }` on screen without the padding. Day and week views report at least a page either
  side for swiping, so a host with a row cap can fetch `visible` first and the rest after it.
- **`creatable`.** `<Kloq creatable={false}>` and no gesture makes a new event: no drag,
  double-click or long-press create on the grid, the all-day lane or the timeline, no keyboard
  create, no ⌘K "New event" or quick add, no paste and no duplicate. A click on empty time still
  fires `onSlotClick`, and existing events move and resize as their own `readOnly` allows. For a
  viewer, or a time picker that reports clicks and never draws a draft. Default on.
- **`defaultEventMinutes`.** The length of an event made without a drag — a click, a
  double-click, the keyboard, a menu, a timeline booking — and of the slot `onSlotClick` reports.
  `constraints` are asked about that whole span, so a booking page with 45-minute calls sets it
  to 45 and a click whose call would run into busy time never arrives. Default 30, the value
  `DEFAULT_QUICK_ADD_MIN` still exports. Also on `useKloqSettings()`.
- **A `SlotPreview` slot.** While a mouse or pen rests over empty, allowed time on the day and
  week grid, the slot is rendered inside the canvas for exactly the slot a click there would
  report, with the slot's box as `style`. The default draws nothing, and then the grid tracks no
  pointer. `SlotPreviewProps`, `NoSlotPreview`, `gridCellAt`, `GridCell` and `GridSlot` are
  exported.
- **`allDayLane`.** `<Kloq allDayLane={false}>` leaves the all-day lane out of the day, week and
  n-day views. All-day events are not drawn there and cannot be selected from the keyboard;
  month, agenda and year views still show them. Default on.
- **A `Scroller` slot.** The box the time grid scrolls in is a component slot. The core's
  default, `PlainScroller`, is the scrolling element as it always was, with the browser's
  scrollbar. A scroller is handed that element as `render` and must render it as the one that
  scrolls: the engine scrolls, measures and listens through it. `ScrollerProps` is exported.
- `CossScroller` and `ScrollViewport` from `@kloq/kloq/parts`: the time grid in a ScrollArea,
  and the ScrollArea's viewport for a view that composes the parts because it needs the element
  that scrolls.
- **Right to left.** Inside `dir="rtl"`, the day, week and n-day views run from the right: the
  first day is the rightmost column, the time gutter sits on the right, and a swipe or scroll to
  the left pages forward. Hover, click, drag-create, move, resize, the all-day lane and marquee
  selection count columns from the right. The direction is read where it is used, so a page can
  change `dir` around a mounted calendar. A view change flies each block from where it is drawn,
  and a step slides the new range in from the side it lies on. The timeline still lays time out
  left to right.
- **← and → follow the reading direction.** Right to left, ← steps to the next day and → to the
  day before: paging, moving and resizing a selected event with ⌥ and ⇧, the keyboard slot
  picker, and focus in the month and year grids. The step chevrons and back arrows — the
  toolbar's, the month picker's, the event panel's series stepper and the recurrence builder's —
  are turned around by CSS (`rtl:rotate-180`), so they point the way the dates move.
  The ⌘K palette's range rows show the arrow key that steps each way, and its rows mirror.
- `gridBox` and the `GridBox` type: a canvas's box with its direction, for `gridCellAt`.

### Changed

- **Scroll areas are the coss ui ScrollArea.** The time grid (through `cossParts`), the schedule
  and year views, the timeline, both panes of the settings dialog, the event panel's guest list
  and design mode's panel scroll in a `ScrollArea` instead of a native `overflow` box. The
  scrollbar is its thin thumb, drawn over the content when the pointer is on the area or it is
  scrolling. It takes no strip of layout, so where the browser draws classic scrollbars the grid
  and the year view are a scrollbar's width wider, and the day headers need no gutter to line up
  with the columns. On the bare core the grid still scrolls natively, with `--kloq-scrollbar-width`
  measured as before.
- The four views keep their tab order: the element they scroll in is not a tab stop, on any of
  them. The settings panes, the guest list and design mode's panel use `ScrollArea` as it
  ships, which makes a pane a tab stop while it overflows.
- Still native: the day and week pager's sideways scroll and the quick-add chips row, which
  hide their scrollbar on purpose, and the event panel as a bottom sheet on a phone.
- The script that scrolls server-rendered markup to the opening hour finds the grid's
  scrolling element by `data-cal-scroll` inside its own parent, not as its previous sibling.

- **A click lands in the snap cell under the pointer.** `onSlotClick`, double-click create, the
  right-click menu's "New event" and a paste at the pointer rounded to the nearest snap line, so
  with `snapMinutes={30}` a click at 9:20 made a 9:30 event, below the pointer. They now take the
  cell the pointer is in: 9:00. Drag-create is unchanged; its start is still the nearest line.

- **Text helpers take a translator.** `stepLabel`, `describeConflicts`, `describeReminder`,
  `describeReminders`, `formatReminderOffset`, `summaryLabel`, `displayKey`, `describeLoad`,
  `formatDurationShort`, `providerLabel` and `conferencingLabel` take it as a new last argument;
  `describeRRule`, `presetsFor`, `formatWhen`, `formatEventWhen`, `quickAddPreview` and
  `eventsToText` take it as `t` in their options. Without one they print the same English as
  before.
- **More of the calendar follows `locale`.** Time-zone abbreviations, the "when" line under a ⌘K
  result, hour labels in extra time-zone columns, and the weekday and month names in a recurrence
  summary were always en-US; with a `locale` set they now use it. With no `locale` nothing changes.
- ⌘K matches a built-in command on its printed label as well as its English keywords, so a few
  more English queries ("switch", "toggle") find a row.
- **The origin exemption stays inside a row.** A timeline bar may still keep refused time it
  already sits across, but only on its own row. Moved to another row, its whole span is checked
  there. A host whose `isSlotDisabled` ignores `laneId` sees no difference unless a bar sitting
  across refused time is dragged to another row, which is now refused.
- **The time grid is placed with logical properties.** Event blocks, all-day chips, column
  lines, the now line, the working-hours shade, drag drafts and the box `SlotPreview` is handed as
  `style` use `insetInlineStart` and `inset-inline-start` where they used `left`. Left to right
  nothing moves; a stylesheet or slot that reads or overrides `left` on them needs the logical
  property.

### Fixed

- **Month view right to left.** A multi-day chip was drawn under the mirrored day with its square
  end on the wrong side, "+N more" sat on the day number's side, and the cell borders were on the
  wrong edge. They now follow the reading direction, and a dragged chip lifts from where it is
  drawn.
- The entrance no longer flashes scrollbars in a container that hugs its rows. Blocks start 6px
  low and rise into place; one that sits against the scroller's floor now fades in without the
  rise, so the entrance cannot make the scroll area taller.

## 0.1.1 — 2026-11-25

### Fixed

- **Source installs get the right stylesheet step.** The source stylesheet carries Tailwind
  theme tokens, so it has to be `@import`ed from the app's global stylesheet, not imported from
  a layout. `kloq init`, the docs and the registry blocks now all say so; `kloq init` prints the
  exact lines for the project.
- **The source type-checks under Vite's default tsconfig.** Five unused declarations, two
  constructor parameter properties and a bare `process` were removed.

## 0.1.0 — 2026-11-25

First release under the name `@kloq/kloq`: the calendar with every piece mounted, the bare
`/core` with the pieces as opt-in plugins, the themes, and the `kloq init` wizard that installs
it as source.
