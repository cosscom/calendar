# Changelog

Every change to `@kloq/kloq` that someone using it would notice. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Until 1.0, a minor version may change the API;
anything that does is listed under **Changed**.

## Unreleased

### Added

- `<Kloq paging={false}>` disables sideways swipe and scroll paging in time-grid views.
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

### Changed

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

### Fixed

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
