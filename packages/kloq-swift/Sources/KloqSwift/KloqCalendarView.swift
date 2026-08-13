// KloqCalendarView — the public root: toolbar + the active view, with the
// keyboard surface the web version treats as first-class (arrows step the
// range, T = today, 1/2/3/4 switch views, Delete removes the selection).

import SwiftUI

public struct KloqCalendarView: View {
    @State private var store: CalendarStore
    @FocusState private var focused: Bool

    public init(events: [CalEvent]? = nil) {
        _store = State(initialValue: CalendarStore(events: events))
    }

    public var body: some View {
        VStack(spacing: 0) {
            KloqToolbarView(store: store)
            switch store.view {
            case .day, .week:
                WeekGridView(store: store)
            case .month:
                MonthView(store: store)
            case .agenda:
                AgendaView(store: store)
            }
        }
        .background(.background)
        #if os(macOS)
            .onDeleteCommand {
                if let id = store.selectedID {
                    withAnimation(.kloqSnap) { store.remove(id) }
                }
            }
        #endif
        .focusable()
        .focusEffectDisabled()
        // .focusable() alone never RECEIVES focus — without this the whole
        // keyboard surface below is dead until the user happens to Tab here
        .focused($focused)
        .onAppear { focused = true }
        .onKeyPress(.leftArrow) { withAnimation(.kloqSnap) { store.step(-1) }; return .handled }
        .onKeyPress(.rightArrow) { withAnimation(.kloqSnap) { store.step(1) }; return .handled }
        .onKeyPress(KeyEquivalent("t")) { withAnimation(.kloqSnap) { store.goToday() }; return .handled }
        .onKeyPress(KeyEquivalent("1")) { store.view = .day; return .handled }
        .onKeyPress(KeyEquivalent("2")) { store.view = .week; return .handled }
        .onKeyPress(KeyEquivalent("3")) { store.view = .month; return .handled }
        .onKeyPress(KeyEquivalent("4")) { store.view = .agenda; return .handled }
        .onKeyPress(.escape) { store.selectedID = nil; return .handled }
    }
}

#Preview {
    KloqCalendarView()
        .frame(minWidth: 900, minHeight: 640)
}
