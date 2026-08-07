"use client";

/**
 * Calendar-source registration — the multi-calendar seam.
 *
 * The rule this file exists to enforce: **the component never owns
 * Google/Outlook/CalDAV auth.** It owns the *shape* of "an account has
 * calendars, a calendar has a colour and a visibility", and nothing else. A
 * host that has really connected an account registers what it found here; the
 * demo registers fakes. Neither path is privileged, and the published package
 * stays dependency-free with no OAuth flow anywhere in it.
 *
 * Mirrors `design-mode/network-sim.ts` and `lib/command-registry.ts`: a
 * module-level registry plus a subscribe hook, so registering is a plain
 * function call from an effect — no context provider, no prop threading, and
 * a returned unregister that covers exactly what the call added.
 *
 * Everything below the registry is pure and takes its data as arguments
 * (`resolveEventColor`, `filterVisibleEvents`, `defaultCalendar`,
 * `groupByAccount`), so a consumer that keeps calendars in its own store can
 * use the helpers and ignore the registry entirely.
 */

import { useCallback, useSyncExternalStore } from "react";
import type { CalEvent } from "./calendar-types";

/**
 * A calendar's colour is a palette key, not a free hex string.
 *
 * Deliberate: the whole point of source colours is that an event drawn from
 * this calendar looks like every other event, tinted through the same
 * `EVENT_COLORS` table and therefore correct in all 14 themes and both
 * schemes. A raw `#rrggbb` would have to be re-derived for tint/bar/text/ring
 * and would be the one hardcoded colour in the codebase.
 */
export type CalendarColor = CalEvent["color"];

/**
 * One connected account — an identity, not a calendar. The teardown's
 * sidebar groups by exactly this (`sean@cal.com`, `Cal.com`, …).
 */
export interface CalendarAccount {
  /** stable identity; re-registering the same id replaces it in place */
  id: string;
  /** what the group heading says — usually an email or a workspace name */
  label: string;
  /**
   * Free-text provider tag (`"google"`, `"outlook"`, `"caldav"`, `"mock"`).
   * The component never branches on this — it's for the host's own UI and
   * for a badge in the calendar list. Keeping it a `string` rather than a
   * union is the point: adding a provider must never be a package change.
   */
  provider: string;
}

/** One calendar inside an account. */
export interface CalendarSource {
  /** stable identity — this is what `CalEvent.calendarId` points at */
  id: string;
  name: string;
  /** palette key every event on this calendar is tinted with */
  color: CalendarColor;
  /** the account this calendar belongs to */
  accountId: string;
  /** shown on the grid. Absent is VISIBLE — a calendar you registered but
   *  never toggled must not silently vanish. */
  visible?: boolean;
  /** the host can't write here (a holiday feed, a shared team calendar) */
  readOnly?: boolean;
  /** new events land here. At most one should carry it; the first wins. */
  isDefault?: boolean;
}

/* ── registry ──────────────────────────────────────────────────────── */

const accounts = new Map<string, CalendarAccount>();
const sources = new Map<string, CalendarSource>();
const listeners = new Set<() => void>();

/**
 * Snapshot caches. `getCommands()` rebuilds its array on every call, which is
 * fine for a menu that reads it in an effect — but these feed
 * `useSyncExternalStore`, which compares snapshots by reference and would
 * loop forever on a fresh array. So the arrays are rebuilt on emit, not on
 * read, and stay referentially stable in between.
 */
let accountSnapshot: CalendarAccount[] = [];
let sourceSnapshot: CalendarSource[] = [];

const emit = () => {
  accountSnapshot = [...accounts.values()];
  sourceSnapshot = [...sources.values()];
  for (const l of listeners) l();
};

/**
 * Register one or more accounts. Returns an unregister covering exactly this
 * call — a one-liner from an effect, same as `registerCommands`.
 */
export function registerCalendarAccounts(
  ...items: CalendarAccount[]
): () => void {
  for (const a of items) accounts.set(a.id, a);
  emit();
  return () => {
    let changed = false;
    for (const a of items) changed = accounts.delete(a.id) || changed;
    if (changed) emit();
  };
}

/**
 * Register one or more calendars. Registration order is preserved and a
 * re-registered id keeps its original slot, so toggling a calendar's
 * visibility never makes it jump around the sidebar.
 */
export function registerCalendarSources(
  ...items: CalendarSource[]
): () => void {
  for (const s of items) sources.set(s.id, s);
  emit();
  return () => {
    let changed = false;
    for (const s of items) changed = sources.delete(s.id) || changed;
    if (changed) emit();
  };
}

/**
 * Register an account together with its calendars — the shape a provider
 * integration actually has ("I connected this account and it has these
 * calendars"). The returned unregister drops both halves.
 *
 * `accountId` is filled in from the account, so the calendars can omit it.
 */
export function registerCalendarAccount(
  account: CalendarAccount,
  ...calendars: (Omit<CalendarSource, "accountId"> &
    Partial<Pick<CalendarSource, "accountId">>)[]
): () => void {
  const offAccount = registerCalendarAccounts(account);
  const offSources = registerCalendarSources(
    ...calendars.map((c) => ({ ...c, accountId: c.accountId ?? account.id })),
  );
  return () => {
    offSources();
    offAccount();
  };
}

/** Current accounts, in registration order. Referentially stable. */
export function getCalendarAccounts(): CalendarAccount[] {
  return accountSnapshot;
}

/** Current calendars, in registration order. Referentially stable. */
export function getCalendarSources(): CalendarSource[] {
  return sourceSnapshot;
}

/** Fires whenever accounts, calendars, visibility or the default change. */
export function subscribeCalendarSources(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test/teardown helper — drops every registration. */
export function clearCalendarSources(): void {
  if (accounts.size === 0 && sources.size === 0) return;
  accounts.clear();
  sources.clear();
  emit();
}

/* ── mutations the calendar list performs ──────────────────────────── */

/**
 * Show or hide a calendar. Replaces the entry rather than mutating it, so a
 * memo keyed on the source object still invalidates.
 *
 * No-ops for an unknown id: the list can only toggle what it rendered, and a
 * host racing a re-registration shouldn't resurrect a dead calendar.
 */
export function setCalendarVisible(id: string, visible: boolean): void {
  const s = sources.get(id);
  if (!s || isVisible(s) === visible) return;
  sources.set(id, { ...s, visible });
  emit();
}

export function toggleCalendarVisible(id: string): void {
  const s = sources.get(id);
  if (s) setCalendarVisible(id, !isVisible(s));
}

/**
 * Make `id` the default calendar, clearing the flag everywhere else — the
 * invariant `defaultCalendar` relies on. A read-only calendar can't be the
 * default (new events would be unwritable), so that call is a no-op.
 */
export function setDefaultCalendar(id: string): void {
  const target = sources.get(id);
  if (!target || target.readOnly || target.isDefault) return;
  for (const [key, s] of sources)
    if (s.isDefault) sources.set(key, { ...s, isDefault: false });
  sources.set(id, { ...target, isDefault: true });
  emit();
}

/* ── React binding ─────────────────────────────────────────────────── */

/**
 * Subscribe a component to the registry. SSR-safe: the server snapshot is the
 * same array, because registration happens in an effect and there is nothing
 * registered during the server render either way.
 */
export function useCalendarSources(): {
  accounts: CalendarAccount[];
  sources: CalendarSource[];
} {
  const subscribe = useCallback(
    (l: () => void) => subscribeCalendarSources(l),
    [],
  );
  const list = useSyncExternalStore(
    subscribe,
    getCalendarSources,
    getCalendarSources,
  );
  const accts = useSyncExternalStore(
    subscribe,
    getCalendarAccounts,
    getCalendarAccounts,
  );
  return { accounts: accts, sources: list };
}

/* ── pure helpers ──────────────────────────────────────────────────── */

/** Absent `visible` means visible. */
export const isVisible = (s: Pick<CalendarSource, "visible">) =>
  s.visible !== false;

/** The calendar with this id, or `undefined`. */
export function findCalendar(
  sources: readonly CalendarSource[],
  id: string | undefined,
): CalendarSource | undefined {
  if (!id) return undefined;
  return sources.find((s) => s.id === id);
}

/**
 * The colour an event should be drawn in.
 *
 * The calendar wins when the event resolves to one, and `event.color` is the
 * fallback. That direction is forced by the model: `CalEvent.color` is
 * required, so it can never be "unset" — if the event's own colour won, a
 * source colour would never apply to anything.
 *
 * An event with no `calendarId`, or one pointing at a calendar nobody
 * registered, keeps its own colour. Never returns `undefined`, so a caller
 * can index `EVENT_COLORS` with the result directly.
 */
export function resolveEventColor(
  event: Pick<CalEvent, "color" | "calendarId">,
  sources: readonly CalendarSource[],
): CalendarColor {
  return findCalendar(sources, event.calendarId)?.color ?? event.color;
}

/** Ids of every visible calendar. */
export function visibleCalendarIds(
  sources: readonly CalendarSource[],
): Set<string> {
  return new Set(sources.filter(isVisible).map((s) => s.id));
}

/**
 * Should this event be drawn?
 *
 * Only an event assigned to a calendar that is registered *and* hidden is
 * filtered out. Unassigned events, and events pointing at an unregistered
 * calendar, always show — a component with no registered sources must render
 * exactly what it renders today, and a half-loaded account must never blank
 * the grid.
 */
export function isEventVisible(
  event: Pick<CalEvent, "calendarId">,
  sources: readonly CalendarSource[],
): boolean {
  const cal = findCalendar(sources, event.calendarId);
  return !cal || isVisible(cal);
}

/**
 * Events on visible calendars, in input order. Returns the SAME array when
 * nothing is hidden, so the common case costs no allocation and callers
 * memoising on identity don't re-project.
 */
export function filterVisibleEvents<T extends Pick<CalEvent, "calendarId">>(
  events: readonly T[],
  sources: readonly CalendarSource[],
): readonly T[] {
  const hidden = sources.filter((s) => !isVisible(s));
  if (hidden.length === 0) return events;
  const hiddenIds = new Set(hidden.map((s) => s.id));
  return events.filter((e) => !e.calendarId || !hiddenIds.has(e.calendarId));
}

/**
 * Where a newly created event should land.
 *
 * In order: the flagged default, then the first writable visible calendar,
 * then the first writable one at all. Read-only calendars are never chosen —
 * creating into one produces an event the UI immediately refuses to edit.
 * `undefined` when nothing is registered, which is the "no multi-calendar"
 * case and means the event simply carries no `calendarId`.
 */
export function defaultCalendar(
  sources: readonly CalendarSource[],
): CalendarSource | undefined {
  const writable = sources.filter((s) => !s.readOnly);
  return (
    writable.find((s) => s.isDefault) ??
    writable.find(isVisible) ??
    writable[0]
  );
}

/** `defaultCalendar(...)?.id` — what a create path actually stamps on. */
export function defaultCalendarId(
  sources: readonly CalendarSource[],
): string | undefined {
  return defaultCalendar(sources)?.id;
}

/** An account and the calendars registered under it. */
export interface CalendarAccountGroup {
  account: CalendarAccount;
  calendars: CalendarSource[];
}

/**
 * Group calendars under their accounts, accounts in registration order and
 * calendars in registration order within each.
 *
 * A calendar whose `accountId` has no registered account still renders, under
 * a synthesised placeholder account labelled with the id. Dropping it would
 * hide events with no way for the user to find out why — and registration is
 * two calls, so "calendars arrived before the account" is a real ordering.
 *
 * Accounts with no calendars are kept: "connected, still syncing" is a state
 * worth showing.
 */
export function groupByAccount(
  accounts: readonly CalendarAccount[],
  sources: readonly CalendarSource[],
): CalendarAccountGroup[] {
  const groups = new Map<string, CalendarAccountGroup>();
  for (const account of accounts)
    groups.set(account.id, { account, calendars: [] });
  for (const s of sources) {
    let g = groups.get(s.accountId);
    if (!g) {
      g = {
        account: { id: s.accountId, label: s.accountId, provider: "unknown" },
        calendars: [],
      };
      groups.set(s.accountId, g);
    }
    g.calendars.push(s);
  }
  return [...groups.values()];
}
