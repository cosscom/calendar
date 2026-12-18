import { Asterisk, X } from "lucide-react";
import type { ReactElement } from "react";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { cn } from "../lib/utils";
import {
  attendeeLabel,
  attendeeStatus,
  avatarHue,
  initialsFor,
  statusLabel,
} from "../lib/attendees";
import type { Attendee, AttendeeStatus } from "../lib/event-types";
import { useKloqSettings } from "./settings-context";

const STATUS_DOT: Record<AttendeeStatus, string> = {
  accepted: "bg-success",
  declined: "bg-destructive",
  tentative: "bg-warning",
  pending: "bg-muted-foreground/40",
};

function Action({ tip, children }: { tip: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup>{tip}</TooltipPopup>
    </Tooltip>
  );
}

export interface AttendeeChipProps {
  attendee: Attendee;
  readOnly: boolean;
  /** RFC 5545 ORGANIZER */
  organizer: boolean;
  you: boolean;
  onRemove: () => void;
  /** Omit when the viewer cannot change another guest's RSVP status. */
  onCycle?: () => void;
  /** Omit when this surface cannot store an optional guest. */
  onToggleOptional?: () => void;
}

export function AttendeeChip({
  attendee,
  readOnly,
  organizer,
  you,
  onRemove,
  onCycle,
  onToggleOptional,
}: AttendeeChipProps) {
  const g = useKloqSettings();
  const hue = avatarHue(attendee.email);
  const status = attendeeStatus(attendee);
  const label = attendeeLabel(attendee);
  const reply = statusLabel(status, g.t);
  return (
    <li className="group/att flex items-center gap-2 rounded-md py-0.5 ps-2.5 pe-1 transition-colors hover:bg-accent/60">
      <span className="relative shrink-0">
        <span
          aria-hidden
          className={cn(
            "grid size-6 place-items-center rounded-full font-medium text-3xs tabular-nums",
            status === "declined" && "opacity-56",
          )}
          style={{
            backgroundColor: `color-mix(in oklab, hsl(${hue} 68% 50%) 18%, transparent)`,
            color: `color-mix(in oklab, hsl(${hue} 68% 46%) 28%, var(--foreground))`,
          }}
        >
          {initialsFor(attendee)}
        </span>
        <span
          aria-hidden
          className={cn(
            "absolute -right-px -bottom-px size-2 rounded-full ring-2 ring-card",
            STATUS_DOT[status],
          )}
        />
      </span>

      <span className="min-w-0 flex-1 leading-tight">
        <span
          className={cn(
            "block truncate text-xs text-foreground",
            status === "declined" && "line-through opacity-64",
          )}
        >
          {attendee.name ? (
            <Tooltip>
              <TooltipTrigger render={<span />}>{label}</TooltipTrigger>
              <TooltipPopup>{attendee.email}</TooltipPopup>
            </Tooltip>
          ) : (
            label
          )}
          {you ? (
            <span className="ml-1 text-3xs text-muted-foreground">{g.t("panel_guests_you")}</span>
          ) : null}
        </span>
        <span className="block truncate text-3xs text-muted-foreground">
          {organizer
            ? attendee.optional
              ? g.t("panel_guests_detail_organizer_optional", { status: reply })
              : g.t("panel_guests_detail_organizer", { status: reply })
            : attendee.optional
              ? g.t("panel_guests_detail_optional", { status: reply })
              : reply}
        </span>
      </span>

      {readOnly ? null : (
        <span className="flex items-center opacity-0 transition-opacity group-hover/att:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
          {onToggleOptional ? (
            <Action
              tip={
                attendee.optional
                  ? g.t("panel_guests_make_required")
                  : g.t("panel_guests_make_optional")
              }
            >
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={
                  attendee.optional
                    ? g.t("panel_guests_make_required_named", { guest: label })
                    : g.t("panel_guests_make_optional_named", { guest: label })
                }
                aria-pressed={attendee.optional === true}
                className={cn(
                  "text-muted-foreground",
                  attendee.optional && "text-foreground",
                )}
                onClick={onToggleOptional}
              >
                <Asterisk />
              </Button>
            </Action>
          ) : null}
          {onCycle ? (
            <Action tip={g.t("panel_guests_change_status", { status: reply })}>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={g.t("panel_guests_set_status", { guest: label, status: reply })}
                className="text-muted-foreground"
                onClick={onCycle}
              >
                <span
                  aria-hidden
                  className={cn("size-2.5 rounded-full", STATUS_DOT[status])}
                />
              </Button>
            </Action>
          ) : null}
          <Action tip={g.t("panel_guests_remove")}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={g.t("panel_guests_remove_named", { guest: label })}
              className="text-muted-foreground hover:text-destructive-foreground"
              onClick={onRemove}
            >
              <X />
            </Button>
          </Action>
        </span>
      )}
    </li>
  );
}
