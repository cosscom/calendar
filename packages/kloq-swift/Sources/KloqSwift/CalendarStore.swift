// CalendarStore — the observable model behind every view.
// Mirrors the web store's surface: insert / update / remove, a selection,
// and the commit operations the gestures land (move, resize, create), all
// snapped through the shared geometry.

import Foundation
import Observation

public enum KloqView: String, CaseIterable, Identifiable, Sendable {
    case day, week, month, agenda
    public var id: String { rawValue }
    public var dayCount: Int {
        switch self {
        case .day: 1
        case .week: 7
        case .month, .agenda: 7
        }
    }
}

@Observable
public final class CalendarStore {
    public var events: [CalEvent]
    public var selectedID: String?
    public var view: KloqView = .week
    public var anchor: Date = .now
    public var geometry = KloqGeometry()

    public let calendar = Calendar.current

    public init(events: [CalEvent]? = nil) {
        self.events = events ?? SeedEvents.thisWeek()
    }

    public var columns: [DayColumn] {
        weekColumns(anchor: anchor, dayCount: view.dayCount, calendar: calendar)
    }

    public func event(_ id: String) -> CalEvent? {
        events.first { $0.id == id }
    }

    // MARK: navigation

    public func step(_ direction: Int) {
        let unit: Calendar.Component = view == .month ? .month : (view == .day ? .day : .weekOfYear)
        anchor = calendar.date(byAdding: unit, value: direction, to: anchor) ?? anchor
    }

    public func goToday() { anchor = .now }

    // MARK: commits — every gesture ends here, snapped and clamped

    /// Move a timed event to a column + minute, keeping its duration.
    public func move(_ id: String, toDay day: Date, startMinutes: Int) {
        guard var e = event(id), !e.allDay else { return }
        let duration = e.durationMinutes
        // the start must leave room for the whole event: clamping to the raw
        // day end would let a long downward drag commit a start at midnight
        // and push the block off the canvas (and onto the next day's column)
        let latestStart = max(geometry.dayStartMinutes, geometry.dayEndMinutes - duration)
        let snapped = min(latestStart, max(geometry.dayStartMinutes, geometry.snapped(startMinutes)))
        let dayStart = calendar.startOfDay(for: day)
        e.start = calendar.date(byAdding: .minute, value: snapped, to: dayStart)!
        e.end = calendar.date(byAdding: .minute, value: duration, to: e.start)!
        replace(e)
    }

    /// Resize by the bottom edge; the start is the fixed edge.
    public func resizeEnd(_ id: String, endMinutes: Int) {
        guard var e = event(id), !e.allDay else { return }
        let startMin = minutesIntoDay(e.start, calendar: calendar)
        let snapped = geometry.clamped(geometry.snapped(endMinutes))
        let floor = startMin + geometry.minEventMinutes
        let end = max(floor, snapped)
        e.end = calendar.date(byAdding: .minute, value: end - startMin, to: calendar.startOfDay(for: e.start))!
        replace(e)
    }

    /// Drag-create on empty canvas.
    @discardableResult
    public func create(onDay day: Date, startMinutes: Int, endMinutes: Int) -> CalEvent {
        let a = geometry.clamped(geometry.snapped(min(startMinutes, endMinutes)))
        let b = geometry.clamped(geometry.snapped(max(startMinutes, endMinutes)))
        let end = max(a + geometry.minEventMinutes, b)
        let dayStart = calendar.startOfDay(for: day)
        let e = CalEvent(
            title: "New event",
            start: calendar.date(byAdding: .minute, value: a, to: dayStart)!,
            end: calendar.date(byAdding: .minute, value: end, to: dayStart)!
        )
        events.append(e)
        selectedID = e.id
        return e
    }

    public func remove(_ id: String) {
        events.removeAll { $0.id == id }
        if selectedID == id { selectedID = nil }
    }

    private func replace(_ e: CalEvent) {
        guard let i = events.firstIndex(where: { $0.id == e.id }) else { return }
        events[i] = e
    }

    // MARK: projections

    public func timedEvents(on day: Date) -> [CalEvent] {
        events.filter { !$0.allDay && calendar.isDate($0.start, inSameDayAs: day) }
            .sorted { $0.start < $1.start }
    }

    public func allDayEvents(overlapping columns: [DayColumn]) -> [CalEvent] {
        guard let first = columns.first?.date, let last = columns.last?.date else { return [] }
        let windowEnd = calendar.date(byAdding: .day, value: 1, to: last)!
        return events.filter { $0.allDay && $0.start < windowEnd && $0.end > first }
    }
}

// MARK: - Overlap layout
// The web's cluster/column algorithm, reduced: events on one day are packed
// into side-by-side columns; overlapping neighbours split the width.

public struct EventLayout: Hashable {
    public let column: Int
    public let columns: Int
}

public func layoutDay(_ events: [CalEvent], calendar: Calendar = .current) -> [String: EventLayout] {
    var out: [String: EventLayout] = [:]
    var cluster: [CalEvent] = []
    var clusterEnd = Date.distantPast

    func flush() {
        guard !cluster.isEmpty else { return }
        var columnEnds: [Date] = []
        var placed: [(CalEvent, Int)] = []
        for e in cluster {
            if let free = columnEnds.firstIndex(where: { $0 <= e.start }) {
                columnEnds[free] = e.end
                placed.append((e, free))
            } else {
                columnEnds.append(e.end)
                placed.append((e, columnEnds.count - 1))
            }
        }
        for (e, col) in placed {
            out[e.id] = EventLayout(column: col, columns: columnEnds.count)
        }
        cluster = []
    }

    for e in events.sorted(by: { $0.start < $1.start }) {
        if e.start >= clusterEnd { flush() }
        cluster.append(e)
        clusterEnd = max(clusterEnd, e.end)
    }
    flush()
    return out
}
