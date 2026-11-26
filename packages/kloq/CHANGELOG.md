# Changelog

Every change to `@kloq/kloq` that someone using it would notice. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Until 1.0, a minor version may change the API;
anything that does is listed under **Changed**.

## Unreleased

### Added

- **Timeline constraints name the row.** On a timeline every slot now carries `laneId`:
  `slot.laneId` in `isSlotDisabled`, `target.laneId` in `canDrop`. It is the row the gesture
  would land on, so a rule can refuse a place and not only a time. On the calendar's own grid it
  is `undefined`.
- **The timeline's axis is exported.** `createHorizontalAxis`, `axisLabels`, `minutesFromStart`
  and `instantAtMinute` (with the `AxisLabels` type) from the package root and `/core`, for a
  slot that draws against time.
- `TimelineHeaderProps.axis`: the header slot is handed the same axis the rows use.

### Changed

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
