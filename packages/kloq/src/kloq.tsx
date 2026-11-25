"use client";

/**
 * The whole calendar: the core with every optional piece mounted. This is what
 * `import { Kloq } from "@kloq/kloq"` gives you; `@kloq/kloq/core` is the same component
 * with nothing mounted.
 */

import { useMemo } from "react";
import { agendaView } from "./agenda";
import { CalendarApp, type KloqProps } from "./calendar/calendar-app";
import { KloqNav, KloqReset, KloqToolbar } from "./calendar/chrome";
import { cossParts } from "./calendar/coss-parts";
import type { KloqPlugin } from "./calendar/plugin";
import { CORE_COMPONENTS, type KloqComponents } from "./calendar/slots";
import { commandPalette } from "./command";
import { contextMenus } from "./context-menus";
import { designMode } from "./design-mode";
import { eventPanel } from "./event-panel";
import { monthView } from "./month";
import { recurrenceScope } from "./recurrence";
import { shortcuts } from "./shortcuts";
import { timelineView } from "./timeline";
import { yearView } from "./year";

/** Every optional piece, in mount order: providers nest first-outermost, overlays render in this order. */
export const ALL_PLUGINS: readonly KloqPlugin[] = [
  designMode,
  recurrenceScope,
  cossParts,
  monthView,
  yearView,
  agendaView,
  timelineView,
  eventPanel,
  contextMenus,
  commandPalette,
  shortcuts,
];

/** The component every slot renders by default with all pieces mounted — wrap one instead of replacing it. */
export const DEFAULT_COMPONENTS = Object.assign(
  { ...CORE_COMPONENTS },
  ...ALL_PLUGINS.map((plugin) => plugin.slots),
) as KloqComponents;

/** `plugins` adds to the full set; a plugin with a built-in's name replaces that built-in. */
export function Kloq({ plugins, ...props }: KloqProps = {}) {
  const all = useMemo(() => (plugins ? [...ALL_PLUGINS, ...plugins] : ALL_PLUGINS), [plugins]);
  return <CalendarApp {...props} plugins={all} />;
}

Kloq.Toolbar = KloqToolbar;
Kloq.Nav = KloqNav;
Kloq.Reset = KloqReset;
