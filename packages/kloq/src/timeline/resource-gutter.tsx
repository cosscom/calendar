"use client";

/** resource-gutter — the sticky left column naming each row. */

import { memo } from "react";
import { useKloqSettings } from "../calendar/settings-context";
import { cn } from "../lib/utils";
import type { ResourceGutterProps } from "../calendar/slot-types";

export type { ResourceGutterProps } from "../calendar/slot-types";

export const ResourceGutter = memo(function ResourceGutter({
  lane,
  height,
  width,
  narrow = false,
}: ResourceGutterProps) {
  const g = useKloqSettings();
  return (
    <div
      className={cn(
        "sticky left-0 z-50 flex shrink-0 flex-col justify-center gap-0.5 border-r border-b border-border bg-background",
        narrow ? "px-2" : "px-3",
      )}
      style={{ width, height }}
      title={
        lane.sublabel
          ? g.t("timeline_lane_title", { lane: lane.label, detail: lane.sublabel })
          : lane.label
      }
      data-slot="resource-gutter"
      data-narrow={narrow || undefined}
    >
      <span
        className={cn(
          "font-medium text-foreground",
          narrow ? "line-clamp-2 text-xs leading-tight wrap-anywhere" : "truncate text-sm",
        )}
      >
        {lane.label}
      </span>
      {lane.sublabel && !narrow ? (
        <span className="truncate text-xs text-muted-foreground">{lane.sublabel}</span>
      ) : null}
    </div>
  );
});
