// MonthView — the 6×7 cell grid with per-day chips and an honest "+N more".
// Reuses the store's projections; adjacent-month days render dimmed, today
// wears the accent pill, chips are tappable and select like blocks.

import SwiftUI

struct MonthView: View {
    @Bindable var store: CalendarStore
    @Environment(\.colorScheme) private var scheme

    private let slots = 3

    var body: some View {
        let weeks = monthWeeks()
        VStack(spacing: 0) {
            weekdayHeader(weeks.first ?? [])
            Divider()
            GeometryReader { proxy in
                let rowHeight = proxy.size.height / CGFloat(weeks.count)
                VStack(spacing: 0) {
                    ForEach(Array(weeks.enumerated()), id: \.offset) { _, week in
                        weekRow(week)
                            .frame(height: rowHeight)
                            .overlay(alignment: .bottom) { Divider() }
                    }
                }
            }
        }
    }

    private func weekdayHeader(_ firstWeek: [Date]) -> some View {
        HStack(spacing: 0) {
            ForEach(firstWeek, id: \.self) { day in
                Text(day.formatted(.dateTime.weekday(.abbreviated)).uppercased())
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 6)
            }
        }
    }

    private func weekRow(_ week: [Date]) -> some View {
        HStack(spacing: 0) {
            ForEach(week, id: \.self) { day in
                dayCell(day)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .overlay(alignment: .leading) { KloqChrome.hairline.frame(width: 1) }
            }
        }
    }

    private func dayCell(_ day: Date) -> some View {
        let cal = store.calendar
        let inMonth = cal.isDate(day, equalTo: store.anchor, toGranularity: .month)
        let isToday = cal.isDateInToday(day)
        // all-day banners first (exclusive end), then timed — the web order
        let allDay = store.events.filter { $0.allDay && $0.start <= day && day < $0.end }
        let events = allDay + store.timedEvents(on: day)
        let visible = events.prefix(slots)
        let hidden = events.count - visible.count

        return VStack(alignment: .leading, spacing: 2) {
            Text(day.formatted(.dateTime.day()))
                .font(.caption)
                .fontWeight(isToday ? .semibold : .regular)
                .foregroundStyle(isToday ? Color.white : (inMonth ? .primary : .secondary))
                .padding(.horizontal, isToday ? 6 : 2)
                .padding(.vertical, 1)
                .background(isToday ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.clear), in: Capsule())
                .frame(maxWidth: .infinity, alignment: .trailing)

            ForEach(visible) { event in
                monthChip(event)
            }
            if hidden > 0 {
                Text("+\(hidden) more")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 4)
            }
            Spacer(minLength: 0)
        }
        .padding(4)
        .background(inMonth ? .clear : KloqChrome.pastWash)
    }

    private func monthChip(_ event: CalEvent) -> some View {
        let tint = event.color.tint
        return HStack(spacing: 4) {
            Circle().fill(tint.bar).frame(width: 5, height: 5)
            Text(event.title).lineLimit(1)
            Spacer(minLength: 0)
        }
        .font(.caption2)
        .foregroundStyle(tint.ink(scheme))
        .padding(.horizontal, 4)
        .padding(.vertical, 1.5)
        .background(
            store.selectedID == event.id ? tint.fill(scheme) : .clear,
            in: RoundedRectangle(cornerRadius: 4)
        )
        .contentShape(Rectangle())
        .onTapGesture { store.selectedID = event.id }
    }

    private func monthWeeks() -> [[Date]] {
        let cal = store.calendar
        guard let month = cal.dateInterval(of: .month, for: store.anchor),
            let firstWeek = cal.dateInterval(of: .weekOfYear, for: month.start)
        else { return [] }
        var weeks: [[Date]] = []
        var cursor = firstWeek.start
        while cursor < month.end {
            let week = (0..<7).map { cal.date(byAdding: .day, value: $0, to: cursor)! }
            weeks.append(week)
            cursor = cal.date(byAdding: .day, value: 7, to: cursor)!
        }
        return weeks
    }
}
