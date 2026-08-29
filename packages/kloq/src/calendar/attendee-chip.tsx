import { Asterisk, X } from "lucide-react";
import { Button } from "../ui/button";
import { cn } from "../lib/utils";
import {
  attendeeLabel,
  attendeeStatus,
  avatarHue,
  initialsFor,
  STATUS_LABEL,
} from "../lib/attendees";
import type { Attendee, AttendeeStatus } from "../lib/event-types";

const STATUS_RING: Record<AttendeeStatus, string> = {
  accepted: "bg-emerald-500",
  declined: "bg-rose-500",
  tentative: "bg-amber-500",
  pending: "bg-muted-foreground/40",
};

export function AttendeeChip({
  attendee,
  readOnly,
  organizer,
  you,
  onRemove,
  onCycle,
  onToggleOptional,
}: {
  attendee: Attendee;
  readOnly: boolean;
  /** RFC 5545 ORGANIZER */
  organizer: boolean;
  you: boolean;
  onRemove: () => void;
  onCycle: () => void;
  onToggleOptional: () => void;
}) {
  const hue = avatarHue(attendee.email);
  const status = attendeeStatus(attendee);
  const label = attendeeLabel(attendee);
  return (
    <li
      className="group/att flex items-center gap-2 rounded-md py-0.5 ps-2.5 pe-1 transition-colors hover:bg-accent/60"
      title={attendee.name ? `${attendee.name} — ${attendee.email}` : attendee.email}
    >
      <span className="relative shrink-0">
        <span
          aria-hidden
          className={cn(
            "grid size-6 place-items-center rounded-full text-[10px] font-medium tabular-nums",
            status === "declined" && "opacity-56",
          )}
          style={{
            backgroundColor: `color-mix(in oklab, hsl(${hue} 68% 50%) 18%, transparent)`,
            color: `color-mix(in oklab, hsl(${hue} 68% 46%) 72%, var(--foreground))`,
          }}
        >
          {initialsFor(attendee)}
        </span>
        <span
          aria-hidden
          className={cn(
            "absolute -right-px -bottom-px size-2 rounded-full ring-2 ring-card",
            STATUS_RING[status],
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
          {label}
          {you ? (
            <span className="ml-1 text-[10px] text-muted-foreground">you</span>
          ) : null}
        </span>
        <span className="block truncate text-[10px] text-muted-foreground">
          {STATUS_LABEL[status]}
          {organizer ? " · Organiser" : ""}
          {attendee.optional ? " · Optional" : ""}
        </span>
      </span>

      {readOnly ? null : (
        <span className="flex items-center opacity-0 transition-opacity group-hover/att:opacity-100 focus-within:opacity-100">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={
              attendee.optional
                ? `Mark ${label} as required`
                : `Mark ${label} as optional`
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
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Set RSVP for ${label} — currently ${STATUS_LABEL[status]}`}
            className="text-muted-foreground"
            onClick={onCycle}
          >
            <span
              aria-hidden
              className={cn("size-2.5 rounded-full", STATUS_RING[status])}
            />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${label}`}
            className="text-muted-foreground hover:text-destructive-foreground"
            onClick={onRemove}
          >
            <X />
          </Button>
        </span>
      )}
    </li>
  );
}
