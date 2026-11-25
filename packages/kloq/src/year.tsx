"use client";

/** `@kloq/kloq/year` — the year view, as a plugin for `<Kloq plugins>`. */

import type { KloqPlugin } from "./calendar/plugin";
import { YearView } from "./calendar/year-view";

export { YearView, type YearViewProps } from "./calendar/year-view";

export const yearView: KloqPlugin = {
  name: "year",
  view: {
    kind: "year",
    render: (c) => (
      <YearView
        view={c.view}
        weekStartsOn={c.weekStartsOn}
        density={c.density}
        onOpenDay={c.jumpToDay}
        onOpenMonth={c.openMonth}
      />
    ),
  },
};
