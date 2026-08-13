# KloqSwift

A SwiftUI replica of the [kloq](../kloq) calendar UI — the week grid, event
blocks, drag physics, all-day lane, month and agenda views, translated to
native Swift. Built to answer one question concretely: *what would a native
kloq take?* The ledger is in [COMPARISON.md](./COMPARISON.md).

> SwiftUI compiles only on Apple platforms. This package does not build on
> Linux; it is authored here and meant to be opened on a Mac.

## Requirements

- Xcode 15.4+ (Swift 5.10), iOS 17 / macOS 14 targets

## Run it

1. In Xcode: **File → New → Project…** → App (SwiftUI, iOS or macOS).
2. **File → Add Package Dependencies… → Add Local…** and pick this
   `packages/kloq-swift` folder.
3. Render the calendar:

```swift
import SwiftUI
import KloqSwift

@main
struct DemoApp: App {
    var body: some Scene {
        WindowGroup {
            KloqCalendarView()
                .frame(minWidth: 900, minHeight: 640)
        }
    }
}
```

It opens on a seeded week. Drag events (they settle on the same
stiffness-170/damping-26 spring the web engine integrates), resize from the
bottom grip, drag empty canvas to create, `←`/`→` to step, `T` for today,
`1`–`4` to switch views, `Esc` to deselect, `Delete` to remove.

## Layout

```
Sources/KloqSwift/
  Models.swift          CalEvent, EventColor, seed events
  Theme.swift           palette roles (tint/bar/ink/ring), chrome tokens
  Geometry.swift        px↔time scale, snapping, springs, day math
  CalendarStore.swift   @Observable store, commits, overlap layout
  EventBlockView.swift  the block: wash, bar, grip, drag + resize
  WeekGridView.swift    canvas: washes, hour lines, now line, drag-create
  TimeGutterView.swift  hour axis
  AllDayLaneView.swift  spanning banner chips
  MonthView.swift       6×7 grid, chips, +N more
  AgendaView.swift      grouped schedule list
  ToolbarView.swift     title, chevrons, Today, view switcher
  KloqCalendarView.swift  public root + keyboard surface
```

## Known rough edges

Reviewed by hand, not yet run on device (no Apple toolchain where this was
authored):

- The initial `scrollTo` in `onAppear` can be flaky before first layout —
  verify the 8 AM landing on device.
- Arrow keys are claimed globally, so they also fire while the view
  switcher has focus; Escape is swallowed unconditionally.
- Week-to-week navigation crossfades events (columns keep identity 0–6)
  rather than sliding the range.
- Cross-midnight events render only in their start day's column.

## Feed it your own events

```swift
KloqCalendarView(events: [
    CalEvent(title: "Design review",
             start: .now,
             end: .now.addingTimeInterval(3600),
             color: .violet)
])
```
