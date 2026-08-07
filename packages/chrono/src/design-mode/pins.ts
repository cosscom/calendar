/**
 * Authored annotation pins for design mode.
 *
 * The calendar marks elements with `data-craft="<pin-id>"` (and optionally
 * `data-craft-label`); the overlay finds them and renders these notes beside
 * them. Ids present here but absent from the DOM are simply skipped.
 */

export interface PinNote {
  title: string;
  note: string;
}

export const PINS: Record<string, PinNote> = {
  "intent-threshold": {
    title: "4px of intent",
    note: "Nothing exists until the pointer travels 4px. A click is a click — a stray tap on empty grid never spawns a phantom event.",
  },
  "snap-ease": {
    title: "Visible magnetism",
    note: "The block eases into each 15-minute snap instead of teleporting. You can watch the magnet pull — hold ⌥ for 5-minute steps.",
  },
  weld: {
    title: "The weld",
    note: "The exact point you grabbed stays under the pointer for the entire drag. If the cursor ever drifts off the edge it picked up, the whole illusion dies — so it never does.",
  },
  ghost: {
    title: "Origin ghost",
    note: "The event's original slot stays behind at 40% opacity while you drag. You always know where it came from — and where Escape will send it back.",
  },
  "edge-scroll": {
    title: "Ramped auto-scroll",
    note: "Near the edge, the grid scrolls with velocity ramped by pointer proximity — not a binary on/off grab. The calendar never snatches the page away from you.",
  },
  "allday-promote": {
    title: "Mid-gesture promotion",
    note: "Drag a timed draft across a day boundary and it morphs up into the all-day lane without releasing — the FLIP transform composes over the live weld, so the pointer never lets go.",
  },
  "resize-handle": {
    title: "Forgiving handles",
    note: "The resize hit zone is 8px tall and extends past the block's edge — the target is bigger than the pixels you see. Fitts's law, honored quietly.",
  },
  "optimistic-revert": {
    title: "Failure has physics",
    note: "Commits are optimistic; when the server rejects one, the event doesn't snap back — it springs back the way Escape does. The same physics that placed it un-places it.",
  },
  "align-guides": {
    title: "Magnetic alignment",
    note: "When a dragged edge comes within 4px of another event's edge — any column — a hairline flashes across the grid and the snap bends toward the alignment. The grid suggests; other events insist.",
  },
  "keyboard-spring": {
    title: "The keyboard spring",
    note: "⌥-arrow nudges settle on a shorter spring than pointer drags — 180ms, stiffer. A keypress carries no momentum, so the motion doesn't pretend it does.",
  },
};

/** Stable display order → pin numbers (1-based). */
export const PIN_ORDER = Object.keys(PINS);
