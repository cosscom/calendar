"use client";

/** `@kloq/kloq/command` — the ⌘K palette, as a plugin for `<Kloq plugins>`, plus the quick-add and move-to inputs. */

import { useCallback } from "react";
import { useKloqApp } from "./calendar/app-context";
import { KloqCommandMenu } from "./calendar/kloq-command";
import { PLUGIN, type KloqPlugin } from "./calendar/plugin";
import { useKloqSettings } from "./calendar/settings-context";

// the ⌘K fields themselves, for hosts that want the surface outside the menu
export { QuickAddInput } from "./calendar/quick-add-input";
export { MoveToInput } from "./calendar/move-to-input";

function CommandOverlay() {
  const app = useKloqApp();
  const { defaultEventMinutes } = useKloqSettings();
  const openShortcuts = app.shortcuts.setOpen;
  const onShortcuts = useCallback(() => openShortcuts(true), [openShortcuts]);
  // the host switched ⌘K off: the key is left alone for its own palette
  if (!app.command) return null;
  return (
    <KloqCommandMenu
      keymap={app.keymap}
      commands={app.command.commands}
      open={app.command.open}
      onOpenChange={app.command.setOpen}
      selectedEvent={app.selected?.source ?? null}
      selectedOccurrence={app.selected?.occurrence ?? null}
      days={app.view.days}
      namesLong={app.view.namesLong}
      viewSetting={app.viewSetting}
      hasView={app.hasView}
      onSwitchView={app.switchView}
      onJumpToDay={app.jumpToDay}
      onToday={app.goToday}
      onQuickCreate={app.quickCreate}
      onReset={app.reset}
      onShortcuts={onShortcuts}
      /* search reads the whole store, not the visible projection */
      events={app.events}
      onStepRange={app.step}
      defaultDurationMin={defaultEventMinutes}
      onSelectEvent={app.revealEvent}
    />
  );
}

/** ⌘K. The host's `commandPalette` prop still switches it off or narrows its commands. */
export const commandPalette: KloqPlugin = {
  name: PLUGIN.command,
  Overlay: CommandOverlay,
};
