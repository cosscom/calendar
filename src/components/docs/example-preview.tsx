"use client";

import { lazy, Suspense, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { exampleBySlug } from "./examples/registry";

const LOADERS: Record<string, () => Promise<{ default: ComponentType }>> = {
  "booking-page": () => import("./examples/booking-page"),
  "team-schedule": () => import("./examples/team-schedule"),
  "room-booking": () => import("./examples/room-booking"),
  // lives in the registry, where `npx shadcn add` reads it; the docs render that same source
  "appointment-book": () => import("@/registry/appointment-book/appointment-book"),
  "shift-roster": () => import("./examples/shift-roster"),
  "conference-agenda": () => import("./examples/conference-agenda"),
  "theme-gallery": () => import("./examples/theme-gallery"),
  "swap-components": () => import("./examples/swap-components"),
  "compose-pieces": () => import("./examples/compose-pieces"),
  "app-shell": () => import("./examples/app-shell"),
  "server-sync": () => import("./examples/server-sync"),
  "range-fetching": () => import("./examples/range-fetching"),
  "url-state": () => import("./examples/url-state"),
  "custom-persistence": () => import("./examples/custom-persistence"),
  "ics-import-export": () => import("./examples/ics-import-export"),
  "custom-event-block": () => import("./examples/custom-event-block"),
  "multi-timezone": () => import("./examples/multi-timezone"),
  "linked-calendars": () => import("./examples/linked-calendars"),
  "recurring-events": () => import("./examples/recurring-events"),
  "commands-and-keys": () => import("./examples/commands-and-keys"),
  "quick-add-planner": () => import("./examples/quick-add-planner"),
};

const COMPONENTS = Object.fromEntries(
  Object.entries(LOADERS).map(([slug, load]) => [slug, lazy(load)]),
) as Record<string, ComponentType>;

export function ExamplePreview({ name }: { name: string }) {
  const Component = COMPONENTS[name];
  if (!Component) return null;
  return (
    <Suspense
      fallback={
        <div
          className={cn(
            "grid place-items-center bg-muted/32 font-mono text-xs text-muted-foreground",
            // as tall as what replaces it, so nothing below the frame moves when the example arrives
            exampleBySlug(name)?.placeholder ?? "min-h-136",
          )}
        >
          loading
        </div>
      }
    >
      <Component />
    </Suspense>
  );
}
