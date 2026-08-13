// EventBlockView — one timed event on the canvas.
// Replicates the web block anatomy: tinted wash, 3pt leading bar, title +
// time (compact single-line under 40pt), selection ring, and a bottom
// resize grip that appears on hover. Drag moves with a live ghost offset and
// settles on the kloq spring; the commit itself is snapped by the store.

import SwiftUI

struct EventBlockView: View {
    let event: CalEvent
    let layout: EventLayout
    let day: DayColumn
    let columnWidth: CGFloat
    @Bindable var store: CalendarStore

    @Environment(\.colorScheme) private var scheme
    @State private var dragOffset: CGSize = .zero
    @State private var resizeDelta: CGFloat = 0
    @State private var hovering = false

    private var geo: KloqGeometry { store.geometry }
    private var startMin: Int { minutesIntoDay(event.start, calendar: store.calendar) }
    private var selected: Bool { store.selectedID == event.id }
    private var tint: EventTint { event.color.tint }

    private var height: CGFloat {
        max(14, geo.y(forMinutes: startMin + event.durationMinutes) - geo.y(forMinutes: startMin) - 2 + resizeDelta)
    }
    private var compact: Bool { height < 40 }

    var body: some View {
        let slice = columnWidth / CGFloat(layout.columns)

        content
            .frame(width: max(0, slice - 5), height: height, alignment: .topLeading)
            .background(tint.fill(scheme), in: RoundedRectangle(cornerRadius: 6))
            .overlay(alignment: .leading) { leadingBar }
            .overlay {
                if selected {
                    RoundedRectangle(cornerRadius: 6).strokeBorder(tint.ring, lineWidth: 2)
                }
            }
            .overlay(alignment: .bottom) { resizeGrip }
            .shadow(color: .black.opacity(selected ? 0.18 : 0), radius: 8, y: 4)
            .offset(dragOffset)
            .zIndex(dragOffset == .zero ? (selected ? 2 : 1) : 3)
            .onHover { hovering = $0 }
            .onTapGesture { store.selectedID = event.id }
            // high priority: on iOS a plain .gesture loses vertical drags to
            // the enclosing ScrollView's pan and the block would never move
            .highPriorityGesture(moveGesture)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText)
            .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }

    private var content: some View {
        Group {
            if compact {
                HStack(spacing: 5) {
                    Text(event.title).fontWeight(.medium)
                    Text(timeRange).foregroundStyle(.secondary)
                }
                .lineLimit(1)
                .frame(maxHeight: .infinity)
            } else {
                VStack(alignment: .leading, spacing: 2) {
                    Text(event.title).fontWeight(.medium).lineLimit(1)
                    Text(timeRange).foregroundStyle(.secondary).lineLimit(1)
                }
                .padding(.top, 5)
            }
        }
        .font(.caption)
        .foregroundStyle(tint.ink(scheme))
        .padding(.leading, 10)
        .padding(.trailing, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .clipped()
    }

    private var leadingBar: some View {
        RoundedRectangle(cornerRadius: 2)
            .fill(tint.bar)
            .frame(width: 3)
            .padding(.vertical, 4)
            .padding(.leading, 3)
    }

    /// The web grip: appears on hover — and on selection, which is the only
    /// affordance a touch pointer gets.
    private var resizeGrip: some View {
        Capsule()
            .fill(tint.bar.opacity(hovering || selected || resizeDelta != 0 ? 0.6 : 0))
            .frame(width: 24, height: 3)
            .padding(.bottom, 2)
            .frame(maxWidth: .infinity)
            .frame(height: 12)
            .contentShape(Rectangle())
            #if os(macOS)
            .onHover { inside in
                if inside { NSCursor.resizeUpDown.push() } else { NSCursor.pop() }
            }
            #endif
            .highPriorityGesture(resizeGesture)
    }

    // MARK: gestures

    private var moveGesture: some Gesture {
        DragGesture(minimumDistance: 4)
            .onChanged { value in
                store.selectedID = event.id
                dragOffset = value.translation
            }
            .onEnded { value in
                let dayShift = Int((value.translation.width / columnWidth).rounded())
                let minuteShift = geo.minutes(forY: value.translation.height) - geo.dayStartMinutes
                let targetDay = store.calendar.date(
                    byAdding: .day, value: dayShift, to: day.date
                ) ?? day.date
                withAnimation(.kloqSettle) {
                    store.move(event.id, toDay: targetDay, startMinutes: startMin + minuteShift)
                    dragOffset = .zero
                }
            }
    }

    private var resizeGesture: some Gesture {
        DragGesture(minimumDistance: 2)
            .onChanged { value in resizeDelta = value.translation.height }
            .onEnded { value in
                let deltaMin = geo.minutes(forY: value.translation.height) - geo.dayStartMinutes
                let endMin = startMin + event.durationMinutes + deltaMin
                withAnimation(.kloqSettle) {
                    store.resizeEnd(event.id, endMinutes: endMin)
                    resizeDelta = 0
                }
            }
    }

    // MARK: labels

    private var timeRange: String {
        let f = Date.FormatStyle.dateTime.hour(.defaultDigits(amPM: .abbreviated)).minute()
        return "\(event.start.formatted(f)) – \(event.end.formatted(f))"
    }

    private var accessibilityText: String {
        let day = event.start.formatted(.dateTime.weekday(.wide))
        return "\(event.title), \(day), \(timeRange)"
    }
}
