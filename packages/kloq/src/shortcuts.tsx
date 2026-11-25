"use client";

/** `@kloq/kloq/shortcuts` — the "?" keyboard shortcuts sheet, as a plugin for `<Kloq plugins>`. */

import { useKloqApp } from "./calendar/app-context";
import { PLUGIN, type KloqPlugin } from "./calendar/plugin";
import { ShortcutsOverlay } from "./calendar/shortcuts-overlay";

function ShortcutsLayer() {
  const { shortcuts, keymap, command } = useKloqApp();
  return (
    <ShortcutsOverlay
      open={shortcuts.open}
      onOpenChange={shortcuts.setOpen}
      keymap={keymap}
      commandPalette={command !== null}
      onCustomize={shortcuts.onCustomize}
    />
  );
}

export const shortcuts: KloqPlugin = {
  name: PLUGIN.shortcuts,
  Overlay: ShortcutsLayer,
};
