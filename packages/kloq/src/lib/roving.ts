/**
 * roving — which event is in the tab order, and where focus goes when it
 * leaves.
 *
 * A calendar full of `role="button"` blocks with `tabIndex={-1}` is a calendar
 * Tab skips entirely; one with `tabIndex={0}` on every block is a calendar Tab
 * takes forty presses to get out of. The answer is the standard roving
 * tabindex: exactly ONE event is tabbable, arrows move which one, and focus
 * follows.
 *
 * The rules live here, pure, because every one of them is an off-by-one
 * waiting to happen — "the event after the one you deleted", "the same column
 * if the column still has events", "nothing is selected so the first event in
 * reading order" — and none of them need a DOM to be wrong.
 *
 * `order` throughout is reading order: the same order the arrow keys walk and
 * `selectionOrder` produces (by column, then by start time).
 */

/**
 * The one event that carries `tabIndex={0}`.
 *
 * The selection lead when there is one — a keyboard user's Tab should land
 * back on what they were holding — and otherwise the first event in reading
 * order, so Tab reaches the grid at all on a fresh page. `null` when there is
 * nothing to focus; the container takes the tab stop instead.
 */
export function rovingTarget(
  order: readonly string[],
  lead: string | null,
): string | null {
  if (lead !== null && order.includes(lead)) return lead;
  return order[0] ?? null;
}

/** `0` for the roving event, `-1` for every other. */
export function rovingTabIndex(
  order: readonly string[],
  lead: string | null,
  id: string,
): 0 | -1 {
  return rovingTarget(order, lead) === id ? 0 : -1;
}

/**
 * Where focus goes after `removed` are deleted.
 *
 * The event *after* the last one removed, in reading order — which for a
 * single delete in a column is the next event down, the same place a list
 * leaves you. Falling off the end walks backwards instead, so deleting the
 * last event of the day lands on the one before it rather than nowhere.
 * `null` means "nothing survived": the caller focuses the grid container.
 */
export function focusAfterRemoval(
  order: readonly string[],
  removed: readonly string[],
): string | null {
  const gone = new Set(removed);
  const survivors = order.filter((id) => !gone.has(id));
  if (survivors.length === 0) return null;
  // last index in the ORIGINAL order that is being removed — searching from
  // there forwards is what makes "the next one down" mean the next one down
  let last = -1;
  for (let i = 0; i < order.length; i++) if (gone.has(order[i])) last = i;
  if (last === -1) return null;
  for (let i = last + 1; i < order.length; i++)
    if (!gone.has(order[i])) return order[i];
  for (let i = last - 1; i >= 0; i--) if (!gone.has(order[i])) return order[i];
  return null;
}

/**
 * Does moving focus to `id` mean stealing it from something that wants it?
 *
 * The roving index follows the selection, and the selection changes for
 * reasons that are not always a keypress — a marquee, a ⌘K search result, a
 * context-menu action, the panel's occurrence stepper. Focus should follow the
 * roving index only when the calendar already has the keyboard AND nothing
 * more specific is holding it (a text field in the panel, a menu, a dialog).
 *
 * Expressed over plain booleans so the decision is testable without a DOM;
 * `calendar-app` supplies the four facts.
 */
export interface FocusGuard {
  /** focus is inside the calendar root, or nowhere at all */
  ownsFocus: boolean;
  /** something that owns the keyboard has it — an input, a menu, a dialog */
  widgetHasFocus: boolean;
  /** a pointer drag is live; moving focus mid-gesture fights the engine */
  dragging: boolean;
}

export function shouldFollowFocus(g: FocusGuard): boolean {
  return g.ownsFocus && !g.widgetHasFocus && !g.dragging;
}

/** `0` for the roving event, `-1` for the rest, `undefined` when the host opted out. */
export function rovingTab(
  rovingId: string | null | undefined,
  id: string,
): 0 | -1 | undefined {
  return rovingId === undefined ? undefined : rovingId === id ? 0 : -1;
}
