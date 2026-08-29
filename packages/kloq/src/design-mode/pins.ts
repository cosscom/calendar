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
    note: "When a dragged edge comes within 4px of another event's edge — any column — a caret appears in the hour gutter at that minute and the snap bends toward the alignment. The grid suggests; other events insist.",
  },
  "keyboard-spring": {
    title: "The keyboard spring",
    note: "⌥-arrow nudges settle on a shorter spring than pointer drags — 180ms, stiffer. A keypress carries no momentum, so the motion doesn't pretend it does.",
  },
  "menu-color-preview": {
    title: "Preview on the real thing",
    note: "Hovering a colour in the context menu repaints the actual block, not a swatch — the same live-DOM discipline the drag engine uses. Leaving the row restores it; clicking commits to the store. You judge the colour where it will live.",
  },
  "menu-origin": {
    title: "Menus grow from the pointer",
    note: "The context menu is anchored to a zero-size rect at the click point, so its transform-origin is exactly where you pressed. It scales out of your cursor instead of fading in from nowhere.",
  },
  "ghost-fields": {
    title: "Chrome on demand",
    note: "Panel fields are plain icon + text rows until you hover or focus them, then they materialise a border. Six bordered boxes make every field look equally important — and an empty placeholder shout as loud as the title.",
  },
  "live-duration": {
    title: "Duration that keeps up",
    note: "Resize an event and the duration readout re-derives per frame alongside the time range. A stale '1h' sitting next to a range that says otherwise reads as broken, so it never gets the chance.",
  },
  "keyboard-scope": {
    title: "Keys you don't own",
    note: "The keyboard layer listens on the document but only acts when the calendar actually has focus — including the case where a click left focus on <body>. An embedded calendar that eats the host page's arrow keys is a bug, not a feature.",
  },
};

/** Stable display order → pin numbers (1-based). */
export const PIN_ORDER = Object.keys(PINS);
