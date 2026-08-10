/**
 * keymap — the remappable half of the keyboard layer, as data.
 *
 * The keyboard layer used to be 500 lines of `e.key === "t"`, and the "?"
 * sheet was a second, hand-maintained copy of that truth. This module is the
 * single table both read: `use-calendar-keys` dispatches through it and the
 * shortcuts overlay renders from it, so a remapped key can never make the
 * sheet lie.
 *
 * ## What is (and isn't) remappable
 *
 * Only the SINGLE-KEY MNEMONICS: today, quick-create, the shortcuts sheet,
 * the five view letters, and two optional navigation keys that ship unbound
 * (for the `h`/`l` crowd). Everything else is deliberately fixed:
 *
 *  - the ⌘ conventions (⌘Z/⌘K/⌘C/⌘X/⌘V/⌘A/⌘D) mean the same thing in every
 *    app on the machine, and a calendar that lets you point ⌘Z somewhere
 *    else is broken in a way no preference can excuse;
 *  - arrows, ⇧/⌥/⌘ arrow chords, ⌫, and Escape are structural — they mirror
 *    the drag engine and selection model, and remapping one without the
 *    others produces a keyboard that half-works.
 *
 * Digits are DUAL-USE, never blocked in the editor: with an event selected,
 * 1–5 ALWAYS recolor it — the keyboard layer checks that before the keymap
 * dispatch, so recolouring is not remappable-away. With nothing selected, a
 * digit fires whatever binding claims it. Binding a view to "3" therefore
 * works everywhere except mid-selection — a split that needs no explaining
 * in the UI, because each half only ever fires where it makes sense.
 *
 * ## The binding grammar
 *
 * A binding is ONE unmodified key, stored as its `KeyboardEvent.key` value,
 * lowercased ("t", "g", "?", "f5"). No chord syntax: every remappable action
 * is a mnemonic, and mnemonics are single keys. ⇧ is allowed only as the
 * means of TYPING a symbol (`?` arrives with `shiftKey` set) — a binding on
 * a plain letter never fires shifted, because ⇧letter is reserved space.
 */

/** The remappable actions. Order is display order AND conflict priority. */
export const KEY_ACTIONS = [
  { id: "today", label: "Back to today", group: "Navigate", defaultKey: "t" },
  {
    id: "prev-period",
    label: "Previous range",
    group: "Navigate",
    defaultKey: null,
  },
  {
    id: "next-period",
    label: "Next range",
    group: "Navigate",
    defaultKey: null,
  },
  { id: "view-day", label: "Day view", group: "Navigate", defaultKey: "d" },
  {
    id: "view-3days",
    label: "3-day view",
    group: "Navigate",
    defaultKey: "3",
  },
  { id: "view-week", label: "Week view", group: "Navigate", defaultKey: "w" },
  { id: "view-month", label: "Month view", group: "Navigate", defaultKey: "m" },
  { id: "view-year", label: "Year view", group: "Navigate", defaultKey: "y" },
  {
    id: "view-agenda",
    label: "Schedule view",
    group: "Navigate",
    defaultKey: "a",
  },
  {
    id: "create",
    label: "New event at the next hour",
    group: "Create & edit",
    defaultKey: "c",
  },
  {
    id: "shortcuts",
    label: "Keyboard shortcuts sheet",
    group: "App",
    defaultKey: "?",
  },
] as const;

export type KeyActionId = (typeof KEY_ACTIONS)[number]["id"];

/**
 * Host overrides, exactly as a settings screen stores them: only the actions
 * the user actually touched, `null` meaning "unbound on purpose". Unknown
 * ids and unusable keys are DROPPED at resolution rather than rejected — a
 * keymap saved by a newer build must degrade, not brick the keyboard.
 */
export type Keymap = Partial<Record<KeyActionId, string | null>>;

/**
 * Keys a binding may never claim — the structural layer above, plus the keys
 * a binding on which would shadow typing exemptions. Checked against the
 * normalised (lowercase) key value.
 */
const RESERVED = new Set([
  "arrowup",
  "arrowdown",
  "arrowleft",
  "arrowright",
  "pageup",
  "pagedown",
  "backspace",
  "delete",
  "escape",
  "enter",
  "tab",
  " ",
]);

/** Could this key value ever be a binding? (Reserved and modifiers can't.) */
export function isBindableKey(key: string): boolean {
  const k = key.toLowerCase();
  if (RESERVED.has(k)) return false;
  // a modifier alone is the start of a chord, not a key
  return !["shift", "alt", "meta", "control", "os", "dead"].includes(k);
}

/**
 * The binding a captured keypress asks for, or `null` when the press can't
 * be one (chorded, reserved, or a bare modifier). What a "press a key…"
 * editor calls on keydown.
 */
export function bindingFromEvent(e: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}): string | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  return isBindableKey(e.key) ? e.key.toLowerCase() : null;
}

export interface ResolvedKeymap {
  /** effective binding per action; `null` = unbound */
  byAction: Record<KeyActionId, string | null>;
  /** normalised key → the one action it fires */
  byKey: ReadonlyMap<string, KeyActionId>;
}

/**
 * Defaults + overrides → one consistent map.
 *
 * An override CLAIMS its key: any other action whose effective key collides
 * — including an untouched default — comes out unbound, because two actions
 * on one key is not a tie to break at keydown time. Overrides beat defaults;
 * among overrides, table order wins. Unknown ids and unbindable keys are
 * ignored (see {@link Keymap}).
 */
export function resolveKeymap(overrides?: Keymap): ResolvedKeymap {
  const byAction = {} as Record<KeyActionId, string | null>;
  const overridden = new Set<KeyActionId>();

  for (const spec of KEY_ACTIONS) {
    const raw = overrides?.[spec.id];
    if (raw === null) {
      byAction[spec.id] = null;
      overridden.add(spec.id);
    } else if (typeof raw === "string" && isBindableKey(raw)) {
      byAction[spec.id] = raw.toLowerCase();
      overridden.add(spec.id);
    } else {
      byAction[spec.id] = spec.defaultKey;
    }
  }

  /* Conflict pass: overrides first (they claimed the key), then defaults,
     table order within each tier. A loser is unbound, not re-defaulted —
     falling back to its default could collide again, transitively. */
  const byKey = new Map<string, KeyActionId>();
  const tiers: KeyActionId[][] = [[], []];
  for (const spec of KEY_ACTIONS) {
    tiers[overridden.has(spec.id) ? 0 : 1].push(spec.id);
  }
  for (const tier of tiers) {
    for (const id of tier) {
      const key = byAction[id];
      if (key === null) continue;
      if (byKey.has(key)) byAction[id] = null;
      else byKey.set(key, id);
    }
  }

  return { byAction, byKey };
}

/**
 * The action an unmodified keydown fires, or `null`.
 *
 * ⌘/⌃/⌥ chords never match — those belong to the fixed layer. ⇧ matches
 * only when it's how the symbol is typed (`e.key` is already the shifted
 * character): a binding on a letter stays silent under ⇧, keeping that
 * space for the selection layer.
 */
export function actionForEvent(
  e: {
    key: string;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  },
  resolved: ResolvedKeymap,
): KeyActionId | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  const key = e.key.toLowerCase();
  if (e.shiftKey && /^[a-z]$/.test(key)) return null;
  return resolved.byKey.get(key) ?? null;
}

/** How a binding renders in the sheet and the editor ("t" → "T", "f5" → "F5"). */
export function displayKey(binding: string): string {
  if (binding === " ") return "Space";
  return binding.length === 1
    ? binding.toUpperCase()
    : binding[0].toUpperCase() + binding.slice(1);
}
