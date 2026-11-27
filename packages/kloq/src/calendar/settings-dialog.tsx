"use client";

/**
 * The settings dialog — General, Calendar accounts, Conferencing, Notifications.
 * Fully controlled: a `value`/`onChange` pair over a plain {@link KloqPreferences}.
 */

import * as React from "react";
import { Bell, CalendarCog, Settings2, Video } from "lucide-react";
import { cn } from "../lib/utils";
import {
  conferencingName,
  CONFERENCING_PROVIDERS,
  defaultAccount,
  providerLabel,
  setAccountConferencing,
  useCalendarSources,
  type CalendarAccount,
  type CalendarSource,
  type ConferencingProvider,
} from "../lib/calendar-sources";
import { dateFormatter } from "../lib/date-format";
import { CalendarList } from "./calendar-list";
import { SectionLabel } from "./panel-rows";
import { useKloqSettings } from "./settings-context";
import { useReturnFocus } from "./use-return-focus";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { SegmentedControl, SegmentedControlItem } from "../ui/segmented-control";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Separator } from "../ui/separator";
import { Switch } from "../ui/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../ui/tabs";

/** Which day a week starts on. `0` Sunday, `1` Monday, `6` Saturday. */
export type WeekStart = 0 | 1 | 6;

/** What the arrow keys move by: `"range"` steps a whole visible range, `"day"` one day. */
export type NavigationKeys = "range" | "day";

/** Everything the dialog edits. Flat, serialisable, nothing optional. */
export interface KloqPreferences {
  /** show Saturday and Sunday columns */
  showWeekends: boolean;
  /** show events you've declined */
  showDeclinedEvents: boolean;
  /** ISO week numbers in the gutter */
  showWeekNumbers: boolean;
  weekStartsOn: WeekStart;
  navigationKeys: NavigationKeys;
  /** BCP 47 tag, or `""` for "follow the system" */
  language: string;

  /** the host may show desktop notifications at all */
  desktopNotifications: boolean;
  /** fire an alert before each event */
  eventReminders: boolean;
  /** the offset a host can stamp on new events, in minutes */
  defaultReminderMinutes: number;
  /** a once-a-morning summary of the day */
  dailyAgenda: boolean;
}

/** The values a host starts from. Matches `<Kloq>`'s own defaults. */
export const DEFAULT_PREFERENCES: KloqPreferences = {
  showWeekends: true,
  showDeclinedEvents: true,
  showWeekNumbers: false,
  weekStartsOn: 1,
  navigationKeys: "range",
  language: "",
  desktopNotifications: false,
  eventReminders: true,
  defaultReminderMinutes: 10,
  dailyAgenda: false,
};

/**
 * Languages the built-in picker offers. A host passes its own. Each reads in
 * its own language; only "System" follows the calendar's.
 */
export const LANGUAGE_OPTIONS: readonly { id: string; label: string }[] = [
  { id: "", label: "System" },
  { id: "en-US", label: "English (US)" },
  { id: "en-GB", label: "English (UK)" },
  { id: "de-DE", label: "Deutsch" },
  { id: "fr-FR", label: "Français" },
];

// the English is what prints when the host set no locale
const WEEK_START_OPTIONS = [
  { id: "0", label: "Sunday" },
  { id: "1", label: "Monday" },
  { id: "6", label: "Saturday" },
] as const;

const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: "long" };

function weekStartOptions(locale: string | undefined): readonly { id: string; label: string }[] {
  if (!locale) return WEEK_START_OPTIONS;
  const fmt = dateFormatter(locale, WEEKDAY);
  // 4 January 2026 is a Sunday
  return WEEK_START_OPTIONS.map((o) => ({
    id: o.id,
    label: fmt.format(new Date(2026, 0, 4 + Number(o.id))),
  }));
}

const NAVIGATION_OPTIONS: readonly {
  id: NavigationKeys;
  label: `settings_arrow_keys_${NavigationKeys}`;
}[] = [
  { id: "range", label: "settings_arrow_keys_range" },
  { id: "day", label: "settings_arrow_keys_day" },
];

const REMINDER_MINUTES = [0, 5, 10, 15, 30] as const;

/** The dialog's four panes, in order. */
export type SettingsSection =
  | "general"
  | "accounts"
  | "conferencing"
  | "notifications";

const SECTIONS: {
  id: SettingsSection;
  label: `settings_section_${SettingsSection}`;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "general", label: "settings_section_general", icon: Settings2 },
  { id: "accounts", label: "settings_section_accounts", icon: CalendarCog },
  { id: "conferencing", label: "settings_section_conferencing", icon: Video },
  { id: "notifications", label: "settings_section_notifications", icon: Bell },
];

export interface SettingsDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The current preferences. Fully controlled — no shadow copy. */
  value: KloqPreferences;
  /** A preference changed. The whole object, so a host can persist one blob. */
  onChange: (next: KloqPreferences) => void;

  /** Accounts to render. Omit to read the calendar-source registry. */
  accounts?: CalendarAccount[];
  /** Calendars to render. Omit to read the registry. */
  sources?: CalendarSource[];
  /** Conferencing options. Default: `CONFERENCING_PROVIDERS`. */
  conferencing?: readonly ConferencingProvider[];
  /** Languages offered. Default: {@link LANGUAGE_OPTIONS}. */
  languages?: readonly { id: string; label: string }[];

  /** "Add calendar account" was pressed. Omit and the button isn't rendered. */
  onAddAccount?: () => void;
  /** Forwarded to `CalendarList`. Omit → the registry. */
  onDisconnectAccount?: (accountId: string) => void;
  /** Forwarded to `CalendarList`. Omit → the registry. */
  onSetAccountConferencing?: (accountId: string, conferencing: string) => void;

  /** Which pane opens first. Default `"general"`. */
  defaultSection?: SettingsSection;
  className?: string;
}

export function SettingsDialog({
  open,
  onOpenChange,
  value,
  onChange,
  accounts,
  sources,
  conferencing = CONFERENCING_PROVIDERS,
  languages = LANGUAGE_OPTIONS,
  onAddAccount,
  onDisconnectAccount,
  onSetAccountConferencing,
  defaultSection = "general",
  className,
}: SettingsDialogProps): React.ReactElement {
  const { t } = useKloqSettings();
  const [section, setSection] = React.useState<SettingsSection>(defaultSection);
  // Re-sync during render, not in an effect, so a reopen never paints the last pane.
  const [wasOpen, setWasOpen] = React.useState(open);
  const [lastDefault, setLastDefault] = React.useState(defaultSection);
  if (open !== wasOpen || defaultSection !== lastDefault) {
    setWasOpen(open);
    setLastDefault(defaultSection);
    if (open !== false) setSection(defaultSection);
  }

  const set = <K extends keyof KloqPreferences>(
    key: K,
    next: KloqPreferences[K],
  ) => onChange({ ...value, [key]: next });

  const finalFocus = useReturnFocus(open);
  const wide = React.useSyncExternalStore(subscribeWide, isWide, () => true);

  const panes: Record<SettingsSection, React.ReactNode> = {
    general: (
      <GeneralSection value={value} set={set} languages={languages} stacked={!wide} />
    ),
    accounts: (
      <div className="flex flex-col gap-3">
        <CalendarList
          accounts={accounts}
          sources={sources}
          heading={null}
          accountActions
          conferencing={conferencing}
          onDisconnectAccount={onDisconnectAccount}
          onSetAccountConferencing={onSetAccountConferencing}
          empty={
            <p className="text-sm text-muted-foreground">{t("settings_accounts_empty")}</p>
          }
        />
        {onAddAccount && (
          <Button variant="outline" size="sm" onClick={onAddAccount}>
            {t("settings_accounts_add")}
          </Button>
        )}
      </div>
    ),
    conferencing: (
      <ConferencingSection
        accounts={accounts}
        conferencing={conferencing}
        onSetAccountConferencing={onSetAccountConferencing}
      />
    ),
    notifications: <NotificationsSection value={value} set={set} />,
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        className={cn("max-w-2xl max-sm:h-[calc(100dvh-(--spacing(12)))]", className)}
        finalFocus={finalFocus}
        data-craft="settings-dialog"
        data-craft-label="Settings — General / Accounts / Conferencing / Notifications"
      >
        <DialogHeader>
          <DialogTitle>{t("settings_title")}</DialogTitle>
          <DialogDescription>{t("settings_description")}</DialogDescription>
        </DialogHeader>

        {wide ? (
          <Tabs
            value={section}
            onValueChange={(next) => setSection(next as SettingsSection)}
            orientation="vertical"
            className="min-h-92 gap-4 px-6 pb-6"
          >
            <TabsList
              variant="underline"
              aria-label={t("settings_sections")}
              className="w-44 shrink-0 self-start"
            >
              {SECTIONS.map((s) => (
                <TabsTab key={s.id} value={s.id}>
                  <s.icon />
                  {t(s.label)}
                </TabsTab>
              ))}
            </TabsList>
            {SECTIONS.map((s) => (
              <TabsPanel
                key={s.id}
                value={s.id}
                className="min-h-0 min-w-0 overflow-y-auto"
              >
                {panes[s.id]}
              </TabsPanel>
            ))}
          </Tabs>
        ) : (
          // phones: four tabs do not fit a 320px strip, so the section is a Select and the
          // sheet keeps one height while the pane scrolls
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-6 pb-6">
            <Select
              items={SECTIONS.map((s) => ({ value: s.id, label: t(s.label) }))}
              value={section}
              onValueChange={(next) => setSection(next as SettingsSection)}
            >
              <SelectTrigger aria-label={t("settings_section_label")}>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {SECTIONS.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {t(s.label)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <div
              role="region"
              aria-label={t(`settings_section_${section}`)}
              className="min-h-0 flex-1 overflow-y-auto"
            >
              {panes[section]}
            </div>
          </div>
        )}
      </DialogPopup>
    </Dialog>
  );
}

const WIDE = "(min-width: 640px)";
const isWide = () => window.matchMedia(WIDE).matches;
function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

type Setter = <K extends keyof KloqPreferences>(
  key: K,
  next: KloqPreferences[K],
) => void;

function Row({
  label,
  hint,
  htmlFor,
  inline = false,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  /** a small control (a switch) stays beside its label at every width */
  inline?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      className={cn(
        "flex py-2",
        inline
          ? "items-start justify-between gap-4"
          : "flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4",
      )}
    >
      <div className={cn("min-w-0", inline ? "flex-1" : "sm:flex-1")}>
        <Label htmlFor={htmlFor} className="font-normal">
          {label}
        </Label>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className={cn("min-w-0", inline ? "shrink-0 pt-0.5" : "sm:shrink-0 sm:pt-0.5")}>
        {children}
      </div>
    </div>
  );
}

function Choice({
  label,
  options,
  value,
  onChange,
  fill,
}: {
  /** share the row's width between the options: the stacked phone layout */
  fill?: boolean;
  label: string;
  options: readonly { id: string; label: string }[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  return (
    <SegmentedControl
      size="sm"
      aria-label={label}
      fill={fill}
      value={value}
      onValueChange={(id) => onChange(id as string)}
    >
      {options.map((o) => (
        <SegmentedControlItem key={o.id} value={o.id}>
          {o.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

function Picker({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id?: string;
  label: string;
  options: readonly { id: string; label: string }[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  const items = options.map((o) => ({ value: o.id, label: o.label }));
  return (
    <Select items={items} value={value} onValueChange={(v) => onChange(v as string)}>
      <SelectTrigger id={id} size="sm" aria-label={label} className="sm:w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectPopup>
        {items.map((it) => (
          <SelectItem key={it.value} value={it.value}>
            {it.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

function GeneralSection({
  value,
  set,
  languages,
  stacked,
}: {
  stacked: boolean;
  value: KloqPreferences;
  set: Setter;
  languages: readonly { id: string; label: string }[];
}): React.ReactElement {
  const { t, locale } = useKloqSettings();
  const weekStarts = React.useMemo(() => weekStartOptions(locale), [locale]);
  const arrowKeys = React.useMemo(
    () => NAVIGATION_OPTIONS.map((o) => ({ id: o.id, label: t(o.label) })),
    [t],
  );
  const languageOptions = React.useMemo(
    () =>
      languages.map((o) =>
        o.id === "" && o.label === LANGUAGE_OPTIONS[0].label
          ? { id: o.id, label: t("settings_language_system") }
          : o,
      ),
    [languages, t],
  );

  return (
    <div className="flex flex-col divide-y">
      <Row
        label={t("settings_weekends_label")}
        hint={t("settings_weekends_hint")}
        htmlFor="kloq-pref-weekends"
        inline
      >
        <Switch
          id="kloq-pref-weekends"
          checked={value.showWeekends}
          onCheckedChange={(v) => set("showWeekends", v === true)}
        />
      </Row>

      <Row
        label={t("settings_declined_label")}
        hint={t("settings_declined_hint")}
        htmlFor="kloq-pref-declined"
        inline
      >
        <Switch
          id="kloq-pref-declined"
          checked={value.showDeclinedEvents}
          onCheckedChange={(v) => set("showDeclinedEvents", v === true)}
        />
      </Row>

      <Row
        label={t("settings_week_numbers_label")}
        hint={t("settings_week_numbers_hint")}
        htmlFor="kloq-pref-weeknums"
        inline
      >
        <Switch
          id="kloq-pref-weeknums"
          checked={value.showWeekNumbers}
          onCheckedChange={(v) => set("showWeekNumbers", v === true)}
        />
      </Row>

      <Row label={t("settings_week_start")}>
        <Choice
          fill={stacked}
          label={t("settings_week_start")}
          options={weekStarts}
          value={String(value.weekStartsOn)}
          onChange={(id) => set("weekStartsOn", Number(id) as WeekStart)}
        />
      </Row>

      <Row
        label={t("settings_arrow_keys_label")}
        hint={t("settings_arrow_keys_hint")}
      >
        <Choice
          fill={stacked}
          label={t("settings_arrow_keys_label")}
          options={arrowKeys}
          value={value.navigationKeys}
          onChange={(id) => set("navigationKeys", id as NavigationKeys)}
        />
      </Row>

      <Row
        label={t("settings_language_label")}
        hint={t("settings_language_hint")}
        htmlFor="kloq-pref-language"
      >
        <Picker
          id="kloq-pref-language"
          label={t("settings_language_label")}
          options={languageOptions}
          value={value.language}
          onChange={(id) => set("language", id)}
        />
      </Row>
    </div>
  );
}

// Conferencing is per account: the link is minted by the account that owns the calendar.
function ConferencingSection({
  accounts,
  conferencing,
  onSetAccountConferencing,
}: {
  accounts?: CalendarAccount[];
  conferencing: readonly ConferencingProvider[];
  onSetAccountConferencing?: (accountId: string, conferencing: string) => void;
}): React.ReactElement {
  const { t } = useKloqSettings();
  const registry = useCalendarSources();
  const list = accounts ?? registry.accounts;
  const primary = defaultAccount(list);
  const options = React.useMemo(
    () => conferencing.map((c) => ({ id: c.id, label: conferencingName(c, t) })),
    [conferencing, t],
  );

  if (list.length === 0)
    return (
      <p className="text-sm text-muted-foreground">{t("settings_conferencing_empty")}</p>
    );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {primary
          ? t("settings_conferencing_about_current", { account: primary.label })
          : t("settings_conferencing_about")}
      </p>
      <Separator />
      <div className="flex flex-col divide-y">
        {list.map((account) => (
          <Row
            key={account.id}
            label={account.label}
            hint={providerLabel(account, t)}
          >
            <Picker
              label={t("settings_conferencing_for", { account: account.label })}
              options={options}
              value={account.defaultConferencing ?? conferencing[0]?.id}
              onChange={(id) => {
                if (onSetAccountConferencing)
                  onSetAccountConferencing(account.id, id);
                else setAccountConferencing(account.id, id);
              }}
            />
          </Row>
        ))}
      </div>
    </div>
  );
}

function NotificationsSection({
  value,
  set,
}: {
  value: KloqPreferences;
  set: Setter;
}): React.ReactElement {
  const { t } = useKloqSettings();
  const reminders = React.useMemo(
    () =>
      REMINDER_MINUTES.map((minutes) => ({
        id: String(minutes),
        label:
          minutes === 0
            ? t("settings_default_reminder_at_start")
            : t.n("settings_default_reminder_minutes", minutes),
      })),
    [t],
  );

  return (
    <div className="flex flex-col divide-y">
      <Row
        label={t("settings_desktop_label")}
        hint={t("settings_desktop_hint")}
        htmlFor="kloq-pref-desktop"
        inline
      >
        <Switch
          id="kloq-pref-desktop"
          checked={value.desktopNotifications}
          onCheckedChange={(v) => set("desktopNotifications", v === true)}
        />
      </Row>

      <Row
        label={t("settings_reminders_label")}
        hint={t("settings_reminders_hint")}
        htmlFor="kloq-pref-reminders"
        inline
      >
        <Switch
          id="kloq-pref-reminders"
          checked={value.eventReminders}
          onCheckedChange={(v) => set("eventReminders", v === true)}
        />
      </Row>

      <Row
        label={t("settings_default_reminder_label")}
        hint={t("settings_default_reminder_hint")}
        htmlFor="kloq-pref-default-reminder"
      >
        <Picker
          id="kloq-pref-default-reminder"
          label={t("settings_default_reminder_label")}
          options={reminders}
          value={String(value.defaultReminderMinutes)}
          onChange={(id) => set("defaultReminderMinutes", Number(id))}
        />
      </Row>

      <Row
        label={t("settings_daily_agenda_label")}
        hint={t("settings_daily_agenda_hint")}
        htmlFor="kloq-pref-agenda"
        inline
      >
        <Switch
          id="kloq-pref-agenda"
          checked={value.dailyAgenda}
          onCheckedChange={(v) => set("dailyAgenda", v === true)}
        />
      </Row>

      <SectionLabel as="h3" className="pt-3">
        {t("settings_delivery_label")}
      </SectionLabel>
      <p className="py-2 text-xs text-muted-foreground">{t("settings_delivery_note")}</p>
    </div>
  );
}
