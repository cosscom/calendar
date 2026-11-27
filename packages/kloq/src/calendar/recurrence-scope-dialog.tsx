"use client";

/**
 * recurrence-scope-dialog — "this event / this and following / all events".
 * A chooser only; the caller turns the answer into a plan via `lib/recurrence.ts`.
 */

import { useState } from "react";
import { Repeat } from "lucide-react";
import { useReturnFocus } from "./use-return-focus";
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
import { Label } from "../ui/label";
import { Radio, RadioGroup } from "../ui/radio-group";
import type { KloqMessageKey } from "../lib/i18n";
import { cn } from "../lib/utils";
import {
  RECURRENCE_SCOPES,
  type RecurrenceScope,
} from "../lib/recurrence";
import { fillSlots } from "./panel-rows";
import type { RecurrenceScopeAction } from "./recurrence-scope-context";
import { useKloqSettings } from "./settings-context";

const LABELS = {
  this: "scope_this",
  following: "scope_following",
  all: "scope_all",
} as const satisfies Record<RecurrenceScope, KloqMessageKey>;

const HINTS = {
  edit: {
    this: "scope_edit_hint_this",
    following: "scope_edit_hint_following",
    all: "scope_edit_hint_all",
  },
  delete: {
    this: "scope_delete_hint_this",
    following: "scope_delete_hint_following",
    all: "scope_delete_hint_all",
  },
} as const satisfies Record<RecurrenceScopeAction, Record<RecurrenceScope, KloqMessageKey>>;

const CONFIRM = {
  edit: {
    this: "scope_edit_confirm_this",
    following: "scope_edit_confirm_following",
    all: "scope_edit_confirm_all",
  },
  delete: {
    this: "scope_delete_confirm_this",
    following: "scope_delete_confirm_following",
    all: "scope_delete_confirm_all",
  },
} as const satisfies Record<RecurrenceScopeAction, Record<RecurrenceScope, KloqMessageKey>>;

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
    <span aria-hidden className="flex shrink-0 items-center gap-1">
      {Array.from({ length: DOTS }, (_, i) => {
        const hit = affected(scope, i);
        return (
          <span
            key={i}
            className={cn(
              "rounded-full transition-[background-color,box-shadow,scale] duration-(--overlay-enter)",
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
  const g = useKloqSettings();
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

  const label = <span className="text-foreground">{title?.trim() || g.t("event_untitled")}</span>;
  const destructive = action === "delete";

  const finalFocus = useReturnFocus(open);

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
        finalFocus={finalFocus}
        onKeyDown={(e) => {
          // Enter on a radio confirms it; Space still just selects
          if (e.key !== "Enter" || e.defaultPrevented) return;
          if (!(e.target as HTMLElement).closest("[role=radio]")) return;
          e.preventDefault();
          confirm();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {destructive ? g.t("scope_delete_title") : g.t("scope_edit_title")}
          </DialogTitle>
          <DialogDescription className="flex min-w-0 items-center gap-1.5">
            <Repeat aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">
              {summary
                ? fillSlots(
                    g.t("scope_subject", {
                      event: "{event}",
                      // mid-line lower case is an English habit; German would lose its noun capitals
                      summary: !g.locale || /^en\b/i.test(g.locale) ? summary.toLowerCase() : summary,
                    }),
                    { event: label },
                  )
                : label}
            </span>
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <RadioGroup
            aria-label={destructive ? g.t("scope_delete_label") : g.t("scope_edit_label")}
            className="gap-0 overflow-hidden rounded-xl border bg-background"
            value={scope}
            onValueChange={(next) => setScope(next as RecurrenceScope)}
          >
            {scopes.map((value) => (
              <Label
                key={value}
                className="cursor-pointer gap-3 px-3.5 py-3 font-normal transition-colors not-first:border-t hover:bg-accent/40 has-data-checked:bg-accent/70"
              >
                <Radio value={value} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-sm text-foreground">
                    {g.t(LABELS[value])}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {g.t(HINTS[action][value])}
                  </span>
                </span>
                <Strip scope={value} action={action} active={scope === value} />
              </Label>
            ))}
          </RadioGroup>
        </DialogPanel>

        <DialogFooter variant="bare">
          <Button variant="outline" size="sm" onClick={dismiss}>
            {g.t("scope_cancel")}
          </Button>
          <Button
            size="sm"
            variant={destructive ? "destructive" : "default"}
            onClick={confirm}
          >
            {g.t(CONFIRM[action][scope])}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
