"use client";

/**
 * TEMPORARY BRIDGE — delete this file once `packages/kloq/src/index.ts`
 * re-exports the multi-calendar surface.
 *
 * `lib/calendar-sources.ts` and `calendar/calendar-list.tsx` are new, and
 * `index.ts` is owned by a concurrent change, so the demo can't import them
 * from `"kloq"` yet. These are the same modules the package will export —
 * both resolve to the same files `index.ts` will point at, so there is one
 * registry, not two.
 *
 * When the export lands: delete this file and rewrite the two importers
 * (`mock-accounts.ts`, `calendar-sidebar.tsx`) to import from `"kloq"`.
 */

export * from "../../packages/kloq/src/lib/calendar-sources";
export * from "../../packages/kloq/src/lib/ics-import";
export {
  CalendarList,
  type CalendarListProps,
} from "../../packages/kloq/src/calendar/calendar-list";
