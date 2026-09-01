"use client";

/** resource-gutter — the sticky left column naming each row. */

import type { Lane } from "../lib/lane";

export interface ResourceGutterProps {
  lane: Lane;
  height: number;
  width: number;
}

export function ResourceGutter({ lane, height, width }: ResourceGutterProps) {
  return (
    <div
      className="sticky left-0 z-10 flex flex-col justify-center border-r border-b border-border bg-background px-3"
      style={{ width, height, flex: "0 0 auto" }}
      data-slot="resource-gutter"
    >
      <span className="truncate text-sm font-medium">{lane.label}</span>
      {lane.sublabel ? (
        <span className="truncate text-xs text-foreground/50">{lane.sublabel}</span>
      ) : null}
    </div>
  );
}
