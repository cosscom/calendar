"use client";

/** `@kloq/kloq/timeline` — the resource timeline, as a plugin for `<Kloq plugins>`. Rows come from `<Kloq lanes>`. */

import type { KloqPlugin } from "../calendar/plugin";
import { ResourceGutter } from "./resource-gutter";
import { TimelineApp } from "./timeline-app";
import { TimelineBlock } from "./timeline-block";
import { TimelineHeader } from "./timeline-header";
import { TimelineRow } from "./timeline-row";

export { TimelineGrid, type TimelineGridProps } from "./timeline-grid";
export { ResourceGutter, TimelineBlock, TimelineHeader, TimelineRow };

export const timelineView: KloqPlugin = {
  name: "timeline",
  slots: { ResourceGutter, TimelineHeader, TimelineRow, TimelineBlock },
  view: {
    kind: "timeline",
    render: (c) => (
      <TimelineApp
        lanes={c.timeline.lanes}
        adapter={c.timeline.adapter}
        window={c.timeline.window}
        selectedId={c.selectedId}
        onSelect={c.select}
        registerNode={c.registerNode}
        workingHours={c.workingHours}
        rovingId={c.rovingId}
        onDefaultCalendar={c.onDefaultCalendar}
        authoredZone={c.authoredZone}
        announce={c.announce}
        events={c.timeline.events ?? undefined}
        keymap={c.keymap}
      />
    ),
  },
};
