import type { Metadata } from "next";

import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — API reference",
  description: "Every export of the copied kloq source — the root module, themes, settings and design-mode — grouped by area.",
};

export default function ApiPage() {
  return (
    <DocPage
      badge="Advanced"
      title="API reference"
      lead={
        <>
          Every export, grouped by area — the component and its chrome, then
          the pure layers underneath, then the three companion modules. Types ship
          alongside the values they describe.
        </>
      }
    >
      <Section id="component" title="Component & chrome">
        <PropsTable
          caption="Export"
          rows={[
            ["Kloq", "component", <>The calendar. Also carries <code>Kloq.Toolbar</code> / <code>Kloq.Nav</code> / <code>Kloq.Reset</code>. Props: <code>KloqProps</code>.</>],
            ["KloqToolbar / KloqNav / KloqReset", "components", "The chrome parts as named exports — identical to the dotted forms."],
            ["useKloq()", "hook", "Live view state (view, date, range, navigation) inside <Kloq> children."],
            ["KloqProps / KloqChrome / KloqToolbarProps", "types", "The prop surfaces above."],
          ]}
        />
      </Section>

      <Section id="config" title="Configuration">
        <PropsTable
          caption="Export"
          rows={[
            ["createSettings / DEFAULT_CONFIG / DEFAULT_SETTINGS", "function + constants", <>Resolve a <code>KloqConfig</code> (props) into a validated <code>KloqSettings</code> (geometry + formatting).</>],
            ["useKloqSettings()", "hook", "The resolved settings, inside slots and chrome."],
            ["EVENT_COLORS", "constant", "The five palette keys and their token mappings."],
            ["springLinear", "function", <>The damped spring sampled into a CSS <code>linear()</code> easing — the settle/cancel curve, exported.</>],
            ["KloqConfig / KloqSettings", "types", "Props in, resolved numbers out."],
          ]}
        />
      </Section>

      <Section id="slots-store" title="Slots & store">
        <PropsTable
          caption="Export"
          rows={[
            ["DEFAULT_COMPONENTS", "constant", "The original slot implementations, so an override can wrap instead of replace."],
            ["KloqComponents + per-slot prop types", "types", <><code>EventBlockProps</code>, <code>AllDayChipProps</code>, <code>EventPanelProps</code>, <code>TimeGutterProps</code>, <code>DayHeaderProps</code>, <code>NowIndicatorProps</code>.</>],
            ["useKloqStore()", "hook", "The event store, inside slots."],
            ["localStorageAdapter / STORAGE_KEY / LEGACY_STORAGE_KEY", "adapter + constants", "The default persistence and its keys."],
            ["SEED_EVENTS / buildSeedEvents / newEventId", "data + functions", "The sample events and the id factory."],
            ["PersistenceAdapter / OnCommit / KloqChange / KloqStore / KloqBatchOp", "types", "The store's contracts — see Persistence and Optimistic sync."],
            ["isV2Event / migrateV1 / readPayload / PAYLOAD_VERSION / PayloadV2", "functions + constants", "The versioned localStorage payload and its migration."],
          ]}
        />
      </Section>

      <Section id="events-types" title="Event model & instants">
        <PropsTable
          caption="Export"
          rows={[
            ["CalEvent / TimedCalEvent / AllDayCalEvent / CalEventPatch", "types", <>The store event — a discriminated union on <code>allDay</code>.</>],
            ["Attendee / AttendeeStatus / EventColor / Instant / Reminder / ReminderMethod", "types", "The field types on an event."],
            ["KloqView / KloqViewKind / ViewDescriptor / PlacedEvent / PlacedOccurrence / PlacementId / StoreId / WorkingHours", "types", "Views, placements and their branded ids."],
            ["DEFAULT_EVENT_COLOR / asPlacementId / isBusy / continuesBefore / continuesAfter", "constants + functions", "Color fallback, id branding, free/busy default, cross-midnight segment predicates."],
            ["instantAt / instantPlus / parseInstant / dateOnlyAt / dateOnlyAfter / toDateOnlyString / isDateOnly / daysBetween / minutesOfDate / wallMinutesBetween", "functions", "Building and reading instants, wall-clock-correct."],
            ["formatMinutes / formatRange / minutesToPx / pxToMinutes / resolveView", "functions", <>Time labels and px↔minute geometry; <code>TimeFormatOptions</code> alongside.</>],
            ["HOUR_HEIGHT / SNAP_MIN / SNAP_FINE_MIN / MIN_EVENT_MIN", "constants", "The default geometry numbers."],
          ]}
        />
      </Section>

      <Section id="attendees" title="Attendees & conflicts">
        <PropsTable
          caption="Export"
          rows={[
            ["addAttendee / addAttendees / removeAttendee / findAttendee", "functions", "List mutations; email is the dedupe key."],
            ["setAttendeeStatus / setAttendeeOptional / toggleAttendeeOptional / attendeeStatus / RSVP_CHOICES", "functions + constant", "RSVP state."],
            ["organizerOf / isOrganizer / attendeeLabel / initialsFor / isValidEmail / summarize / summaryLabel / AttendeeSummary", "functions + type", "Reading and summarising an invite."],
            ["conflictBetween / isConflicting / findConflicts / conflictsFor / conflictClusters / describeConflicts", "functions", <>Busy-time collisions, attendee-aware; <code>ConflictOptions</code> / <code>ConflictPair</code> alongside.</>],
            ["eventInterval / intervalsOverlap / overlapMs / isBlocking / participantsOf / sharedParticipants", "functions", "The interval layer under conflicts."],
          ]}
        />
      </Section>

      <Section id="interaction" title="Commands, quick add, search, keyboard">
        <PropsTable
          caption="Export"
          rows={[
            ["registerCommands / clearCommands / getCommands / subscribeCommands / KloqCommand", "functions + type", "The open ⌘K registry — see Command palette."],
            ["COMMAND_GROUPS / DEFAULT_COMMAND_GROUP / groupCommands / matchesQuery / normalizeQuery", "constants + functions", "The palette's grouping and ranking model."],
            ["parseQuickAdd / quickAddPreview / highlightSegments / UNTITLED / DEFAULT_QUICK_ADD_MIN", "functions + constants", "Natural-language event entry — see Quick add."],
            ["searchEvents / EventSearchOptions / EventSearchResult", "function + types", "Whole-store search, as ⌘K uses it."],
            ["formatWhen / formatEventWhen / formatDayLabel / formatDurationShort / allDayDisplayEnd", "functions", "The shared “when” formatters."],
            ["KEY_ACTIONS / resolveKeymap / actionForEvent / bindingFromEvent / displayKey / isBindableKey", "constants + functions", <>The remappable keyboard layer; <code>Keymap</code> / <code>KeyActionId</code> / <code>ResolvedKeymap</code> alongside.</>],
            ["parseMoveTarget / describeMove", "functions", <>&quot;Move to…&quot; in plain language; <code>MoveTarget</code> / <code>MoveToOptions</code> alongside.</>],
            ["selectionFrom / selectOnly / toggleSelection / extendSelection / selectAll / eventsInMarquee / …", "functions", <>The whole pure selection model (<code>SelectionState</code>) — click, ⇧-click, marquee.</>],
            ["writeEventsToClipboard / readEventsFromClipboard / eventsToICS / eventsToText / parseClipboardEvents / rebaseEvents / looksLikeICS / buildClipboardPayload", "functions", "Copy/paste, speaking ICS."],
          ]}
        />
      </Section>

      <Section id="views-nav" title="Views, navigation & layout">
        <PropsTable
          caption="Export"
          rows={[
            ["viewKind / isTimeGridView / startOfWeek / MIN_N_DAY_VIEW / MAX_N_DAY_VIEW / MONTH_WEEKS / MONTH_DAYS / AGENDA_DAYS / YEAR_MONTHS", "functions + constants", "View classification and bounds."],
            ["stepAnchor / todayAnchor / rangeOfView / formatViewTitle / stepLabel / isoWeek / isoWeekYear", "functions", <>Range stepping and titles; <code>NavigationKeys</code> / <code>StepDirection</code> alongside.</>],
            ["layoutMonth / hiddenOn / compareForDay", "functions", <>The month grid&apos;s chip layout (<code>MonthChip</code> / <code>MonthLayout</code>).</>],
            ["groupAgenda", "function", <>The agenda grouping (<code>Agenda</code> / <code>AgendaDay</code> / <code>AgendaEntry</code>).</>],
            ["buildYearGrid / densityByDay / densityBucket / densityFill / describeLoad / loadOn / weekdayColumns", "functions", "The year view's twelve mini-months and the heat-map density behind them."],
            ["YearView", "component", "The year surface, standalone."],
            ["projectEvents", "function", <>Placing store events into visible columns (<code>Projection</code> / <code>DayBounds</code>).</>],
            ["useIsClient()", "hook", "False on the server and the first client render — the SSR seam."],
            ["craftBus / CraftEvent / DragFrame / DragKind", "pub/sub + types", "The zero-render frame stream design mode reads."],
          ]}
        />
      </Section>

      <Section id="zones-recurrence" title="Time zones, recurrence, ICS, reminders">
        <P>
          These four areas have their own pages; the exports are enumerated
          there. Time zones: the full pure layer from{" "}
          <code>wallClockIn</code> to <code>searchZones</code>, plus{" "}
          <code>MultiTimeZoneGutter</code> and the authored-zone helpers.
          Recurrence: the RRULE library, the expansion seam, the
          this/following/all plans, <code>RRuleBuilder</code> and{" "}
          <code>RecurrenceScopeDialog</code>. ICS: <code>toICS</code> /{" "}
          <code>downloadICS</code> out, <code>parseICS</code> and its
          structural layer in. Reminders: normalization, descriptions and
          fire-time math from <code>normalizeReminders</code> to{" "}
          <code>nextReminderAcross</code>, plus the <code>ReminderField</code>{" "}
          control — kloq computes fire times, the host delivers.
        </P>
      </Section>

      <Section id="calendars" title="Multi-calendar & accounts">
        <PropsTable
          caption="Export"
          rows={[
            ["registerCalendarSources / registerCalendarAccounts / registerCalendarAccount / clearCalendarSources", "functions", "A host registers whatever calendars it has connected — the component never owns provider auth."],
            ["getCalendarSources / getCalendarAccounts / subscribeCalendarSources / useCalendarSources", "functions + hook", "Reading the registry, imperatively or reactively."],
            ["setCalendarVisible / toggleCalendarVisible / isVisible / visibleCalendarIds / isEventVisible / filterVisibleEvents", "functions", "Visibility toggles and the filters they drive."],
            ["setDefaultCalendar / defaultCalendar / defaultCalendarId / newEventCalendarId / resolveDefaultCalendar / defaultAccount / accountDefaultCalendar / findAccount / findCalendar", "functions", "Where a new event lands."],
            ["resolveEventColor / groupByAccount", "functions", "Calendar-tinted colors and the account grouping."],
            ["CalendarList / CalendarField", "components", "The sidebar list and the panel's calendar picker, standalone."],
            ["CalendarSource / CalendarAccount / CalendarAccountGroup / CalendarColor", "types", "The registry's shapes."],
          ]}
        />
      </Section>

      <Section id="subpath-themes" title="@/components/kloq/lib/themes">
        <PropsTable
          caption="Export"
          rows={[
            ["THEMES / getTheme / setTheme", "data + functions", <>Fourteen <code>KloqTheme</code>s and the persisted apply. Most of this is re-exported from the package root too.</>],
            ["getScheme / setScheme / toggleScheme / resolveScheme / watchSystemScheme", "functions", <><code>&quot;light&quot; | &quot;dark&quot; | &quot;system&quot;</code> — and the system watcher.</>],
            ["THEME_RESTORE_SCRIPT", "constant", <>Inline <code>&lt;script&gt;</code> text that restores theme + scheme before first paint — zero-flash SSR.</>],
            ["THEME_STORAGE_KEY / SCHEME_STORAGE_KEY / LEGACY_THEME_STORAGE_KEY / LEGACY_SCHEME_STORAGE_KEY", "constants", "The localStorage keys, including the pre-rename ones read once on migration."],
            ["KloqTheme / KloqScheme", "types", "Theme metadata and the scheme union."],
          ]}
        />
      </Section>

      <Section id="subpath-settings" title="@/components/kloq/settings">
        <PropsTable
          caption="Export"
          rows={[
            ["SettingsDialog", "component", <>The optional preferences dialog (<code>SettingsDialogProps</code>, <code>SettingsSection</code>). Stores nothing — the host owns the state.</>],
            ["DEFAULT_PREFERENCES / LANGUAGE_OPTIONS", "constants", <>The <code>KloqPreferences</code> model — maps onto <code>&lt;Kloq&gt;</code> props — and the locale menu.</>],
            ["KloqPreferences / NavigationKeys / WeekStart", "types", "The preference shapes."],
            ["disconnectAccount / setAccountConferencing / setAccountDefaultCalendar / setDefaultAccount / conferencingLabel / providerLabel / CONFERENCING_PROVIDERS", "functions + constant", "Account-level mutations and labels for the accounts section."],
            ["SegmentedChoice", "component", "The segmented control the dialog is built from — there is no Select."],
          ]}
        />
      </Section>

      <Section id="subpath-design-mode" title="@/components/kloq/design-mode">
        <PropsTable
          caption="Export"
          rows={[
            ["KloqDesignMode", "component", "The whole ⌥D surface, standalone."],
            ["DesignModeProvider / useDesignMode / DesignModeOverlay / DesignModeHint", "components + hook", "The pieces, for custom tooling."],
            ["PINS / PIN_ORDER", "constants", "The annotation pins and their order."],
            ["registerNetworkSim / getNetworkSim / subscribeNetworkSim", "functions", <>The Network panel&apos;s latency/failure simulator (<code>NetworkSimHandle</code>) — how the demo&apos;s FakeServer shows up in the inspector.</>],
          ]}
        />
      </Section>

      <Callout>
        The source of truth is <code>packages/kloq/src/index.ts</code> — every
        export there carries a doc comment, and the sections above follow its
        grouping. If a name is here and not in your editor&apos;s
        autocomplete, update the package.
      </Callout>

      <Pager slug="api" />
    </DocPage>
  );
}
