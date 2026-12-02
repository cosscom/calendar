"use client";

/**
 * context-menu-shared — what the day-grid menu and the timeline menu have in
 * common: the event item list, the colour swatch row, view metadata, and the
 * helpers that find, pop in and recolour a rendered block.
 */

import {
  CalendarArrowDown,
  Clipboard,
  CopyPlus,
  Pencil,
  Scissors,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type React from "react";
import { EVENT_COLOR_KEYS, EVENT_COLORS } from "../lib/event-palette";
import type { EventColor, PlacedEvent } from "../lib/calendar-types";
import { toICS } from "../lib/ics";
import type { PlacedOccurrence } from "../lib/projection";
import { applyPlan, deleteOccurrence } from "../lib/recurrence";
import {
  EASE_OUT,
  KEYBOARD_SPRING,
  KEYBOARD_SPRING_MS,
  ms,
  prefersReducedMotion,
} from "../lib/springs";
import {
  ContextMenuGroup,
  ContextMenuGroupLabel,
  ContextMenuItem,
  ContextMenuSeparator,
} from "../ui/context-menu";
import { KbdKeys } from "./kbd-keys";
import { SwatchDot } from "./swatch-dot";
import { useKloqSettings } from "./settings-context";
import { useKloqStore } from "./store-context";
import { useRecurrenceScope } from "./recurrence-scope-context";
import { useKloqSelection } from "./use-selection";

// mirrors --overlay-exit
const OVERLAY_EXIT_MS = 100;

/** The popup's own enter/exit comes from the primitive; this is only its width. */
export const POPUP_MOTION = "min-w-52";

export const findNode = (host: HTMLElement | null, id: string) =>
  host?.querySelector<HTMLElement>(`[data-cal-event="${CSS.escape(id)}"]`) ??
  null;

export function popIn(host: HTMLElement | null, id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const node = findNode(host, id);
      if (!node || prefersReducedMotion()) return;
      node.animate(
        [
          { opacity: 0, transform: "scale(0.92)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING },
      );
    }),
  );
}

/** Swap one palette's classes for another on a live block, returning the undo. */
export function paintColor(
  node: HTMLElement,
  from: EventColor,
  to: EventColor,
): () => void {
  if (from === to) return () => {};
  const f = EVENT_COLORS[from];
  const t = EVENT_COLORS[to];
  const undos: (() => void)[] = [];
  const swap = (el: HTMLElement, a: string, b: string) => {
    const remove = a.split(" ").filter((c) => c && el.classList.contains(c));
    if (!remove.length) return;
    const add = b.split(" ").filter(Boolean);
    el.classList.remove(...remove);
    el.classList.add(...add);
    undos.push(() => {
      el.classList.remove(...add);
      el.classList.add(...remove);
    });
  };
  swap(node, f.tint, t.tint);
  swap(node, f.text, t.text);
  swap(node, f.ring, t.ring);
  node.querySelectorAll<HTMLElement>("span").forEach((el) =>
    swap(el, f.bar, t.bar),
  );
  return () => {
    for (const undo of undos) undo();
  };
}

export function Hint({ keys }: { keys: readonly string[] }) {
  return <KbdKeys keys={keys} className="ms-auto ps-4" />;
}

export interface EventMenuItemsProps {
  event: PlacedEvent;
  /** Whether this is the selected event (the 1–5 colour hint only applies then). */
  selected: boolean;
  /** The element the event blocks render in; colour previews paint the live block. */
  host: React.RefObject<HTMLElement | null>;
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  close: () => void;
  /** Duplicate this one event: the only step that differs per host geometry. */
  onDuplicate: () => void;
  duplicateHint?: readonly string[];
}

/**
 * Everything an event's context menu offers, for one event or for the selection
 * it belongs to. Render inside a `ContextMenuPopup`.
 */
export function EventMenuItems({
  event,
  selected,
  host,
  onSelect,
  close,
  onDuplicate,
  duplicateHint,
}: EventMenuItemsProps) {
  const store = useKloqStore();
  const g = useKloqSettings();
  const selection = useKloqSelection();
  const askScope = useRecurrenceScope();
  const restore = useRef<(() => void) | null>(null);
  const [active, setActive] = useState<EventColor>(event.color);
  const [forId, setForId] = useState(event.id);
  if (forId !== event.id) {
    setForId(event.id);
    setActive(event.color);
  }

  // bulk only when the right-clicked block is part of the selection
  const bulk =
    selection && selection.count > 1 && selection.has(event.id) ? selection : null;
  const n = bulk?.count ?? 0;
  // duplicate, cut and delete act on the store events the selection resolves to, minus the
  // read-only ones; an occurrence of a series is not one of those. The labels count what will change.
  const resolved = bulk ? bulk.selectedEvents() : [];
  const locked = resolved.filter((e) => e.readOnly === true).length;
  const editable = resolved.length - locked;
  const repeating = n - resolved.length;
  const skippedLocked = locked ? g.t.n("menu_skipped_read_only", locked) : "";
  const skippedRepeating = repeating ? g.t.n("menu_skipped_repeating", repeating) : "";
  const skipped =
    skippedLocked && skippedRepeating
      ? g.t("menu_skipped_both", { readOnly: skippedLocked, repeating: skippedRepeating })
      : skippedLocked || skippedRepeating;
  const readOnly = bulk ? editable === 0 : event.readOnly === true;

  const clearPreview = () => {
    restore.current?.();
    restore.current = null;
  };
  useEffect(
    () => () => {
      restore.current?.();
      restore.current = null;
    },
    [],
  );

  const preview = (color: EventColor) => {
    setActive(color);
    clearPreview();
    const node = findNode(host.current, event.id);
    if (node) restore.current = paintColor(node, event.color, color);
  };

  const commitColor = (color: EventColor) => {
    if (readOnly) return close();
    // keep the painted classes: the re-render owns className from here
    restore.current = null;
    if (bulk) bulk.recolor(color);
    else if (color !== event.color) store.update(event.source.id, { color });
    close();
  };

  const duplicate = () => {
    if (!bulk) return onDuplicate();
    bulk.duplicate();
    close();
  };

  // the selection if we're in it, else the right-clicked block
  const targets = bulk ? undefined : [event.id];
  const copy = () => {
    selection?.copy(targets);
    close();
  };
  const cut = () => {
    selection?.cut(targets);
    close();
  };

  const remove = () => {
    if (readOnly) return close();
    if (bulk) {
      bulk.remove();
      close();
      return;
    }
    const node = findNode(host.current, event.id);
    const drop = () => {
      if (selected) onSelect?.(null);
      store.remove(event.source.id);
    };

    // a recurring instance asks the scope question first; that dialog outlives this menu
    const occurrence = (event as Partial<PlacedOccurrence>).occurrence;
    if (occurrence && askScope) {
      const master = event.source;
      close();
      void askScope({ action: "delete", event: master, occurrence }).then((scope) => {
        if (!scope) return;
        if (selected) onSelect?.(null);
        applyPlan(store, deleteOccurrence(master, occurrence, scope));
      });
      return;
    }

    if (!node || prefersReducedMotion()) {
      drop();
      return;
    }
    // removal must land whether the fade finishes or is cancelled
    const animation = node.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "scale(0.96)" },
      ],
      { duration: ms(OVERLAY_EXIT_MS), easing: EASE_OUT, fill: "forwards" },
    );
    let dropped = false;
    const commitDrop = () => {
      if (dropped) return;
      dropped = true;
      drop();
    };
    animation.finished.then(commitDrop, commitDrop);
  };

  const duplicateItem = g.creatable ? (
    <ContextMenuItem onClick={duplicate} disabled={bulk ? editable === 0 : false}>
      <CopyPlus />
      {bulk ? g.t.n("menu_duplicate_many", editable) : g.t("menu_duplicate")}
      {bulk ? (
        <Hint keys={["⌘", "D"]} />
      ) : duplicateHint ? (
        <Hint keys={duplicateHint} />
      ) : null}
    </ContextMenuItem>
  ) : null;

  return (
    <>
      {bulk ? (
        <ContextMenuGroup>
          <ContextMenuGroupLabel>
            {skipped
              ? g.t("menu_selected_skipping", { selected: g.t.n("announce_selected", n), skipped })
              : g.t.n("announce_selected", n)}
          </ContextMenuGroupLabel>
          {duplicateItem}
        </ContextMenuGroup>
      ) : (
        <>
          <ContextMenuItem onClick={() => onSelect?.(event.id)} disabled={!onSelect}>
            <Pencil />
            {g.t("menu_edit")}
          </ContextMenuItem>
          {duplicateItem}
        </>
      )}

      <ContextMenuSeparator />

      <ContextMenuItem onClick={copy} disabled={!selection}>
        <Clipboard />
        {bulk ? g.t.n("menu_copy_many", n) : g.t("menu_copy")}
        <Hint keys={["⌘", "C"]} />
      </ContextMenuItem>
      <ContextMenuItem onClick={cut} disabled={!selection || readOnly}>
        <Scissors />
        {bulk ? g.t.n("menu_cut_many", editable) : g.t("menu_cut")}
        <Hint keys={["⌘", "X"]} />
      </ContextMenuItem>

      <ContextMenuSeparator />

      {/* one menuitem: interactive descendants inside a menuitem are invalid ARIA */}
      <ContextMenuItem
        className="gap-3"
        aria-label={g.t("menu_event_color", { color: g.t(`color_${active}`) })}
        disabled={readOnly}
        onClick={() => commitColor(active)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            clearPreview();
            setActive(event.color);
            return;
          }
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          e.stopPropagation();
          const i = EVENT_COLOR_KEYS.indexOf(active);
          preview(
            EVENT_COLOR_KEYS[
              (i + (e.key === "ArrowRight" ? 1 : EVENT_COLOR_KEYS.length - 1)) %
                EVENT_COLOR_KEYS.length
            ],
          );
        }}
        onMouseLeave={() => {
          clearPreview();
          setActive(event.color);
        }}
      >
        <span aria-hidden className="-mx-1 flex items-center">
          {EVENT_COLOR_KEYS.map((key) => (
            <span
              key={key}
              data-color-swatch={key}
              onMouseEnter={() => preview(key)}
              onClick={(e) => {
                e.stopPropagation();
                commitColor(key);
              }}
              className="group/swatch grid size-6 cursor-pointer place-items-center"
            >
              <SwatchDot color={key} on={active === key} surface="popover" />
            </span>
          ))}
        </span>
        {selected ? <Hint keys={["1", "–", "5"]} /> : null}
      </ContextMenuItem>

      {bulk ? null : (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem
            onClick={() => {
              void navigator.clipboard?.writeText(toICS(event)).catch(() => {});
            }}
          >
            <CalendarArrowDown />
            {g.t("menu_copy_ics")}
          </ContextMenuItem>
        </>
      )}

      <ContextMenuSeparator />

      <ContextMenuItem variant="destructive" onClick={remove} disabled={readOnly}>
        <Trash2 />
        {bulk ? g.t.n("menu_delete_many", editable) : g.t("menu_delete")}
        <Hint keys={["⌫"]} />
      </ContextMenuItem>
    </>
  );
}
