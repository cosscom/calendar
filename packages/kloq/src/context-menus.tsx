"use client";

/** `@kloq/kloq/context-menus` — right-click menus on events and empty slots, as a plugin for `<Kloq plugins>`. */

import { CalendarMenuHost } from "./calendar/event-context-menu";
import type { KloqPlugin } from "./calendar/plugin";

export { CalendarMenuHost };

export const contextMenus: KloqPlugin = {
  name: "context-menus",
  slots: { MenuHost: CalendarMenuHost },
};
