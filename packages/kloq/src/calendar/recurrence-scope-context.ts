"use client";

/**
 * The asking half of the recurrence-scope chooser: the context and its types, with no UI.
 * `RecurrenceScopeProvider` (in `use-recurrence-scope.tsx`) supplies the dialog that answers.
 */

import { createContext, useContext } from "react";
import type { CalEvent } from "../lib/calendar-types";
import type { Occurrence, RecurrenceScope } from "../lib/recurrence";

export type RecurrenceScopeAction = "edit" | "delete";

export interface RecurrenceScopeRequest {
  /** what the answer will be used for — copy and button colour hang off it */
  action: RecurrenceScopeAction;
  /** the MASTER store event, never a placement */
  event: CalEvent;
  /** which instance of the series is being acted on */
  occurrence: Occurrence;
}

/** Ask, and get an answer or `null` for "they dismissed it". */
export type AskRecurrenceScope = (
  request: RecurrenceScopeRequest,
) => Promise<RecurrenceScope | null>;

export const RecurrenceScopeContext = createContext<AskRecurrenceScope | null>(null);

/** The asker, or `null` outside a provider — callers must branch, not assume "all". */
export function useRecurrenceScope(): AskRecurrenceScope | null {
  return useContext(RecurrenceScopeContext);
}
