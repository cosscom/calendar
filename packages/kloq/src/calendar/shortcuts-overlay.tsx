"use client";

/**
 * shortcuts-overlay — the "?" sheet. Remappable rows carry an `action` id and
 * resolve through `lib/keymap.ts`, so remapped keys show their real binding.
 */

import { useMemo } from "react";
import type { KloqMessageKey } from "../lib/i18n";
import {
  displayKey,
  keyActionLabel,
  keyGroupLabel,
  resolveKeymap,
  type KeyActionGroup,
  type KeyActionId,
  type Keymap,
} from "../lib/keymap";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Separator } from "../ui/separator";
import { KbdKeys } from "./kbd-keys";
import { SectionLabel } from "./panel-rows";
import { useKloqSettings } from "./settings-context";
import { useReturnFocus } from "./use-return-focus";

interface Row {
  keys?: string[];
  /** Resolved from the keymap; the row hides while unbound. */
  action?: KeyActionId;
  /** Omitted, an action row prints the action's own name. */
  label?: Extract<KloqMessageKey, `shortcuts_row_${string}`>;
}

/** Headed by one of the keymap's groups, or by a title of the sheet's own. */
type Section = { rows: Row[] } & (
  | { group: KeyActionGroup; title?: undefined }
  | { title: Extract<KloqMessageKey, `shortcuts_section_${string}`>; group?: undefined }
);

const SECTIONS: Section[] = [
  {
    group: "Create & edit",
    rows: [
      { keys: ["drag"], label: "shortcuts_row_draw" },
      { action: "create" },
      { keys: ["dbl-click"], label: "shortcuts_row_create_under_cursor" },
      { keys: ["↵"], label: "shortcuts_row_open" },
      { keys: ["⌘", "↵"], label: "shortcuts_row_save" },
      { keys: ["esc"], label: "shortcuts_row_escape" },
      { keys: ["1", "–", "5"], label: "shortcuts_row_recolor" },
      { keys: ["⇧", "⌘", "E"], label: "shortcuts_row_export" },
    ],
  },
  {
    title: "shortcuts_section_select",
    rows: [
      { keys: ["⌘", "drag"], label: "shortcuts_row_marquee" },
      { keys: ["⌘", "click"], label: "shortcuts_row_toggle_single" },
      { keys: ["⇧", "click"], label: "shortcuts_row_extend_to" },
      { keys: ["⇧", "arrows"], label: "shortcuts_row_extend_walk" },
      { keys: ["⌘", "A"], label: "shortcuts_row_select_all" },
    ],
  },
  {
    title: "shortcuts_section_clipboard",
    rows: [
      { keys: ["⌘", "C"], label: "shortcuts_row_copy" },
      { keys: ["⌘", "X"], label: "shortcuts_row_cut" },
      { keys: ["⌘", "V"], label: "shortcuts_row_paste" },
      { keys: ["⌘", "D"], label: "shortcuts_row_duplicate" },
      { keys: ["⌫"], label: "shortcuts_row_delete" },
    ],
  },
  {
    title: "shortcuts_section_pointer",
    rows: [
      { keys: ["⌥", "drag"], label: "shortcuts_row_drag_duplicate" },
      { keys: ["⌥"], label: "shortcuts_row_fine_snap" },
      { keys: ["edges"], label: "shortcuts_row_resize" },
    ],
  },
  {
    group: "Navigate",
    rows: [
      { keys: ["←", "→"], label: "shortcuts_row_step_unselected" },
      { keys: ["PgUp", "PgDn"], label: "shortcuts_row_step" },
      { action: "prev-period" },
      { action: "next-period" },
      { action: "today" },
      { action: "view-day" },
      { action: "view-3days" },
      { action: "view-week" },
      { action: "view-month" },
      { action: "view-year" },
      { action: "view-agenda" },
    ],
  },
  {
    title: "shortcuts_section_keyboard",
    rows: [
      { keys: ["↑", "↓", "←", "→"], label: "shortcuts_row_walk" },
      { keys: ["⌥", "arrows"], label: "shortcuts_row_nudge" },
      { keys: ["⌥", "⇧", "↑↓"], label: "shortcuts_row_resize_end" },
      { keys: ["⌥", "⇧", "⌘", "↑↓"], label: "shortcuts_row_resize_start" },
      { keys: ["⌘", "Z"], label: "shortcuts_row_undo" },
      { keys: ["⇧", "⌘", "Z"], label: "shortcuts_row_redo" },
    ],
  },
  {
    group: "App",
    rows: [
      { keys: ["⌘", "K"], label: "shortcuts_row_command_menu" },
      { keys: ["⌥", "D"], label: "shortcuts_row_design_mode" },
      { keys: ["⇧", "⌘", ",", "/", "."], label: "shortcuts_row_zoom" },
      { keys: ["⇧", "⌘", "0"], label: "shortcuts_row_zoom_reset" },
      { action: "shortcuts", label: "shortcuts_row_this_sheet" },
    ],
  },
  {
    title: "shortcuts_section_command",
    rows: [
      { keys: ["⌘", "K"], label: "shortcuts_row_quick_add" },
      { keys: ["⌘", "K"], label: "shortcuts_row_search" },
      { keys: ["⌘", "K"], label: "shortcuts_row_go_to" },
      { keys: ["⌘", "K"], label: "shortcuts_row_theme" },
      { keys: ["esc"], label: "shortcuts_row_step_back" },
    ],
  },
];

interface ShortcutsOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Host keymap overrides. */
  keymap?: Keymap;
  /** `false` drops the ⌘K rows — nothing advertised that can't fire. */
  commandPalette?: boolean;
  /** "Customize…" was pressed. Omit and the button isn't rendered. */
  onCustomize?: () => void;
}

const isCmdK = (row: Row) => row.keys?.[0] === "⌘" && row.keys?.[1] === "K";

export function ShortcutsOverlay({
  open,
  onOpenChange,
  keymap,
  commandPalette = true,
  onCustomize,
}: ShortcutsOverlayProps) {
  const g = useKloqSettings();
  const resolved = useMemo(() => resolveKeymap(keymap), [keymap]);
  const sections = commandPalette
    ? SECTIONS
    : SECTIONS.filter((s) => s.title !== "shortcuts_section_command").map((s) => ({
        ...s,
        rows: s.rows.filter((r) => !isCmdK(r)),
      }));
  const keysOf = (row: Row): string[] | null => {
    if (row.keys) return row.keys;
    const binding = row.action ? resolved.byAction[row.action] : null;
    return binding ? [displayKey(binding, g.t)] : null;
  };
  const labelOf = (row: Row): string =>
    row.label ? g.t(row.label) : row.action ? keyActionLabel(row.action, g.t) : "";
  const finalFocus = useReturnFocus(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md" finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{g.t("shortcuts_title")}</DialogTitle>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          {sections.map((section, i) => (
            <div key={section.group ?? section.title} className="flex flex-col gap-2">
              {i > 0 ? <Separator className="mb-1" /> : null}
              <SectionLabel>
                {section.group ? keyGroupLabel(section.group, g.t) : g.t(section.title)}
              </SectionLabel>
              {section.rows.map((row) => {
                const keys = keysOf(row);
                if (!keys) return null; // unbound — no dead keys advertised
                return (
                  <div
                    key={row.label ?? row.action}
                    className="flex items-center justify-between gap-4 text-sm"
                  >
                    <span>{labelOf(row)}</span>
                    <KbdKeys keys={keys} />
                  </div>
                );
              })}
            </div>
          ))}
        </DialogPanel>
        {onCustomize ? (
          <DialogFooter variant="bare">
            <Button variant="outline" size="sm" onClick={onCustomize}>
              {g.t("shortcuts_customize")}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogPopup>
    </Dialog>
  );
}
