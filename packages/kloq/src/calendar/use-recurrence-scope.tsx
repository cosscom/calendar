"use client";

/**
 * Promise-based "this / this and following / all" chooser, mounted once at the calendar root.
 * Dismissal resolves `null` — never treat `null` as "all", that deletes whole series.
 */

import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";
import { describeRRule, parseRRule } from "../lib/rrule";
import { RECURRENCE_SCOPES, type RecurrenceScope } from "../lib/recurrence";
import {
  RecurrenceScopeContext,
  type AskRecurrenceScope,
  type RecurrenceScopeRequest,
} from "./recurrence-scope-context";
import { RecurrenceScopeDialog } from "./recurrence-scope-dialog";
import { useKloqSettings } from "./settings-context";

export function RecurrenceScopeProvider({ children }: { children: ReactNode }) {
  const g = useKloqSettings();
  const [request, setRequest] = useState<RecurrenceScopeRequest | null>(null);
  // a ref, not state: settling a promise is not a render input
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
        // a new question dismisses the open one so no caller awaits a promise that never settles
        resolver.current?.(null);
        resolver.current = resolve;
        setRequest(next);
      }),
    [],
  );

  // on the first occurrence "this and following" equals "all", so don't offer both
  const scopes = request?.occurrence.isFirst
    ? (["this", "all"] as const)
    : RECURRENCE_SCOPES;

  const parts = request?.event.rrule ? parseRRule(request.event.rrule) : null;

  return (
    <RecurrenceScopeContext.Provider value={ask}>
      {children}
      <RecurrenceScopeDialog
        open={request !== null}
        onOpenChange={(open) => {
          if (!open && resolver.current) settle(null);
          else if (!open) setRequest(null);
        }}
        action={request?.action ?? "edit"}
        title={request?.event.title}
        summary={parts ? describeRRule(parts, { t: g.t }) : undefined}
        scopes={scopes}
        onChoose={settle}
        onCancel={() => settle(null)}
      />
    </RecurrenceScopeContext.Provider>
  );
}
