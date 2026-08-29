"use client";

/**
 * recurrence-scope-dialog — "this event / this and following / all events".
 * A chooser only; the caller turns the answer into a plan via `lib/recurrence.ts`.
 */

import { useState } from "react";
import { useRovingRadioGroup } from "./use-roving-radiogroup";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { cn } from "../lib/utils";
import {
  RECURRENCE_SCOPES,
  type RecurrenceScope,
} from "../lib/recurrence";

export type RecurrenceScopeAction = "edit" | "delete";

const LABELS: Record<RecurrenceScope, string> = {
  this: "This event",
  following: "This and following events",
  all: "All events",
};

const HINTS: Record<RecurrenceScopeAction, Record<RecurrenceScope, string>> = {
  edit: {
    this: "Only this occurrence changes. It leaves the series and becomes its own event.",
    following: "This occurrence and every one after it. Earlier ones stay as they are.",
    all: "Every occurrence, past and future, moves together.",
  },
  delete: {
    this: "Only this occurrence is removed. The rest of the series is untouched.",
    following: "This occurrence and every one after it. Earlier ones stay as they are.",
    all: "The whole series is removed.",
  },
};

export interface RecurrenceScopeDialogProps {
  open: boolean;
  /** Fired for every close, chosen or not. */
  onOpenChange: (open: boolean) => void;
  action: RecurrenceScopeAction;
  title?: string;
  /** `describeRRule` of the series — "Every week on Mon". */
  summary?: string;
  /** The answer. Only fires on confirm. */
  onChoose: (scope: RecurrenceScope) => void;
  /** Dismissed without answering. */
  onCancel?: () => void;
  /** Scopes to offer; the first occurrence has no "and following". */
  scopes?: readonly RecurrenceScope[];
}

export function RecurrenceScopeDialog({
  open,
  onOpenChange,
  action,
  title,
  summary,
  onChoose,
  onCancel,
  scopes = RECURRENCE_SCOPES,
}: RecurrenceScopeDialogProps) {
  const [scope, setScope] = useState<RecurrenceScope>("this");
  /* Re-opening always starts at the safe answer — a scope chosen for the last
     event is not a preference, and remembering it would be a trap. Adjusted
     DURING render rather than in an effect: React re-runs this component
     before committing, so the dialog never paints a frame of the old choice
     (and an effect here would be a cascading render). */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setScope("this");
  }

  const confirm = () => {
    onChoose(scope);
    onOpenChange(false);
  };
  const dismiss = () => {
    onCancel?.();
    onOpenChange(false);
  };

  const label = title?.trim() || "Untitled";

  const radioProps = useRovingRadioGroup({
    values: scopes,
    checked: scope,
    onCheck: setScope,
    orientation: "vertical",
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel?.();
        onOpenChange(next);
      }}
    >
      <DialogPopup className="max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-base">
            {action === "delete" ? "Delete recurring event" : "Edit recurring event"}
          </DialogTitle>
          <DialogDescription>
            {label}
            {summary ? ` — ${summary.toLowerCase()}` : ""}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div
            role="radiogroup"
            aria-label={action === "delete" ? "Delete scope" : "Edit scope"}
            className="flex flex-col gap-1"
          >
            {scopes.map((value) => {
              const checked = scope === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => setScope(value)}
                  {...radioProps(value)}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-left outline-none transition-colors",
                    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                    checked
                      ? "border-primary/40 bg-accent/60"
                      : "border-transparent hover:bg-accent/40",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
                      checked ? "border-primary" : "border-input",
                    )}
                  >
                    {checked ? (
                      <span className="size-2 rounded-full bg-primary" />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-foreground">
                      {LABELS[value]}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {HINTS[action][value]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </DialogPanel>

        <DialogFooter variant="bare">
          <Button variant="outline" size="sm" onClick={dismiss}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant={action === "delete" ? "destructive" : "default"}
            onClick={confirm}
          >
            {action === "delete" ? "Delete" : "Continue"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

