/**
 * command-model — the pure half of the ⌘K menu.
 *
 * Grouping, ordering and query matching live here rather than in the React
 * component so the rules that decide *what the menu looks like* are unit
 * testable without rendering anything. The component's only job is to turn
 * these groups into rows.
 *
 * Two rules the menu is built on, stated once:
 *
 * - **Built-in groups have a fixed order; everything else follows.** A host
 *   app registering a "Demo" group can't reshuffle Calendar/Navigation/View
 *   above itself, and two host groups keep the order they were registered in.
 * - **Registration order is preserved inside a group.** The sort by `order`
 *   is stable, so commands that don't set one stay exactly where they were
 *   pushed — which is what makes a toggling command hold its slot.
 */

/**
 * Built-in group order. Anything not in this list renders after it, in the
 * order the groups were first seen (i.e. registration order).
 */
export const COMMAND_GROUPS = [
  "Quick add",
  "Events",
  "Calendar",
  "Navigation",
  "View",
  "Appearance",
  "App",
] as const;

export type BuiltInCommandGroup = (typeof COMMAND_GROUPS)[number];

/** Group a registered command lands in when it doesn't name one. */
export const DEFAULT_COMMAND_GROUP = "Commands";

/** The shape base-ui's grouped `items` prop wants. */
export interface CommandGroupModel<T> {
  value: string;
  items: T[];
}

interface Groupable {
  group?: string;
  order?: number;
}

/**
 * Fold to a comparable form: lowercase, diacritics stripped, whitespace
 * collapsed. "Rosé" has to be findable by typing "rose".
 */
export function normalizeQuery(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Every whitespace-separated token of `query` must appear somewhere in
 * `haystack`. AND across tokens, substring within one — so "th week" finds
 * "Theme: …" but "week theme" finds it too, and order never matters.
 *
 * An empty query matches everything, which is what makes the unfiltered menu
 * the same code path as the filtered one.
 */
export function matchesQuery(haystack: string, query: string): boolean {
  const q = normalizeQuery(query);
  if (!q) return true;
  const hay = normalizeQuery(haystack);
  return q.split(" ").every((token) => hay.includes(token));
}

/**
 * Bucket commands into ordered groups.
 *
 * Group order: `groupOrder` first, in that order, then unknown groups in the
 * order they first appear. Within a group: a **stable** sort on `order`
 * (default 0), so equal keys keep their input order.
 *
 * Empty groups are never emitted, so the caller can build every possible
 * group unconditionally and let the data decide what renders.
 */
export function groupCommands<T extends Groupable>(
  commands: readonly T[],
  groupOrder: readonly string[] = COMMAND_GROUPS,
  fallbackGroup: string = DEFAULT_COMMAND_GROUP,
): CommandGroupModel<T>[] {
  const buckets = new Map<string, T[]>();
  for (const c of commands) {
    const name = c.group ?? fallbackGroup;
    const bucket = buckets.get(name);
    if (bucket) bucket.push(c);
    else buckets.set(name, [c]);
  }

  const rank = new Map(groupOrder.map((name, i) => [name, i]));
  const out: CommandGroupModel<T>[] = [];
  for (const [value, items] of buckets) {
    // `sort` is stable in every engine we target (ES2019+), which is the
    // whole reason `order` can be optional.
    out.push({ value, items: [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) });
  }

  const seen = [...buckets.keys()];
  out.sort((a, b) => {
    const ra = rank.get(a.value);
    const rb = rank.get(b.value);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return seen.indexOf(a.value) - seen.indexOf(b.value);
  });
  return out;
}
