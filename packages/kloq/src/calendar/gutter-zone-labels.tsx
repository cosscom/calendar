"use client";

/**
 * gutter-zone-labels — the zone captions for the hour axis, rendered in the
 * STICKY header corner: the one spot that is both always visible and
 * horizontally aligned with the (scrollable) gutter below it.
 *
 * With `onPress` the labels render as a button into time-zone settings;
 * without it they are inert captions.
 */

import { useEffect, useState } from "react";
import { cn } from "../lib/utils";
import { useIsClient } from "../lib/use-is-client";
import { localZone, zoneAbbr } from "../lib/timezone";
import { useKloqSettings } from "./settings-context";
import { useGutterDate } from "./time-gutter";

export interface GutterZoneLabelsProps {
  /** The day the axis represents — one of `view.days` (see `gutterDateFor`). */
  day: Date | undefined;
  /** Present ⇒ the labels render as a button and this fires on press. */
  onPress?: () => void;
}

export function GutterZoneLabels({ day, onPress }: GutterZoneLabelsProps) {
  const g = useKloqSettings();
  const contextDay = useGutterDate();
  const isClient = useIsClient();
  const columns = g.timeZones;

  /* A bare render (a story, a test) may have neither the prop nor the
     context date. "Today" is then resolved in an effect, not during render —
     `displayNow()` in render is impure and nondeterministic on the server. */
  const [fallbackDay, setFallbackDay] = useState<Date | null>(null);
  const needsFallback = !day && !contextDay;
  const displayNow = g.displayNow;
  useEffect(() => {
    if (needsFallback) setFallbackDay(displayNow());
  }, [needsFallback, displayNow]);

  // nothing configured and nowhere to go — render the corner empty
  if (columns.length === 0 && !g.hasDisplayZone && !onPress) return null;

  /* Read at midday, not midnight: on a changeover day midnight can still be
     on the old side of the transition and the corner would say "GMT" for a
     grid drawn in BST. */
  const resolvedDay = day ?? contextDay ?? fallbackDay;
  let instant: ReturnType<typeof g.fromDisplay> | null = null;
  if (resolvedDay) {
    const d = new Date(resolvedDay);
    d.setHours(12, 0, 0, 0);
    instant = g.fromDisplay(d);
  }

  /* The main column's caption. A configured display zone is knowable on the
     server; the browser's own zone is not, so that label waits a render —
     the same rule `useIsClient` exists for. */
  const mainLabel = instant === null
    ? ""
    : g.hasDisplayZone
      ? g.zoneLabel(instant)
      : isClient
        ? zoneAbbr(instant, localZone())
        : "";

  const row =
    columns.length > 0 ? (
      <span className="flex w-full items-baseline justify-between px-2">
        {columns.map((c) => (
          <span key={c.timeZone} suppressHydrationWarning>
            {c.label ?? (instant === null ? "" : zoneAbbr(instant, c.timeZone))}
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
