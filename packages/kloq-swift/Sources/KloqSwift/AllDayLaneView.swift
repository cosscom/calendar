// AllDayLaneView — the banner strip between the day headers and the grid.
// Chips span the day columns they cover; exclusive all-day ends convert to
// inclusive spans here and nowhere else, matching the web projection.

import SwiftUI

struct AllDayLaneView: View {
    @Bindable var store: CalendarStore
    @Environment(\.colorScheme) private var scheme

    private let rowHeight: CGFloat = 24

    var body: some View {
        let columns = store.columns
        let chips = store.allDayEvents(overlapping: columns)
        if chips.isEmpty { EmptyView() } else {
            HStack(alignment: .top, spacing: 0) {
                Text("all-day")
                    .font(.caption2)
                    .textCase(.uppercase)
                    .foregroundStyle(.secondary)
                    // padding INSIDE the fixed width, like the gutter itself —
                    // outside it the lane's columns shift 10pt off the grid's
                    .padding(.trailing, 10)
                    .frame(width: TimeGutterView.width, height: rowHeight, alignment: .trailing)

                GeometryReader { proxy in
                    let colWidth = proxy.size.width / CGFloat(columns.count)
                    ForEach(Array(chips.enumerated()), id: \.element.id) { row, event in
                        chip(event, columns: columns, colWidth: colWidth)
                            .offset(y: CGFloat(row) * rowHeight)
                    }
                }
                .frame(height: CGFloat(chips.count) * rowHeight)
            }
            .padding(.vertical, 3)
            .overlay(alignment: .bottom) { Divider() }
        }
    }

    private func chip(_ event: CalEvent, columns: [DayColumn], colWidth: CGFloat) -> some View {
        let cal = store.calendar
        let firstDay = columns.first!.date
        let startIndex = max(0, cal.dateComponents([.day], from: firstDay, to: event.start).day ?? 0)
        // exclusive end → inclusive last visible column
        let endIndex = min(
            columns.count - 1,
            (cal.dateComponents([.day], from: firstDay, to: event.end).day ?? 1) - 1
        )
        let span = max(1, endIndex - startIndex + 1)
        let tint = event.color.tint
        let selected = store.selectedID == event.id

        return HStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 2).fill(tint.bar).frame(width: 3, height: 12)
            Text(event.title).font(.caption).fontWeight(.medium).lineLimit(1)
                .foregroundStyle(tint.ink(scheme))
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 7)
        .frame(width: CGFloat(span) * colWidth - 5, height: 20)
        .background(tint.fill(scheme), in: RoundedRectangle(cornerRadius: 6))
        .overlay {
            if selected {
                RoundedRectangle(cornerRadius: 6).strokeBorder(tint.ring, lineWidth: 2)
            }
        }
        .offset(x: CGFloat(startIndex) * colWidth + 2)
        .onTapGesture { store.selectedID = event.id }
        .accessibilityLabel("\(event.title), all day")
    }
}
