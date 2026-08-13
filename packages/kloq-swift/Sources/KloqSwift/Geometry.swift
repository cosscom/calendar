// Geometry — the px↔time scale, mirroring kloq's KloqSettings.
// One source of truth for hour height, the visible day window, and snapping;
// every view and every gesture reads the same numbers, which is the invariant
// that keeps a drag's ghost aligned with where the drop will land.

import Foundation
import SwiftUI

public struct KloqGeometry: Equatable, Sendable {
    /// Points per hour.
    public var hourHeight: CGFloat = 48
    /// First visible hour (inclusive).
    public var dayStartHour: Int = 0
    /// Last visible hour (exclusive) — 24 shows the whole day.
    public var dayEndHour: Int = 24
    /// Drag/create snap, in minutes.
    public var snapMinutes: Int = 15
    /// Shortest event a resize may leave behind.
    public var minEventMinutes: Int = 15

    public init() {}

    public var dayStartMinutes: Int { dayStartHour * 60 }
    public var dayEndMinutes: Int { dayEndHour * 60 }
    public var canvasHeight: CGFloat {
        CGFloat(dayEndMinutes - dayStartMinutes) / 60 * hourHeight
    }

    public func y(forMinutes minutes: Int) -> CGFloat {
        CGFloat(minutes - dayStartMinutes) / 60 * hourHeight
    }

    public func minutes(forY y: CGFloat) -> Int {
        Int((y / hourHeight * 60).rounded()) + dayStartMinutes
    }

    public func snapped(_ minutes: Int) -> Int {
        let s = max(1, snapMinutes)
        return Int((Double(minutes) / Double(s)).rounded()) * s
    }

    public func clamped(_ minutes: Int) -> Int {
        min(dayEndMinutes, max(dayStartMinutes, minutes))
    }
}

// MARK: - Springs

/// The house physics. The web engine integrates a damped spring with
/// stiffness 170 / damping 26; SwiftUI's interpolating spring with the same
/// constants settles with the same character.
public extension Animation {
    static let kloqSettle = Animation.interpolatingSpring(stiffness: 170, damping: 26)
    /// The keyboard-nudge/entrance spring — snappier, no overshoot to speak of.
    static let kloqSnap = Animation.spring(response: 0.28, dampingFraction: 0.86)
}

// MARK: - Day math

public struct DayColumn: Identifiable, Hashable {
    public let id: Int
    public let date: Date
    public let isToday: Bool
}

public func weekColumns(
    anchor: Date,
    dayCount: Int = 7,
    calendar: Calendar = .current
) -> [DayColumn] {
    let start: Date =
        dayCount >= 7
        ? (calendar.dateInterval(of: .weekOfYear, for: anchor)?.start ?? anchor)
        : calendar.startOfDay(for: anchor)
    let today = calendar.startOfDay(for: .now)
    return (0..<dayCount).map { i in
        let date = calendar.date(byAdding: .day, value: i, to: start)!
        return DayColumn(id: i, date: date, isToday: calendar.startOfDay(for: date) == today)
    }
}

public func minutesIntoDay(_ date: Date, calendar: Calendar = .current) -> Int {
    let c = calendar.dateComponents([.hour, .minute], from: date)
    return (c.hour ?? 0) * 60 + (c.minute ?? 0)
}
