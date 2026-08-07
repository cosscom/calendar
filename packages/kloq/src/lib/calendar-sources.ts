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
import {
  DEFAULT_EVENT_COLOR,
  type CalEvent,
  type EventColor,
} from "./calendar-types";

/**
 * A calendar's colour is a palette key, not a free hex string.
 *
 * Deliberate: the whole point of source colours is that an event drawn from
 * this calendar looks like every other event, tinted through the same
 * `EVENT_COLORS` table and therefore correct in all 14 themes and both
 * schemes. A raw `#rrggbb` would have to be re-derived for tint/bar/text/ring
 * and would be the one hardcoded colour in the codebase.
 */
export type CalendarColor = EventColor;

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
  /**
   * Human name for the provider — `"Google Calendar"`, `"Microsoft 365"`.
   * Falls back to {@link provider} when absent, so this is purely an
   * upgrade: a host that only sets `provider: "google"` still renders.
   */
  providerLabel?: string;
  /**
   * An avatar for the account. A URL or a `data:` URI — **not** a React node,
   * because this object is registered from a plain function call and has to
   * stay serialisable (it's the same object a host may persist or send over
   * the wire). The provider *icon* is chosen from {@link provider} by the UI.
   */
  avatarUrl?: string;
  /**
   * Default conferencing for events created on this account — an id from the
   * host's own list, matched against {@link ConferencingProvider.id}.
   *
   * Per-account rather than global because that's the truth: your work
   * account makes Teams links and your personal one makes Meet links, and a
   * single global setting makes one of them wrong every time.
   *
   * Nothing in the package creates a conferencing link. This records the
   * *intent*; the host's create path reads it and mints whatever it mints.
   */
  defaultConferencing?: string;
  /**
   * Which calendar in this account new events land on. An id that isn't in
   * this account is ignored — see {@link accountDefaultCalendar}.
   */
  defaultCalendarId?: string;
  /**
   * The account new events belong to when nothing else decides. At most one
   * should carry it; {@link setDefaultAccount} maintains that.
   */
  isDefault?: boolean;
}

/**
 * A conferencing option a host offers — Meet, Zoom, Teams, "no conferencing".
 *
 * A plain `{ id, label }` pair, registered nowhere: conferencing is entirely
 * the host's business (it owns the OAuth, the link minting and the rules
 * about which account may use which), so the package models only the *choice*
 * and stores it as a string id on the account.
 */
export interface ConferencingProvider {
  id: string;
  label: string;
}

/**
 * A reasonable starting list. Exported so the settings dialog has something
 * to render out of the box; a host passes its own and this is never used.
 * `"none"` is first and is the absence of conferencing, not a provider.
 */
export const CONFERENCING_PROVIDERS: readonly ConferencingProvider[] = [
  { id: "none", label: "No conferencing" },
  { id: "google-meet", label: "Google Meet" },
  { id: "zoom", label: "Zoom" },
  { id: "teams", label: "Microsoft Teams" },
];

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

/* ── account-level mutations ───────────────────────────────────────── */

/**
 * Replace one account in place, preserving its slot. Returns whether anything
 * changed, so the callers below can skip a pointless emit.
 */
function patchAccount(
  id: string,
  patch: Partial<Omit<CalendarAccount, "id">>,
): boolean {
  const a = accounts.get(id);
  if (!a) return false;
  const next = { ...a, ...patch };
  if (Object.entries(patch).every(([k, v]) => a[k as keyof CalendarAccount] === v))
    return false;
  accounts.set(id, next);
  emit();
  return true;
}

/** Set (or clear, with `undefined`) an account's default conferencing. */
export function setAccountConferencing(
  accountId: string,
  conferencing: string | undefined,
): void {
  patchAccount(accountId, { defaultConferencing: conferencing });
}

/**
 * Set the calendar new events land on within an account.
 *
 * Refuses a calendar that belongs to a different account or is read-only:
 * both would produce events the UI immediately refuses to edit, and the fix
 * would be invisible from the settings row that caused it.
 */
export function setAccountDefaultCalendar(
  accountId: string,
  calendarId: string,
): void {
  const cal = sources.get(calendarId);
  if (!cal || cal.accountId !== accountId || cal.readOnly) return;
  patchAccount(accountId, { defaultCalendarId: calendarId });
}

/** Make `id` the default account, clearing the flag everywhere else. */
export function setDefaultAccount(id: string): void {
  const target = accounts.get(id);
  if (!target || target.isDefault) return;
  for (const [key, a] of accounts)
    if (a.isDefault) accounts.set(key, { ...a, isDefault: false });
  accounts.set(id, { ...target, isDefault: true });
  emit();
}

/**
 * Drop an account **and every calendar under it** — what the teardown's
 * "Disconnect" does.
 *
 * The cascade is the point: leaving orphaned calendars behind would keep
 * their events on the grid under a synthesised placeholder heading, which
 * looks exactly like a bug. Events themselves are untouched — they're the
 * host's data, and `isEventVisible` already treats an unregistered
 * `calendarId` as visible, so nothing vanishes from the grid without the
 * host deciding it should.
 *
 * Returns the calendar ids it removed, so a host can decide what to do with
 * their events.
 */
export function disconnectAccount(id: string): string[] {
  const removed: string[] = [];
  for (const [key, s] of sources)
    if (s.accountId === id) {
      sources.delete(key);
      removed.push(key);
    }
  const hadAccount = accounts.delete(id);
  if (hadAccount || removed.length > 0) emit();
  return removed;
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
 * **The event's own colour wins; its calendar's is the fallback; the default
 * is the last resort.** That order is the one a user can predict: a colour you
 * picked on an event stays picked, and a calendar tints everything you did not
 * pick a colour for.
 *
 * It used to be the other way round, because `CalEvent.color` was required and
 * therefore never "unset" — under which a calendar-last rule would have meant
 * a source colour applied to nothing. `color` is optional now (see
 * `CalEventCore`), so absence is expressible and the natural order is the
 * correct one. The cost of the old order was real: with every event on a
 * registered calendar, the panel's five swatches wrote to the store and
 * changed nothing on the grid.
 *
 * An event with no `calendarId`, or one pointing at a calendar nobody
 * registered, keeps its own colour. Never returns `undefined`, so a caller
 * can index `EVENT_COLORS` with the result directly.
 */
export function resolveEventColor(
  event: Pick<CalEvent, "color" | "calendarId">,
  sources: readonly CalendarSource[],
): CalendarColor {
  return (
    event.color ??
    findCalendar(sources, event.calendarId)?.color ??
    DEFAULT_EVENT_COLOR
  );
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

/* ── account-level pure helpers ────────────────────────────────────── */

/** The account with this id, or `undefined`. */
export function findAccount(
  accounts: readonly CalendarAccount[],
  id: string | undefined,
): CalendarAccount | undefined {
  if (!id) return undefined;
  return accounts.find((a) => a.id === id);
}

/**
 * The account new events belong to: the flagged default, else the first one.
 * `undefined` only when nothing is registered.
 */
export function defaultAccount(
  accounts: readonly CalendarAccount[],
): CalendarAccount | undefined {
  return accounts.find((a) => a.isDefault) ?? accounts[0];
}

/**
 * The calendar new events land on *within one account*.
 *
 * In order: the account's `defaultCalendarId` (if it still names a writable
 * calendar in this account), then the calendar flagged `isDefault`, then the
 * first writable visible one. The same cascade as `defaultCalendar`, scoped —
 * an account whose default calendar was deleted still has a sensible answer.
 */
export function accountDefaultCalendar(
  account: CalendarAccount,
  sources: readonly CalendarSource[],
): CalendarSource | undefined {
  const mine = sources.filter((s) => s.accountId === account.id && !s.readOnly);
  const named = mine.find((s) => s.id === account.defaultCalendarId);
  return named ?? mine.find((s) => s.isDefault) ?? mine.find(isVisible) ?? mine[0];
}

/**
 * Where a new event lands once accounts are in play.
 *
 * The default account's default calendar wins; everything else falls back to
 * {@link defaultCalendar}, which is the pre-accounts behaviour untouched. So
 * a host that registers no accounts (or flags no default account) gets
 * exactly what it got before.
 */
export function resolveDefaultCalendar(
  accounts: readonly CalendarAccount[],
  sources: readonly CalendarSource[],
): CalendarSource | undefined {
  const account = accounts.find((a) => a.isDefault);
  return (
    (account && accountDefaultCalendar(account, sources)) ??
    defaultCalendar(sources)
  );
}

/**
 * The `calendarId` a newly created event should carry, read off the LIVE
 * registry — `resolveDefaultCalendar(getCalendarAccounts(), …)` with the two
 * lookups already done.
 *
 * Exists because create paths are scattered: the drag engine and quick-create
 * live in `calendar-app` (which has the hook), but the grid context menu and
 * ⌘K's quick add commit straight to the store from components that are handed
 * neither. Threading accounts and sources down to both would be prop-drilling
 * around a module-level registry that either of them can simply read.
 *
 * `undefined` when nothing is registered, which is the no-multi-calendar case
 * and means the event carries no `calendarId` at all.
 */
export function newEventCalendarId(): string | undefined {
  return resolveDefaultCalendar(getCalendarAccounts(), getCalendarSources())?.id;
}

/** What to show for an account's provider. Never empty. */
export function providerLabel(account: CalendarAccount): string {
  return account.providerLabel || account.provider || "Calendar";
}

/**
 * The label for an account's conferencing choice, or `undefined` when it has
 * none. An id nobody offers renders as itself rather than disappearing — a
 * host that removed a provider should be able to see what's still pointing
 * at it.
 */
export function conferencingLabel(
  account: CalendarAccount,
  providers: readonly ConferencingProvider[] = CONFERENCING_PROVIDERS,
): string | undefined {
  const id = account.defaultConferencing;
  if (!id) return undefined;
  return providers.find((p) => p.id === id)?.label ?? id;
}
