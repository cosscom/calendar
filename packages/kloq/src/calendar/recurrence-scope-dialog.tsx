"use client";

/**
 * recurrence-scope-dialog — "this event / this and following / all events".
 * A chooser only; the caller turns the answer into a plan via `lib/recurrence.ts`.
 */

import { useState } from "react";
import { Repeat } from "lucide-react";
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
  following: "This and following",
  all: "All events",
};

const HINTS: Record<RecurrenceScopeAction, Record<RecurrenceScope, string>> = {
  edit: {
    this: "Detaches from the series",
    following: "Earlier ones stay as they are",
    all: "Past and future, together",
  },
  delete: {
    this: "The rest of the series stays",
    following: "Earlier ones stay as they are",
    all: "Removes the whole series",
  },
};

const CONFIRM: Record<RecurrenceScopeAction, Record<RecurrenceScope, string>> = {
  edit: {
    this: "Change this event",
    following: "Change following",
    all: "Change all",
  },
  delete: {
    this: "Delete this event",
    following: "Delete following",
    all: "Delete all",
  },
};

const DOTS = 7;
const THIS = 3;

function affected(scope: RecurrenceScope, i: number): boolean {
  if (scope === "all") return true;
  if (scope === "following") return i >= THIS;
  return i === THIS;
}

function Strip({
  scope,
  action,
  active,
}: {
  scope: RecurrenceScope;
  action: RecurrenceScopeAction;
  active: boolean;
}) {
  return (
    <span aria-hidden className="flex shrink-0 items-center gap-[5px]">
      {Array.from({ length: DOTS }, (_, i) => {
        const hit = affected(scope, i);
        return (
          <span
            key={i}
            className={cn(
              "rounded-full transition-[background-color,box-shadow,scale] duration-150",
              i === THIS ? "size-2.5" : "size-2",
              hit
                ? action === "delete"
                  ? "bg-destructive"
                  : "bg-primary"
                : "bg-muted-foreground/25",
              hit && !active && "opacity-70",
              i === THIS &&
                "ring-2 ring-offset-1 ring-offset-popover " +
                  (hit
                    ? action === "delete"
                      ? "ring-destructive/35"
                      : "ring-primary/35"
                    : "ring-muted-foreground/30"),
            )}
          />
        );
      })}
    </span>
  );
}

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
  // Reset during render so the old choice never paints.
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
  const destructive = action === "delete";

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
      <DialogPopup
        className="max-w-sm"
        showCloseButton={false}
        onKeyDown={(e) => {
          // Enter on a radio confirms it; Space still just selects
          if (e.key !== "Enter" || e.defaultPrevented) return;
          if (!(e.target as HTMLElement).closest("[role=radio]")) return;
          e.preventDefault();
          confirm();
        }}
      >
        <DialogHeader className="gap-1.5">
          <DialogTitle className="text-base">
            {destructive ? "Delete recurring event" : "Edit recurring event"}
          </DialogTitle>
          <DialogDescription className="flex min-w-0 items-center gap-1.5">
            <Repeat aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">
              <span className="text-foreground">{label}</span>
              {summary ? ` · ${summary.toLowerCase()}` : ""}
            </span>
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div
            role="radiogroup"
            aria-label={destructive ? "Delete scope" : "Edit scope"}
            className="flex flex-col overflow-hidden rounded-xl border bg-background"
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
                    "group/scope flex cursor-pointer items-center gap-3 px-3.5 py-3 text-left outline-none transition-colors",
                    "not-first:border-t",
                    // rows carry the group's inner radius so the inset focus
                    // ring reads as a rounded highlight, not a stray square
                    // border cutting across the rounded container
                    "rounded-[calc(var(--radius-xl)-1px)]",
                    "focus-visible:relative focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    checked ? "bg-accent/70" : "hover:bg-accent/40",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
                      checked
                        ? destructive
                          ? "border-destructive bg-destructive"
                          : "border-primary bg-primary"
                        : "border-input bg-background group-hover/scope:border-muted-foreground/60",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full bg-background transition-[scale] duration-150",
                        checked ? "scale-100" : "scale-0",
                      )}
                    />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">
                      {LABELS[value]}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {HINTS[action][value]}
                    </span>
                  </span>

                  <Strip scope={value} action={action} active={checked} />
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
            variant={destructive ? "destructive" : "default"}
            onClick={confirm}
          >
            {CONFIRM[action][scope]}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
