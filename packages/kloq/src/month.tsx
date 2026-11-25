"use client";

/** `@kloq/kloq/month` — the month view, as a plugin for `<Kloq plugins>`. */

import { MonthView } from "./calendar/month-view";
import type { KloqPlugin } from "./calendar/plugin";

export const monthView: KloqPlugin = {
  name: "month",
  view: {
    kind: "month",
    render: (c) => (
      <MonthView
        view={c.view}
        compact={c.narrow}
        events={c.events}
        selectedId={c.selectedId}
        registerNode={c.registerNode}
        onSelect={c.select}
        onOpenDay={c.jumpToDay}
        viewSetting={c.viewSetting}
        onSwitchView={c.switchView}
        rovingId={c.rovingId}
        onMoveByDays={c.moveByDays}
      />
    ),
  },
};
