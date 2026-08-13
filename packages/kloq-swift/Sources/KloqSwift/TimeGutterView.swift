// TimeGutterView — the hour axis. Labels sit AT their hour line (translated
// to centre on it), and the first visible hour is skipped exactly as the web
// gutter skips it: a centred label at y=0 would be clipped in half.

import SwiftUI

struct TimeGutterView: View {
    static let width: CGFloat = 56

    let geometry: KloqGeometry

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.clear
            ForEach((geometry.dayStartHour + 1)..<geometry.dayEndHour, id: \.self) { hour in
                Text(label(hour))
                    .font(.caption2.weight(.medium))
                    .monospacedDigit()
                    .foregroundStyle(KloqChrome.gutterText)
                    .padding(.trailing, 10)
                    .offset(y: geometry.y(forMinutes: hour * 60) - 7)
            }
        }
        .frame(width: Self.width, height: geometry.canvasHeight)
        .accessibilityHidden(true)
    }

    private func label(_ hour: Int) -> String {
        let h = hour % 12 == 0 ? 12 : hour % 12
        return "\(h) \(hour < 12 ? "AM" : "PM")"
    }
}
