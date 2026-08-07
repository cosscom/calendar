/**
 * keyboard-scope — who owns a keystroke.
 *
 * `<Chrono />` is a component someone drops into *their* page. A window-level
 * `keydown` listener that `preventDefault()`s arrows is fine for an app and
 * hostile for a component: it breaks arrow navigation in every listbox, menu
 * and tab list on the host page. These predicates are the guard rail — pure,
 * DOM-shaped-but-not-DOM-bound so they can be unit tested in the node suite.
 */

/**
 * Elements that own their own keyboard model. A keystroke landing on (or
 * inside) one of these belongs to that widget, not to the calendar.
 *
 * Deliberately *not* in this list: `[role="radiogroup"]`/`[role="radio"]`
 * (the event panel's color swatches — 1–5 must keep working while a swatch
 * has focus), `[role="button"]` (every event block is one), and
 * `[role="dialog"]` (the event panel is a dialog whose inputs are already
 * covered by the `input`/`textarea` entries). Widening past this point starts
 * disabling the calendar's own keyboard layer.
 */
export const TEXT_ENTRY_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

const WIDGET_ROLES = [
  // text entry expressed via ARIA rather than a real input
  "textbox",
  "searchbox",
  "spinbutton",
  // composite widgets that consume arrows / typeahead themselves
  "combobox",
  "listbox",
  "option",
  "menu",
  "menubar",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "grid",
  "gridcell",
  "treegrid",
  "tree",
  "treeitem",
  "tablist",
  "tab",
  "slider",
  // an author explicitly claiming all keys
  "application",
] as const;

export const INTERACTIVE_WIDGET_SELECTOR = [
  TEXT_ENTRY_SELECTOR,
  ...WIDGET_ROLES.map((r) => `[role="${r}"]`),
].join(", ");

/** Anything with `closest()` — a real Element, or a test double. */
interface ClosestLike {
  closest(selector: string): unknown;
}

function asClosestLike(target: unknown): ClosestLike | null {
  // duck-typed rather than `instanceof HTMLElement`: the predicate has to be
  // callable from the node test suite, where HTMLElement doesn't exist.
  return typeof target === "object" &&
    target !== null &&
    typeof (target as ClosestLike).closest === "function"
    ? (target as ClosestLike)
    : null;
}

/**
 * True when `target` sits inside something that owns the keyboard: a text
 * field, or another interactive widget (the host page's menu, listbox, tab
 * list, …). Used to stand down rather than swallow the key.
 */
export function isTypingTarget(target: unknown): boolean {
  const el = asClosestLike(target);
  return el !== null && el.closest(INTERACTIVE_WIDGET_SELECTOR) !== null;
}

/** Event-shaped convenience wrapper; IME composition counts as typing. */
export function isTypingEvent(e: {
  isComposing?: boolean;
  target: unknown;
}): boolean {
  return e.isComposing === true || isTypingTarget(e.target);
}

interface ContainsLike {
  contains(other: unknown): boolean;
}

/**
 * Where focus sits relative to the component root.
 *
 * - `inside`   — something in the calendar has focus; the keys are ours.
 * - `outside`  — focus is on another widget on the host page; hands off.
 * - `unowned`  — nothing is focused (`document.body` / `null`). This is the
 *   interesting one: it is both "the page just loaded and nobody has clicked
 *   anything" and "the user clicked a non-focusable part of the calendar"
 *   (the grid background, an event block that didn't take focus). See
 *   `ownsKeyboard`.
 */
export type ScopeFocus = "inside" | "outside" | "unowned";

export function scopeFocusState(
  root: ContainsLike | null | undefined,
  active: unknown,
  body?: unknown,
  documentElement?: unknown,
): ScopeFocus {
  if (!root) return "outside";
  if (
    active == null ||
    (body !== undefined && active === body) ||
    (documentElement !== undefined && active === documentElement)
  )
    return "unowned";
  return root.contains(active) ? "inside" : "outside";
}

/**
 * The ownership rule, stated once so both the calendar keys and the design
 * mode toggle use the same one.
 *
 * `inside`  → ours.
 * `outside` → not ours, unconditionally.
 * `unowned` → ours **only if the last pointer press landed inside the root**.
 *
 * The `unowned` case is a real decision, not an accident. The calendar root is
 * not focusable and neither is most of what's in it: clicking the grid or
 * dragging an event leaves `document.activeElement === document.body`, so a
 * strict `root.contains(activeElement)` test would silently kill the entire
 * documented keyboard layer for anyone who interacts by mouse. Treating "no
 * focus anywhere + the user's last click was in the calendar" as ours
 * preserves today's behaviour for a user who is actually using the calendar,
 * while a freshly-mounted `<Chrono />` that has never been touched claims
 * nothing — the host page keeps its own body-level shortcuts until the user
 * points at us.
 */
export function ownsKeyboard(
  state: ScopeFocus,
  pointerInside: boolean,
): boolean {
  if (state === "inside") return true;
  if (state === "unowned") return pointerInside;
  return false;
}

/**
 * DOM side of the rule above: remembers whether the last pointer press landed
 * inside the root, and reports whether the root currently owns the keyboard.
 * Capture phase, so a gesture that stops propagation still registers.
 */
export function watchKeyboardScope(getRoot: () => Element | null): {
  owns: () => boolean;
  dispose: () => void;
} {
  let pointerInside = false;
  const onPointerDown = (e: Event) => {
    const root = getRoot();
    pointerInside = !!root && root.contains(e.target as Node | null);
  };
  document.addEventListener("pointerdown", onPointerDown, true);
  return {
    owns: () => {
      const root = getRoot();
      const state = scopeFocusState(
        root,
        document.activeElement,
        document.body,
        document.documentElement,
      );
      return ownsKeyboard(state, pointerInside);
    },
    dispose: () =>
      document.removeEventListener("pointerdown", onPointerDown, true),
  };
}
