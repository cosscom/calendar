"use client";

/**
 * shortcuts-overlay — the "?" sheet. Every shortcut in one Kbd grid,
 * including the ⌥ split: on a move ⌥ duplicates; on create/resize it
 * drops the snap to 5 minutes.
 *
 * The remappable rows carry an `action` id instead of literal keys and
 * resolve through the SAME table the keyboard layer dispatches from
 * (`lib/keymap.ts`) — so a remapped key shows its real binding here, and an
 * unbound action drops out of the sheet instead of advertising a dead key.
 */

import { useMemo } from "react";
import {
  KEY_ACTIONS,
  displayKey,
  resolveKeymap,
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
import { Kbd } from "../ui/kbd";
import { Separator } from "../ui/separator";

interface Row {
  keys?: string[];
  /** resolve the key from the keymap; the row hides while unbound */
  action?: KeyActionId;
  label: string;
}

const actionLabel = (id: KeyActionId): string =>
  KEY_ACTIONS.find((a) => a.id === id)?.label ?? id;

const SECTIONS: { title: string; rows: Row[] }[] = [
  {
    title: "Create & edit",
    rows: [
      { keys: ["drag"], label: "Draw an event on the grid" },
      { action: "create", label: actionLabel("create") },
      { keys: ["dbl-click"], label: "New 30-min event under the cursor" },
      { keys: ["↵"], label: "Open the selected event" },
      { keys: ["⌘", "↵"], label: "Save the open panel" },
      { keys: ["esc"], label: "Close the panel, then clear the selection / cancel a drag" },
      { keys: ["1", "–", "5"], label: "Recolor the selected event" },
      { keys: ["⇧", "⌘", "E"], label: "Export the selected event as .ics" },
    ],
  },
  {
    title: "Select",
    rows: [
      { keys: ["⌘", "drag"], label: "Marquee-select (⇧ adds to the selection)" },
      { keys: ["⌘", "click"], label: "Add / remove one event" },
      { keys: ["⇧", "click"], label: "Extend the selection to this event" },
      { keys: ["⇧", "arrows"], label: "Extend as the arrows walk" },
      { keys: ["⌘", "A"], label: "Select all visible events" },
    ],
  },
  {
    title: "Clipboard",
    rows: [
      { keys: ["⌘", "C"], label: "Copy the selection (.ics + text)" },
      { keys: ["⌘", "X"], label: "Cut the selection" },
      { keys: ["⌘", "V"], label: "Paste at the hovered slot" },
      { keys: ["⌘", "D"], label: "Duplicate in place" },
      { keys: ["⌫"], label: "Delete the selection" },
    ],
  },
  {
    title: "Pointer",
    rows: [
      { keys: ["⌥", "drag"], label: "Move → duplicate (ghost solidifies)" },
      { keys: ["⌥"], label: "Create/resize → 5-minute snap" },
      { keys: ["edges"], label: "Resize — handles overhang the block" },
    ],
  },
  {
    title: "Navigate",
    rows: [
      { keys: ["←", "→"], label: "Previous / next range (nothing selected)" },
      { keys: ["PgUp", "PgDn"], label: "Previous / next range" },
      { action: "prev-period", label: actionLabel("prev-period") },
      { action: "next-period", label: actionLabel("next-period") },
      { action: "today", label: actionLabel("today") },
      { action: "view-day", label: actionLabel("view-day") },
      { action: "view-3days", label: actionLabel("view-3days") },
      { action: "view-week", label: actionLabel("view-week") },
      { action: "view-month", label: actionLabel("view-month") },
      { action: "view-year", label: actionLabel("view-year") },
      { action: "view-agenda", label: actionLabel("view-agenda") },
    ],
  },
  {
    title: "Keyboard",
    rows: [
      { keys: ["↑", "↓", "←", "→"], label: "Walk selection between events" },
      { keys: ["⌥", "arrows"], label: "Nudge the selected event" },
      { keys: ["⌥", "⇧", "↑↓"], label: "Grow / shrink from the end" },
      { keys: ["⌥", "⇧", "⌘", "↑↓"], label: "Grow / shrink from the start" },
      { keys: ["⌘", "Z"], label: "Undo" },
      { keys: ["⇧", "⌘", "Z"], label: "Redo" },
    ],
  },
  {
    title: "App",
    rows: [
      { keys: ["⌘", "K"], label: "Command menu — every action, grouped" },
      { keys: ["⌥", "D"], label: "Design mode" },
      { keys: ["⇧", "⌘", ",", "/", "."], label: "Zoom hours out / in" },
      { keys: ["⇧", "⌘", "0"], label: "Default hour size" },
      { action: "shortcuts", label: "This sheet" },
    ],
  },
  {
    // Not keystrokes — surfaces. They live here because the honest answer to
    // "what's the shortcut for X?" is increasingly "⌘K, then type it", and a
    // shortcuts sheet that doesn't say so is hiding half the product.
    title: "Inside ⌘K",
    rows: [
      { keys: ["⌘", "K"], label: "Quick add — write “lunch tomorrow 1pm”" },
      { keys: ["⌘", "K"], label: "Search every event, not just this week" },
      { keys: ["⌘", "K"], label: "Go to date… · Go to today · Jump to a day" },
      { keys: ["⌘", "K"], label: "Set theme… · light / dark / system" },
      { keys: ["esc"], label: "Step back out of a ⌘K picker" },
    ],
  },
];

export interface ShortcutsOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Host keymap overrides — what makes the sheet show REAL bindings. */
  keymap?: Keymap;
  /**
   * "Customize…" was pressed. Omit and the button isn't rendered — the
   * package owns no keybind editor, so a button with nothing behind it
   * would be a lie (the `onAddAccount` rule).
   */
  onCustomize?: () => void;
}

export function ShortcutsOverlay({
  open,
  onOpenChange,
  keymap,
  onCustomize,
}: ShortcutsOverlayProps) {
  const resolved = useMemo(() => resolveKeymap(keymap), [keymap]);
  const keysOf = (row: Row): string[] | null => {
    if (row.keys) return row.keys;
    const binding = row.action ? resolved.byAction[row.action] : null;
    return binding ? [displayKey(binding)] : null;
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          {SECTIONS.map((section, i) => (
            <div key={section.title} className="flex flex-col gap-2">
              {i > 0 ? <Separator className="mb-1" /> : null}
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {section.title}
              </div>
              {section.rows.map((row) => {
                const keys = keysOf(row);
                if (!keys) return null; // unbound — no dead keys advertised
                return (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="text-foreground/90">{row.label}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {keys.map((k, j) => (
                        <Kbd key={j}>{k}</Kbd>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </DialogPanel>
        {onCustomize ? (
          <DialogFooter variant="bare">
            <Button variant="outline" size="sm" onClick={onCustomize}>
              Customize shortcuts…
            </Button>
          </DialogFooter>
        ) : null}
      </DialogPopup>
    </Dialog>
  );
}
