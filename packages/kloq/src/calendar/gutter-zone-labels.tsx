"use client";

/**
 * gutter-zone-labels — the zone captions for the hour axis, rendered in the
 * STICKY header corner rather than inside the scrollable canvas.
 *
 * They used to live at the top of the gutter itself, which is inside the
 * scroll container — so the moment the grid was scrolled anywhere useful,
 * three columns of times sat under the all-day bar with nothing saying which
 * zone was which. The header corner is the one spot that is both always
 * visible and horizontally aligned with the gutter below it.
 *
 * With `onPress` the labels double as the way INTO time-zone settings: the
 * row renders as a real button and the host opens whatever surface edits
 * `displayTimeZone` / `timeZones`. Without it they are inert captions, and a
 * host with neither zones nor a handler gets nothing at all — exactly the
 * corner the calendar always had.
 */

import { cn } from "../lib/utils";
import { useIsClient } from "../lib/use-is-client";
import { localZone, zoneAbbr } from "../lib/timezone";
import { useKloqSettings } from "./settings-context";

export interface GutterZoneLabelsProps {
  /** The day the axis represents — one of `view.days` (see `gutterDateFor`). */
  day: Date | undefined;
  /** Present ⇒ the labels render as a button and this fires on press. */
  onPress?: () => void;
}

export function GutterZoneLabels({ day, onPress }: GutterZoneLabelsProps) {
  const g = useKloqSettings();
  const isClient = useIsClient();
  const columns = g.timeZones;

  // nothing configured and nowhere to go — render the corner empty
  if (columns.length === 0 && !g.hasDisplayZone && !onPress) return null;

  /* Read at midday, not midnight: on a changeover day midnight can still be
     on the old side of the transition and the corner would say "GMT" for a
     grid drawn in BST. `undefined` day (a bare render) falls back to today
     on the display zone's clock. */
  const d = day ? new Date(day) : g.displayNow();
  d.setHours(12, 0, 0, 0);
  const instant = g.fromDisplay(d);

  /* The main column's caption. A configured display zone is knowable on the
     server; the browser's own zone is not, so that label waits a render —
     the same rule `useIsClient` exists for. */
  const mainLabel = g.hasDisplayZone
    ? g.zoneLabel(instant)
    : isClient
      ? zoneAbbr(instant, localZone())
      : "";

  const row =
    columns.length > 0 ? (
      <span className="flex w-full items-baseline justify-between px-2">
        {columns.map((c) => (
          <span key={c.timeZone} suppressHydrationWarning>
            {c.label ?? zoneAbbr(instant, c.timeZone)}
          </span>
        ))}
        <span suppressHydrationWarning>{mainLabel}</span>
      </span>
    ) : (
      <span
        suppressHydrationWarning
        className="flex w-full justify-end pr-2.5"
      >
        {mainLabel}
      </span>
    );

  const caption =
    "text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50";

  if (!onPress) {
    return (
      <span aria-hidden className={cn("select-none", caption)}>
        {row}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label="Change time zones"
      title="Time zones"
      className={cn(
        caption,
        "cursor-pointer rounded-sm outline-none transition-colors",
        "hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {row}
    </button>
  );
}
