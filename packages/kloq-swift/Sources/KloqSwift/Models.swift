// Models — the event store types, mirroring kloq's CalEvent.
// A timed event carries real instants; an all-day event carries date-only
// bounds with an EXCLUSIVE end, the same RFC 5545 convention the web
// component uses.

import Foundation

public enum EventColor: String, CaseIterable, Codable, Sendable {
    case blue, violet, emerald, amber, rose
}

public struct CalEvent: Identifiable, Hashable, Codable, Sendable {
    public var id: String
    public var title: String
    public var start: Date
    public var end: Date
    public var allDay: Bool
    public var color: EventColor
    public var location: String?

    public init(
        id: String = UUID().uuidString,
        title: String,
        start: Date,
        end: Date,
        allDay: Bool = false,
        color: EventColor = .blue,
        location: String? = nil
    ) {
        self.id = id
        self.title = title
        self.start = start
        self.end = end
        self.allDay = allDay
        self.color = color
        self.location = location
    }

    public var durationMinutes: Int {
        Int(end.timeIntervalSince(start) / 60)
    }
}

// MARK: - Seed events

/// The same cast the web demo seeds — placed relative to "this week" so the
/// replica always opens onto a populated grid.
public enum SeedEvents {
    public static func thisWeek(now: Date = .now, calendar: Calendar = .current) -> [CalEvent] {
        let week = calendar.dateInterval(of: .weekOfYear, for: now)?.start ?? now

        func at(_ day: Int, _ hour: Int, _ minute: Int = 0) -> Date {
            calendar.date(byAdding: DateComponents(day: day, hour: hour, minute: minute), to: week)!
        }

        return [
            CalEvent(title: "Standup", start: at(0, 9, 30), end: at(0, 9, 45), color: .blue),
            CalEvent(title: "Design review", start: at(1, 14, 0), end: at(1, 15, 0), color: .violet),
            CalEvent(title: "Deep work", start: at(2, 9, 0), end: at(2, 12, 0), color: .emerald),
            CalEvent(title: "1:1 with Sam", start: at(2, 15, 0), end: at(2, 15, 30), color: .amber),
            CalEvent(title: "Lunch", start: at(3, 12, 30), end: at(3, 13, 15), color: .rose),
            CalEvent(title: "Interview", start: at(4, 11, 0), end: at(4, 12, 0), color: .violet),
            CalEvent(title: "Vendor call", start: at(4, 16, 0), end: at(4, 16, 45), color: .blue),
            CalEvent(
                title: "Offsite",
                start: calendar.startOfDay(for: at(3, 0)),
                end: calendar.startOfDay(for: at(5, 0)),  // exclusive end: covers day 3 and 4
                allDay: true,
                color: .emerald
            ),
        ]
    }
}
