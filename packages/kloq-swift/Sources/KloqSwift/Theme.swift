// Theme — kloq's visual tokens translated to SwiftUI.
// The web component derives every event colour from theme tokens
// (tint / bar / ink per palette key); here each palette key maps to the same
// three roles, adaptive to light/dark via the environment's color scheme.

import SwiftUI

public struct EventTint {
    public let base: Color
    /// Title text on the wash, per scheme — the web's `--kloq-event-ink`,
    /// pre-mixed here (Color.mix needs iOS 18; targets are iOS 17/macOS 14).
    let inkLight: Color
    let inkDark: Color

    /// The block's wash — the web `tint` role.
    public func fill(_ scheme: ColorScheme) -> Color {
        base.opacity(scheme == .dark ? 0.28 : 0.16)
    }

    /// The 3pt leading bar and the resize grip — the web `bar` role.
    public var bar: Color { base }

    /// Title text — a darker step of the palette in light, lighter in dark.
    public func ink(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? inkDark : inkLight
    }

    /// Selection ring — the web `ring` role.
    public var ring: Color { base }
}

public extension EventColor {
    var tint: EventTint {
        switch self {
        case .blue:
            EventTint(
                base: Color(red: 0.23, green: 0.51, blue: 0.96),
                inkLight: Color(red: 0.12, green: 0.29, blue: 0.60),
                inkDark: Color(red: 0.66, green: 0.79, blue: 1.0))
        case .violet:
            EventTint(
                base: Color(red: 0.55, green: 0.36, blue: 0.96),
                inkLight: Color(red: 0.33, green: 0.20, blue: 0.62),
                inkDark: Color(red: 0.80, green: 0.71, blue: 1.0))
        case .emerald:
            EventTint(
                base: Color(red: 0.06, green: 0.72, blue: 0.51),
                inkLight: Color(red: 0.02, green: 0.42, blue: 0.30),
                inkDark: Color(red: 0.55, green: 0.91, blue: 0.78))
        case .amber:
            EventTint(
                base: Color(red: 0.96, green: 0.62, blue: 0.04),
                inkLight: Color(red: 0.57, green: 0.36, blue: 0.02),
                inkDark: Color(red: 0.99, green: 0.83, blue: 0.53))
        case .rose:
            EventTint(
                base: Color(red: 0.96, green: 0.25, blue: 0.44),
                inkLight: Color(red: 0.62, green: 0.13, blue: 0.26),
                inkDark: Color(red: 1.0, green: 0.68, blue: 0.76))
        }
    }
}

/// Chrome tokens — the handful of neutrals the grid is drawn in.
/// SwiftUI's semantic colors already adapt to light/dark, so most of the web
/// theme table collapses into these.
public enum KloqChrome {
    public static let hairline = Color.primary.opacity(0.08)
    public static let gutterText = Color.secondary
    public static let pastWash = Color.primary.opacity(0.035)
    public static let offHoursWash = Color.primary.opacity(0.025)
    public static let nowLine = Color.red
    public static let canvas = Color(white: 0, opacity: 0)  // the host's background shows through
}
