"use client";

/**
 * use-recurrence-scope — "this event / this and following / all events",
 * available from anywhere in the calendar.
 *
 * `RecurrenceScopeDialog` is a chooser and `lib/recurrence.ts` holds the
 * transforms; what was missing between them was a way for a surface that is
 * about to *disappear* to ask the question. A context menu closes the instant
 * you click Delete, so a dialog rendered inside it unmounts before it can be
 * answered — which is exactly why the menu's Delete silently removed whole
 * series while the panel, which stays open, asked properly.
 *
 * So the dialog is mounted ONCE at the calendar root and the question is a
 * promise:
 *
 * ```ts
 * const askScope = useRecurrenceScope();
 * const scope = await askScope({ action: "delete", event: master, occurrence });
 * if (!scope) return;               // dismissed — do nothing
 * applyPlan(store, deleteOccurrence(master, occurrence, scope));
 * ```
 *
 * Three rules:
 *
 *  - **Dismissal is `null`, not a default.** Escape, the backdrop and Cancel
 *    all resolve `null`, and a caller that treats `null` as "all" has
 *    reintroduced the bug this exists to fix.
 *  - **The hook returns `null` outside a provider.** Not a stub that answers
 *    "all" — an unasked question must never be answered destructively, and a
 *    caller can see the seam is absent and fall back deliberately.
 *  - **It never resolves twice.** A second `ask` while one is open rejects the
 *    first as a dismissal, so no caller is left holding a promise that never
 *    settles.
 */

import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { CalEvent } from "../lib/calendar-types";
import { describeRRule, parseRRule } from "../lib/rrule";
import {
  RECURRENCE_SCOPES,
  type Occurrence,
  type RecurrenceScope,
} from "../lib/recurrence";
import {
  RecurrenceScopeDialog,
  type RecurrenceScopeAction,
} from "./recurrence-scope-dialog";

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

const ScopeContext = createContext<AskRecurrenceScope | null>(null);

/**
 * The asker, or `null` when there is no provider above (a slot override
 * rendered standalone, a test mounting one surface). Callers branch on it
 * rather than getting a stub that answers for the user.
 */
export function useRecurrenceScope(): AskRecurrenceScope | null {
  return useContext(ScopeContext);
}

export function RecurrenceScopeProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<RecurrenceScopeRequest | null>(null);
  /* The pending resolver. A ref, not state: settling a promise is not a render
     input, and putting it in state would re-render the whole calendar twice
     per question to say nothing. */
  const resolver = useRef<((scope: RecurrenceScope | null) => void) | null>(null);

  const settle = useCallback((scope: RecurrenceScope | null) => {
    const resolve = resolver.current;
    resolver.current = null;
    setRequest(null);
    resolve?.(scope);
  }, []);

  const ask = useCallback<AskRecurrenceScope>(
    (next) =>
      new Promise((resolve) => {
        // a question arriving while one is open dismisses the old one, so its
        // caller is never left awaiting a promise that cannot settle
        resolver.current?.(null);
        resolver.current = resolve;
        setRequest(next);
      }),
    [],
  );

  /* The first occurrence has no "this and following" worth offering: for the
     event the master itself sits on, it means "all" — and two buttons that do
     the same thing is a way to pick the wrong one. */
  const scopes = request?.occurrence.isFirst
    ? (["this", "all"] as const)
    : RECURRENCE_SCOPES;

  /* "Every week on Mon", when the rule is one we can express. An unparseable
     rule simply has no summary — the dialog's sentence degrades to the title
     rather than showing raw `FREQ=` to a user. */
  const parts = request?.event.rrule ? parseRRule(request.event.rrule) : null;

  return (
    <ScopeContext.Provider value={ask}>
      {children}
      <RecurrenceScopeDialog
        open={request !== null}
        onOpenChange={(open) => {
          // every close that is not a confirm has already gone through
          // `onCancel`; this only has to stop rendering
          if (!open && resolver.current) settle(null);
          else if (!open) setRequest(null);
        }}
        action={request?.action ?? "edit"}
        title={request?.event.title}
        summary={parts ? describeRRule(parts) : undefined}
        scopes={scopes}
        onChoose={settle}
        onCancel={() => settle(null)}
      />
    </ScopeContext.Provider>
  );
}
