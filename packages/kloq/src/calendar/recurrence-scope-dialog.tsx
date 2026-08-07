"use client";

/**
 * recurrence-scope-dialog — "this event / this and following / all events".
 *
 * The question every calendar has to ask the moment a series has more than one
 * instance, and the whole of its logic lives in `lib/recurrence.ts`: this file
 * is a CHOOSER and nothing else. It takes an answer and hands it back; the
 * caller turns it into a plan (`editOccurrence` / `deleteOccurrence`) and
 * applies it to the store, so persistence, the optimistic seam and undo/redo
 * see the ordinary commits they always see.
 *
 * Two details that matter more than they look:
 *
 *  - **Dismissal is a real answer.** Closing without choosing calls
 *    `onCancel`, because the drag path needs it: dragging one instance of a
 *    series asks this question *after* the drop, and cancelling has to spring
 *    the block back to where it started rather than leave it where the pointer
 *    let go. Escape, the backdrop and Cancel are all the same answer.
 *  - **The default is "this event".** It is the only choice that can't
 *    surprise you — the blast radius of the other two is the whole series, and
 *    a mis-aimed Enter should not rewrite a year of meetings.
 */

import { useState } from "react";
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

/** What the answer will be used for — copy and button colour hang off it. */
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
  /** Fired for every close, chosen or not — pair it with `onCancel`. */
  onOpenChange: (open: boolean) => void;
  action: RecurrenceScopeAction;
  /** The event's title, for the dialog's own sentence. */
  title?: string;
  /** `describeRRule` of the series — "Every week on Mon". */
  summary?: string;
  /** The answer. Only fires on confirm. */
  onChoose: (scope: RecurrenceScope) => void;
  /**
   * Dismissed without answering. The drag path springs the block back here;
   * a panel edit simply does nothing.
   */
  onCancel?: () => void;
  /**
   * Scopes to offer. Defaults to all three — the first occurrence of a series
   * has no "this and following" worth asking about, since it means "all".
   */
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
  /** Every way out that isn't an answer, including the footer's Cancel. */
  const dismiss = () => {
    onCancel?.();
    onOpenChange(false);
  };

  const label = title?.trim() || "Untitled";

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
                  // Arrow keys move between radios in a radiogroup; a roving
                  // tabindex is what makes the group ONE tab stop.
                  tabIndex={checked ? 0 : -1}
                  onClick={() => setScope(value)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                    e.preventDefault();
                    const i = scopes.indexOf(value);
                    const next =
                      scopes[
                        (i + (e.key === "ArrowDown" ? 1 : scopes.length - 1)) %
                          scopes.length
                      ];
                    setScope(next);
                  }}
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
