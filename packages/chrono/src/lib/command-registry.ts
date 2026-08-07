"use client";

/**
 * Command registration — the ⌘K menu stays generic; anything outside the
 * calendar (a demo shell, a host app, a future settings surface) can push its
 * own actions in and they appear grouped alongside the built-ins.
 *
 * This exists because of a rule the roadmap borrows from Notion Calendar: *if
 * it's an action, it's in ⌘K*. Demo toggles living in a floating pill that ⌘K
 * knows nothing about is exactly the split that rule forbids.
 *
 * Mirrors `design-mode/network-sim.ts`: a module-level registry plus a
 * subscribe hook, so registering is a plain function call from an effect and
 * needs no context provider or prop threading.
 */

export interface ChronoCommand {
  /** stable identity — re-registering the same id replaces it in place */
  id: string;
  /** what the row says */
  label: string;
  /**
   * Extra words to match on that aren't in the label — synonyms, the
   * upstream name of a thing, whatever the user might actually type.
   */
  keywords?: string;
  /** shortcut hint rendered on the right, e.g. "⌘K". Purely cosmetic. */
  hint?: string;
  /**
   * Group heading. Unknown groups render after the built-in ones in
   * registration order.
   */
  group?: string;
  /** Sort key within a group; lower first. Defaults to 0. */
  order?: number;
  /**
   * Live state for toggle-ish commands. When present the row renders a
   * check, and the label should still describe the *action* ("Hide
   * weekends"), not the state.
   */
  checked?: boolean;
  /** Rendered dimmed and non-selectable. */
  disabled?: boolean;
  run: () => void;
}

/**
 * Registration order is preserved; a re-registered id keeps its original
 * slot so a toggling command doesn't jump around the menu as you use it.
 */
const registry = new Map<string, ChronoCommand>();
const listeners = new Set<() => void>();

const emit = () => {
  for (const l of listeners) l();
};

/**
 * Register one or more commands. Returns an unregister function covering
 * exactly what this call added, which makes it a one-liner from an effect:
 *
 * ```ts
 * useEffect(() => registerCommands(
 *   { id: "demo:async", label: "Toggle async server", group: "Demo", run: toggle },
 * ), [toggle]);
 * ```
 */
export function registerCommands(
  ...commands: ChronoCommand[]
): () => void {
  for (const c of commands) registry.set(c.id, c);
  emit();
  return () => {
    let changed = false;
    for (const c of commands) changed = registry.delete(c.id) || changed;
    if (changed) emit();
  };
}

/** Current commands, in registration order. */
export function getCommands(): ChronoCommand[] {
  return [...registry.values()];
}

/** Fires whenever the set of registered commands changes. */
export function subscribeCommands(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test/teardown helper — drops every registration. */
export function clearCommands(): void {
  if (registry.size === 0) return;
  registry.clear();
  emit();
}
