"use client";

/**
 * The sidebar calendar list — accounts grouped, each calendar a colour dot, a
 * name and a visibility toggle, with a Default badge and a lock on read-only
 * feeds. The surface Notion Calendar's sidebar has, drawn off
 * `lib/calendar-sources.ts`.
 *
 * **Standalone by construction.** The sidebar it eventually belongs in
 * doesn't exist yet (roadmap item 2 splits the app chrome out of the
 * component), so this renders anywhere: drop it in a `<aside>`, a popover, or
 * a settings dialog and it works. It reads the registry by default and takes
 * `accounts`/`sources` props when a host would rather own the data — the same
 * controlled/uncontrolled split the store uses.
 *
 * Nothing renders when nothing is registered, matching the network-sim rule:
 * a component with no calendar sources should look exactly like it does today.
 */

import * as React from "react";
import {
  Building2,
  Calendar as CalendarIcon,
  Check,
  Globe,
  Lock,
  Mail,
  Unplug,
} from "lucide-react";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "./event-block";
import {
  accountDefaultCalendar,
  conferencingLabel,
  CONFERENCING_PROVIDERS,
  disconnectAccount,
  groupByAccount,
  isVisible,
  providerLabel,
  setAccountConferencing,
  setAccountDefaultCalendar,
  setCalendarVisible,
  setDefaultAccount,
  setDefaultCalendar,
  useCalendarSources,
  type CalendarAccount,
  type CalendarSource,
  type ConferencingProvider,
} from "../lib/calendar-sources";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/**
 * Provider → icon. Deliberately a lookup with a fallback rather than a
 * required field on `CalendarAccount`: a provider the package has never heard
 * of must render as a calendar, not as a hole. The account object stays
 * serialisable (no React nodes in the registry) and the icon is a rendering
 * decision made here, where the theme is.
 */
const PROVIDER_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  google: Mail,
  gmail: Mail,
  outlook: Building2,
  microsoft: Building2,
  office365: Building2,
  caldav: Globe,
  ical: Globe,
  icloud: Globe,
};

/**
 * Declared at module scope, not derived inside the header: a component looked
 * up during render is a *new* component identity every time, which resets its
 * state on each render. Here the lookup happens inside a stable component.
 */
function ProviderIcon({
  provider,
  className,
}: {
  provider: string;
  className?: string;
}): React.ReactElement {
  const Icon = PROVIDER_ICONS[provider.toLowerCase()] ?? CalendarIcon;
  return <Icon className={className} />;
}

export interface CalendarListProps {
  /** Accounts to render. Omit to read the registry. */
  accounts?: CalendarAccount[];
  /** Calendars to render. Omit to read the registry. */
  sources?: CalendarSource[];
  /**
   * A calendar's visibility was toggled. Omit and the list writes straight
   * back to the registry, which is what makes it work with no wiring at all.
   */
  onToggleVisible?: (id: string, visible: boolean) => void;
  /** A calendar was made the default. Omit → the registry. */
  onSetDefault?: (id: string) => void;
  /**
   * Show the "make default" affordance on writable calendars. Off for a
   * read-only host that has its own settings surface for it.
   */
  allowSetDefault?: boolean;
  /**
   * Render the account-management chrome: the default-conferencing picker,
   * "make this the default account", and Disconnect.
   *
   * Off by default, because a *sidebar* is a place to see and hide calendars,
   * and putting an irreversible Disconnect one stray click from a visibility
   * toggle is how people lose accounts. The settings dialog turns it on.
   */
  accountActions?: boolean;
  /**
   * Conferencing options offered per account. Defaults to
   * `CONFERENCING_PROVIDERS`; a host that mints real links passes its own.
   */
  conferencing?: readonly ConferencingProvider[];
  /** An account's default conferencing changed. Omit → the registry. */
  onSetAccountConferencing?: (accountId: string, conferencing: string) => void;
  /** An account was made the default. Omit → the registry. */
  onSetDefaultAccount?: (accountId: string) => void;
  /**
   * Disconnect was pressed.
   *
   * Omit and the list drops the account and its calendars from the registry —
   * which is the *right* default for a mock, and the wrong one for a host
   * with a real OAuth token to revoke. There is no confirmation step here:
   * confirming is a product decision (and `RecurrenceScopeDialog` shows what
   * the house style for one looks like), so a host that needs one implements
   * this and asks.
   */
  onDisconnectAccount?: (accountId: string) => void;
  /** Section heading; pass `null` for none. Default "Calendars". */
  heading?: React.ReactNode;
  /** Rendered when nothing is registered. Default: render nothing at all. */
  empty?: React.ReactNode;
  className?: string;
}

export function CalendarList({
  accounts,
  sources,
  onToggleVisible,
  onSetDefault,
  allowSetDefault = true,
  accountActions = false,
  conferencing = CONFERENCING_PROVIDERS,
  onSetAccountConferencing,
  onSetDefaultAccount,
  onDisconnectAccount,
  heading = "Calendars",
  empty = null,
  className,
}: CalendarListProps): React.ReactElement | null {
  // Always subscribe: a conditional hook isn't allowed, and an unused
  // subscription to an empty registry costs one closure.
  const registry = useCalendarSources();
  const resolvedAccounts = accounts ?? registry.accounts;
  const resolvedSources = sources ?? registry.sources;

  const groups = React.useMemo(
    () => groupByAccount(resolvedAccounts, resolvedSources),
    [resolvedAccounts, resolvedSources],
  );

  const toggle = React.useCallback(
    (cal: CalendarSource) => {
      const next = !isVisible(cal);
      if (onToggleVisible) onToggleVisible(cal.id, next);
      else setCalendarVisible(cal.id, next);
    },
    [onToggleVisible],
  );

  const makeDefault = React.useCallback(
    (cal: CalendarSource) => {
      // Two defaults move together on purpose: "new events land here" is one
      // idea, and the account-scoped and global flags are two views of it.
      // Setting only one leaves the sidebar badge and the create path
      // disagreeing, which is unfalsifiable from the UI.
      if (onSetDefault) onSetDefault(cal.id);
      else {
        setDefaultCalendar(cal.id);
        setAccountDefaultCalendar(cal.accountId, cal.id);
      }
    },
    [onSetDefault],
  );

  const setConferencing = React.useCallback(
    (accountId: string, id: string) => {
      if (onSetAccountConferencing) onSetAccountConferencing(accountId, id);
      else setAccountConferencing(accountId, id);
    },
    [onSetAccountConferencing],
  );

  const makeDefaultAccount = React.useCallback(
    (accountId: string) => {
      if (onSetDefaultAccount) onSetDefaultAccount(accountId);
      else setDefaultAccount(accountId);
    },
    [onSetDefaultAccount],
  );

  const disconnect = React.useCallback(
    (accountId: string) => {
      if (onDisconnectAccount) onDisconnectAccount(accountId);
      else disconnectAccount(accountId);
    },
    [onDisconnectAccount],
  );

  if (groups.length === 0) return empty === null ? null : <>{empty}</>;

  return (
    <div
      data-craft="calendar-list"
      data-craft-label="Accounts → calendars"
      className={cn("flex flex-col gap-3 text-sm", className)}
    >
      {heading !== null && (
        <h2 className="font-heading px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {heading}
        </h2>
      )}

      {groups.map((group) => (
        <section
          key={group.account.id}
          aria-label={group.account.label}
          data-craft="calendar-account"
          className="group/account flex flex-col gap-1"
        >
          <AccountHeader
            account={group.account}
            calendars={group.calendars}
            actions={accountActions}
            conferencing={conferencing}
            onSetConferencing={setConferencing}
            onMakeDefault={makeDefaultAccount}
            onDisconnect={disconnect}
          />

          {group.calendars.length === 0 ? (
            <p className="px-1 py-1 text-xs text-muted-foreground">
              No calendars
            </p>
          ) : (
            <ul className="flex flex-col">
              {group.calendars.map((cal) => (
                <CalendarRow
                  key={cal.id}
                  calendar={cal}
                  onToggle={toggle}
                  onMakeDefault={allowSetDefault ? makeDefault : undefined}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

/**
 * The account heading — an identity, not a calendar.
 *
 * The teardown puts the *account* above its calendars with its own avatar,
 * its own Default badge and its own conferencing, because that's where those
 * things actually live: you don't connect a calendar, you connect an account
 * that happens to have five of them.
 */
function AccountHeader({
  account,
  calendars,
  actions,
  conferencing,
  onSetConferencing,
  onMakeDefault,
  onDisconnect,
}: {
  account: CalendarAccount;
  calendars: CalendarSource[];
  actions: boolean;
  conferencing: readonly ConferencingProvider[];
  onSetConferencing: (accountId: string, id: string) => void;
  onMakeDefault: (accountId: string) => void;
  onDisconnect: (accountId: string) => void;
}): React.ReactElement {
  const conference = conferencingLabel(account, conferencing);
  const landing = accountDefaultCalendar(account, calendars);

  return (
    <header className="flex flex-col gap-1 px-1">
      <div className="flex items-center gap-2">
        {account.avatarUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element -- the package
             has no framework; a host that wants next/image passes a slot. */
          <img
            src={account.avatarUrl}
            alt=""
            className="size-5 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="flex size-5 shrink-0 items-center justify-center rounded-full border text-muted-foreground"
          >
            <ProviderIcon provider={account.provider} className="size-3" />
          </span>
        )}

        <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
          {account.label}
        </span>

        {account.isDefault && (
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="shrink-0 rounded-full border px-1.5 py-px text-[10px] text-muted-foreground">
                  Default
                </span>
              }
            />
            <TooltipPopup>
              New events land in this account
              {landing ? ` — ${landing.name}` : ""}
            </TooltipPopup>
          </Tooltip>
        )}

        {actions && !account.isDefault && (
          <button
            type="button"
            onClick={() => onMakeDefault(account.id)}
            className="shrink-0 cursor-pointer rounded-full px-1.5 py-px text-[10px] text-muted-foreground opacity-0 transition-opacity outline-none hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/account:opacity-100"
          >
            Set default
          </button>
        )}

        {actions && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={`Disconnect ${account.label}`}
                  onClick={() => onDisconnect(account.id)}
                  className="shrink-0 cursor-pointer rounded-md p-1 text-muted-foreground opacity-0 transition-[opacity,color] outline-none hover:text-destructive focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/account:opacity-100"
                >
                  <Unplug className="size-3.5" />
                </button>
              }
            />
            <TooltipPopup>Disconnect — removes its calendars</TooltipPopup>
          </Tooltip>
        )}

        {!actions && (
          <span className="shrink-0 text-[10px] text-muted-foreground uppercase">
            {providerLabel(account)}
          </span>
        )}
      </div>

      {actions ? (
        <div className="flex flex-wrap items-center gap-1.5 pl-7">
          <span className="text-[11px] text-muted-foreground">
            {providerLabel(account)} ·
          </span>
          <SegmentedChoice
            label={`Default conferencing for ${account.label}`}
            options={conferencing}
            value={account.defaultConferencing ?? conferencing[0]?.id}
            onChange={(id) => onSetConferencing(account.id, id)}
          />
        </div>
      ) : (
        conference && (
          <span className="pl-7 text-[11px] text-muted-foreground">
            {conference}
          </span>
        )
      )}
    </header>
  );
}

/**
 * A radiogroup built out of buttons.
 *
 * There is no Select and no RadioGroup in the primitives this package ships,
 * and that turns out to be fine: with four options a segmented control is
 * *better* than a select — every choice is visible, it's one click instead of
 * two, and it needs no portal. The accessibility contract is the thing to get
 * right, so it's a real `radiogroup`/`radio` pair with `aria-checked`, the
 * same shape `design-mode-overlay.tsx` uses for its scheme picker.
 */
export function SegmentedChoice<T extends { id: string; label: string }>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly T[];
  value: string | undefined;
  onChange: (id: string) => void;
  className?: string;
}): React.ReactElement {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "inline-flex flex-wrap items-center rounded-md border p-0.5",
        className,
      )}
    >
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.id)}
            className={cn(
              "cursor-pointer rounded-[5px] px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors outline-none",
              "hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              active && "bg-accent text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function CalendarRow({
  calendar,
  onToggle,
  onMakeDefault,
}: {
  calendar: CalendarSource;
  onToggle: (cal: CalendarSource) => void;
  onMakeDefault?: (cal: CalendarSource) => void;
}): React.ReactElement {
  const visible = isVisible(calendar);
  const swatch = EVENT_COLORS[calendar.color];

  return (
    <li className="group/cal flex items-center gap-1">
      {/*
        The whole row is the toggle. `role="checkbox"` rather than a Switch:
        a list of eight switches reads as a settings form, and the affordance
        people expect here — the one every calendar app ships — is a colour
        dot that empties out when the calendar is off.
      */}
      <button
        type="button"
        role="checkbox"
        aria-checked={visible}
        onClick={() => onToggle(calendar)}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left outline-none transition-colors",
          "hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
            visible ? "border-transparent" : "bg-transparent",
          )}
          style={{
            // the palette key resolved through the same table event blocks
            // use, so a calendar's colour is exactly its events' colour
            backgroundColor: visible ? swatch.solid : undefined,
            borderColor: visible ? undefined : swatch.solid,
          }}
        >
          {visible && (
            <Check className="size-2.5 text-white" strokeWidth={3.5} />
          )}
        </span>

        <span
          className={cn(
            "truncate transition-colors",
            visible ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {calendar.name}
        </span>

        {calendar.readOnly && (
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="shrink-0 text-muted-foreground">
                  <Lock className="size-3" aria-label="Read-only" />
                </span>
              }
            />
            <TooltipPopup>
              Read-only — events can&rsquo;t be edited here
            </TooltipPopup>
          </Tooltip>
        )}
      </button>

      {calendar.isDefault ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="shrink-0 rounded-full border px-1.5 py-px text-[10px] text-muted-foreground">
                Default
              </span>
            }
          />
          <TooltipPopup>New events land here</TooltipPopup>
        </Tooltip>
      ) : (
        onMakeDefault &&
        !calendar.readOnly && (
          <button
            type="button"
            onClick={() => onMakeDefault(calendar)}
            // present for keyboard and screen readers at all times; only
            // *visible* on hover/focus, so the list stays quiet at rest
            className="shrink-0 cursor-pointer rounded-full px-1.5 py-px text-[10px] text-muted-foreground opacity-0 transition-opacity outline-none hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/cal:opacity-100"
          >
            Set default
          </button>
        )
      )}
    </li>
  );
}
