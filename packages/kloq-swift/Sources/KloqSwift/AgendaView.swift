// AgendaView — the schedule list: chronological, grouped by day, empty days
// dropped, sticky day headings. The natural compact-width view, exactly as
// the web component treats it.

import SwiftUI

struct AgendaView: View {
    @Bindable var store: CalendarStore
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let days = agendaDays()
        List {
            ForEach(days, id: \.day) { group in
                Section {
                    ForEach(group.events) { event in
                        row(event)
                    }
                } header: {
                    Text(group.day.formatted(.dateTime.weekday(.wide).month().day()))
                        .font(.caption.weight(.medium))
                }
            }
        }
        .listStyle(.plain)
        .overlay {
            if days.isEmpty {
                ContentUnavailableView(
                    "Nothing scheduled",
                    systemImage: "calendar",
                    description: Text("The next two weeks are clear.")
                )
            }
        }
    }

    private func row(_ event: CalEvent) -> some View {
        let tint = event.color.tint
        return HStack(spacing: 10) {
            RoundedRectangle(cornerRadius: 2).fill(tint.bar).frame(width: 3, height: 28)
            VStack(alignment: .leading, spacing: 1) {
                Text(event.title).font(.callout).fontWeight(.medium)
                Text(when(event)).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
        }
        .contentShape(Rectangle())
        .onTapGesture { store.selectedID = event.id }
        .listRowBackground(
            store.selectedID == event.id ? tint.fill(scheme) : nil
        )
    }

    private func when(_ event: CalEvent) -> String {
        if event.allDay { return "All day" }
        let f = Date.FormatStyle.dateTime.hour(.defaultDigits(amPM: .abbreviated)).minute()
        return "\(event.start.formatted(f)) – \(event.end.formatted(f))"
    }

    private func agendaDays() -> [(day: Date, events: [CalEvent])] {
        let cal = store.calendar
        let from = cal.startOfDay(for: store.anchor)
        return (0..<14).compactMap { offset in
            let day = cal.date(byAdding: .day, value: offset, to: from)!
            let events = store.events
                .filter { e in
                    e.allDay
                        ? (e.start <= day && day < e.end)
                        : cal.isDate(e.start, inSameDayAs: day)
                }
                .sorted { ($0.allDay ? 0 : 1, $0.start) < ($1.allDay ? 0 : 1, $1.start) }
            return events.isEmpty ? nil : (day, events)
        }
    }
}
