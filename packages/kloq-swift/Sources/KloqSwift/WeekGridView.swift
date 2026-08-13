// WeekGridView — the time-grid canvas: gutter, hour lines, day columns,
// past wash, the red now-line, event blocks, and drag-create on empty space.
// Mirrors the web grid's layering: washes under hour lines under blocks.

import SwiftUI

struct WeekGridView: View {
    @Bindable var store: CalendarStore

    @State private var nowMinutes: Int = minutesIntoDay(.now)
    @State private var draft: (day: DayColumn, from: Int, to: Int)?
    /// Static: a per-instance publisher would be re-created (and its phase
    /// reset) every time the parent re-evaluates this view's initializer.
    private static let timer = Timer.publish(every: 30, on: .main, in: .common).autoconnect()

    private var geo: KloqGeometry { store.geometry }

    var body: some View {
        VStack(spacing: 0) {
            DayHeaderRow(columns: store.columns)
            AllDayLaneView(store: store)
            Divider()
            ScrollViewReader { proxy in
                ScrollView {
                    canvas
                        .frame(height: geo.canvasHeight)
                }
                .onAppear {
                    // open on the working morning, the web's initial 7:30am scroll
                    proxy.scrollTo("hour-8", anchor: .top)
                }
            }
        }
        .onReceive(Self.timer) { _ in nowMinutes = minutesIntoDay(.now) }
    }

    private var canvas: some View {
        HStack(alignment: .top, spacing: 0) {
            TimeGutterView(geometry: geo)
            GeometryReader { proxy in
                let columnWidth = proxy.size.width / CGFloat(store.columns.count)
                ZStack(alignment: .topLeading) {
                    /* Drag-create lives on this bottom layer, NOT the ZStack:
                       high priority there would also beat the blocks' own
                       gestures. Here it receives only touches the blocks
                       didn't claim, and high priority keeps the ScrollView's
                       pan from winning every vertical drag on iOS. */
                    Color.clear
                        .contentShape(Rectangle())
                        .highPriorityGesture(createGesture(columnWidth: columnWidth))
                    washes(columnWidth: columnWidth)
                    hourLines
                    columnSeparators(columnWidth: columnWidth)
                    eventLayer(columnWidth: columnWidth)
                    draftBlock(columnWidth: columnWidth)
                    nowIndicator(columnWidth: columnWidth)
                }
            }
        }
    }

    // MARK: layers

    private var hourLines: some View {
        ForEach(geo.dayStartHour..<geo.dayEndHour, id: \.self) { hour in
            KloqChrome.hairline
                .frame(height: 1)
                .offset(y: geo.y(forMinutes: hour * 60))
                .id("hour-\(hour)")
                .allowsHitTesting(false)
        }
    }

    private func columnSeparators(columnWidth: CGFloat) -> some View {
        ForEach(store.columns) { col in
            KloqChrome.hairline
                .frame(width: 1)
                .offset(x: CGFloat(col.id) * columnWidth)
                .allowsHitTesting(false)
        }
    }

    /// Past wash + off-hours tint — pointer-transparent, below everything.
    private func washes(columnWidth: CGFloat) -> some View {
        ForEach(store.columns) { col in
            let x = CGFloat(col.id) * columnWidth
            ZStack(alignment: .topLeading) {
                // off working hours (9–17)
                KloqChrome.offHoursWash
                    .frame(width: columnWidth, height: geo.y(forMinutes: 9 * 60))
                KloqChrome.offHoursWash
                    .frame(width: columnWidth, height: geo.canvasHeight - geo.y(forMinutes: 17 * 60))
                    .offset(y: geo.y(forMinutes: 17 * 60))
                // the past: full columns before today, today down to the now-line
                if col.date < Calendar.current.startOfDay(for: .now) {
                    KloqChrome.pastWash.frame(width: columnWidth, height: geo.canvasHeight)
                } else if col.isToday {
                    KloqChrome.pastWash
                        .frame(width: columnWidth, height: max(0, geo.y(forMinutes: nowMinutes)))
                }
            }
            .offset(x: x)
            .allowsHitTesting(false)
        }
    }

    private func eventLayer(columnWidth: CGFloat) -> some View {
        ForEach(store.columns) { col in
            let events = store.timedEvents(on: col.date)
            let layouts = layoutDay(events, calendar: store.calendar)
            ForEach(events) { event in
                let layout = layouts[event.id] ?? EventLayout(column: 0, columns: 1)
                let startMin = minutesIntoDay(event.start, calendar: store.calendar)
                let slice = columnWidth / CGFloat(layout.columns)
                EventBlockView(
                    event: event,
                    layout: layout,
                    day: col,
                    columnWidth: columnWidth,
                    store: store
                )
                .offset(
                    x: CGFloat(col.id) * columnWidth + CGFloat(layout.column) * slice + 2,
                    y: geo.y(forMinutes: startMin) + 1
                )
            }
        }
    }

    private func draftBlock(columnWidth: CGFloat) -> some View {
        Group {
            if let d = draft {
                let top = geo.y(forMinutes: geo.snapped(min(d.from, d.to)))
                let bottom = geo.y(forMinutes: geo.snapped(max(d.from, d.to)))
                RoundedRectangle(cornerRadius: 6)
                    .strokeBorder(style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
                    .foregroundStyle(.secondary)
                    .frame(width: columnWidth - 5, height: max(12, bottom - top))
                    .offset(x: CGFloat(d.day.id) * columnWidth + 2, y: top)
                    .allowsHitTesting(false)
            }
        }
    }

    private func nowIndicator(columnWidth: CGFloat) -> some View {
        Group {
            if let today = store.columns.first(where: \.isToday),
                nowMinutes >= geo.dayStartMinutes, nowMinutes <= geo.dayEndMinutes
            {
                HStack(spacing: 0) {
                    Circle().fill(KloqChrome.nowLine).frame(width: 6, height: 6)
                    KloqChrome.nowLine.frame(height: 1)
                }
                .frame(width: columnWidth)
                .offset(x: CGFloat(today.id) * columnWidth - 3, y: geo.y(forMinutes: nowMinutes))
                .allowsHitTesting(false)
                .accessibilityLabel("Current time")
            }
        }
    }

    // MARK: drag-create

    private func createGesture(columnWidth: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 4)
            .onChanged { value in
                let colIndex = max(0, min(store.columns.count - 1, Int(value.startLocation.x / columnWidth)))
                let from = geo.minutes(forY: value.startLocation.y)
                let to = geo.minutes(forY: value.location.y)
                draft = (store.columns[colIndex], from, to)
            }
            .onEnded { _ in
                guard let d = draft else { return }
                withAnimation(.kloqSnap) {
                    store.create(onDay: d.day.date, startMinutes: d.from, endMinutes: d.to)
                    draft = nil
                }
            }
    }
}

// MARK: - Day headers

struct DayHeaderRow: View {
    let columns: [DayColumn]

    var body: some View {
        HStack(spacing: 0) {
            Spacer().frame(width: TimeGutterView.width)
            ForEach(columns) { col in
                HStack(spacing: 5) {
                    Text(col.date.formatted(.dateTime.weekday(.abbreviated)).uppercased())
                        .foregroundStyle(.secondary)
                    Text(col.date.formatted(.dateTime.day()))
                        .fontWeight(.medium)
                        .foregroundStyle(col.isToday ? Color.white : .primary)
                        .padding(.horizontal, col.isToday ? 6 : 0)
                        .background(
                            col.isToday ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.clear),
                            in: Capsule()
                        )
                }
                .font(.caption)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
            }
        }
        .overlay(alignment: .bottom) { Divider() }
    }
}
