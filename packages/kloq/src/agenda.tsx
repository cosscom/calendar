"use client";

/** `@kloq/kloq/agenda` — the schedule (agenda) view, as a plugin for `<Kloq plugins>`. */

import { AgendaView } from "./calendar/agenda-view";
import type { KloqPlugin } from "./calendar/plugin";

export const agendaView: KloqPlugin = {
  name: "agenda",
  view: {
    kind: "agenda",
    render: (c) => (
      <AgendaView
        view={c.view}
        events={c.events}
        selectedId={c.selectedId}
        registerNode={c.registerNode}
        onSelect={c.select}
        onOpenDay={c.jumpToDay}
        viewSetting={c.viewSetting}
        onSwitchView={c.switchView}
        rovingId={c.rovingId}
      />
    ),
  },
};
