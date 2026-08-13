// ToolbarView — the app bar: range title, chevrons, Today, view switcher.
// The web chrome's parts, in the same order and the same weight.

import SwiftUI

struct KloqToolbarView: View {
    @Bindable var store: CalendarStore

    var body: some View {
        HStack(spacing: 10) {
            Text(title)
                .font(.title3.weight(.semibold))
                .contentTransition(.numericText())
                .accessibilityAddTraits(.isHeader)

            Spacer()

            HStack(spacing: 2) {
                stepButton(-1, symbol: "chevron.left", label: "Previous")
                stepButton(1, symbol: "chevron.right", label: "Next")
            }

            Button("Today") {
                withAnimation(.kloqSnap) { store.goToday() }
            }
            .buttonStyle(.bordered)
            .controlSize(.small)

            Picker("View", selection: $store.view) {
                ForEach(KloqView.allCases) { view in
                    Text(view.rawValue.capitalized).tag(view)
                }
            }
            .pickerStyle(.segmented)
            .frame(maxWidth: 280)
            .labelsHidden()
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .overlay(alignment: .bottom) { Divider() }
    }

    private func stepButton(_ direction: Int, symbol: String, label: String) -> some View {
        Button {
            withAnimation(.kloqSnap) { store.step(direction) }
        } label: {
            Image(systemName: symbol)
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(label)
    }

    private var title: String {
        switch store.view {
        case .day:
            return store.anchor.formatted(.dateTime.weekday(.wide).month(.wide).day())
        case .week:
            let cols = store.columns
            guard let first = cols.first?.date, let last = cols.last?.date else { return "" }
            let sameMonth = store.calendar.isDate(first, equalTo: last, toGranularity: .month)
            let lead = first.formatted(.dateTime.month(.abbreviated).day())
            let tail =
                sameMonth
                ? last.formatted(.dateTime.day())
                : last.formatted(.dateTime.month(.abbreviated).day())
            return "\(lead) – \(tail), \(last.formatted(.dateTime.year()))"
        case .month:
            return store.anchor.formatted(.dateTime.month(.wide).year())
        case .agenda:
            return "Agenda"
        }
    }
}
