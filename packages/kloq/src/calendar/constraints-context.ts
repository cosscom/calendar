"use client";

/**
 * The resolved drop constraints, shared by context.
 *
 * Same shape and same reasoning as `settings-context.ts`: `<Kloq>` resolves
 * the host's `minDate` / `maxDate` / `isSlotDisabled` / `canDrop` once per
 * render and provides them here, and the surfaces that need to *paint* a
 * refusal (`time-shade`, and later the all-day lane and the month grid) read
 * them with `useConstraints()`.
 *
 * ## Why the days ride along
 *
 * Constraints are expressed in real instants; every surface that draws them
 * works in visible columns. Turning one into the other needs the view's
 * `days`, and there is no consumer of one that does not also need the other —
 * so they are provided as one value rather than as two contexts that could
 * fall out of step by a render. The engine does not use this hook at all: it
 * reads the same `Constraints` object out of its options ref, so a frame never
 * touches React.
 *
 * The default is `NO_CONSTRAINTS` with no columns, so a slot component
 * rendered outside a `<Kloq>` — a story, a unit test — refuses nothing, which
 * is exactly what the component did before constraints existed.
 */

import { createContext, useContext } from "react";
import { NO_CONSTRAINTS, type Constraints } from "../lib/constraints";

export interface ConstraintScope {
  constraints: Constraints;
  /** the visible columns the constraints are being drawn against */
  days: readonly Date[];
}

const EMPTY_SCOPE: ConstraintScope = {
  constraints: NO_CONSTRAINTS,
  days: [],
};

const ConstraintsContext = createContext<ConstraintScope>(EMPTY_SCOPE);

export const ConstraintsProvider = ConstraintsContext.Provider;

/** The active constraints, and the columns they apply to. */
export function useConstraints(): ConstraintScope {
  return useContext(ConstraintsContext);
}
