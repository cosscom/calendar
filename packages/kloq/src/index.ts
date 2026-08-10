// kloq — public API

export { CalendarApp as Kloq, type KloqProps } from "./calendar/calendar-app";

/* chrome — the app bar as opt-in parts. Also reachable as `Kloq.Toolbar`,
   `Kloq.Nav` and `Kloq.Reset`; `<Kloq>` itself renders none of it. */
export {
  KloqToolbar,
  KloqNav,
  KloqReset,
  useKloq,
  type KloqChrome,
  type KloqToolbarProps,
} from "./calendar/chrome";

/* configuration — geometry + formatting, as props on <Kloq> */
export {
  createSettings,
  DEFAULT_CONFIG,
  DEFAULT_SETTINGS,
  type KloqConfig,
  type KloqSettings,
} from "./lib/calendar-config";
export { useKloqSettings } from "./calendar/settings-context";
export { EVENT_COLORS } from "./calendar/event-block";
export { springLinear } from "./calendar/use-drag-engine";

// slots — swap any visual piece, keep the physics
export {
  DEFAULT_COMPONENTS,
  type AllDayChipProps,
  type KloqComponents,
  type DayHeaderProps,
  type EventBlockProps,
  type EventPanelProps,
  type NowIndicatorProps,
  type TimeGutterProps,
} from "./calendar/slots";
export { useKloqStore } from "./calendar/store-context";

// store — controlled/uncontrolled + persistence + optimistic seam
export {
  buildSeedEvents,
  LEGACY_STORAGE_KEY,
  localStorageAdapter,
  newEventId,
  SEED_EVENTS,
  STORAGE_KEY,
  type KloqChange,
  type KloqStore,
  type OnCommit,
  type PersistenceAdapter,
} from "./lib/calendar-store";

export type { WorkingHours } from "./calendar/time-shade";
export type {
  Attendee,
  AttendeeStatus,
  // the store type: a discriminated union on `allDay`, carrying real
  // instants — offset-qualified for a timed event, date-only with an
  // EXCLUSIVE end for an all-day one
  CalEvent,
  CalEventPatch,
  TimedCalEvent,
  AllDayCalEvent,
  // the five palette keys. OPTIONAL on an event: absent means "take my
  // calendar's colour" (`resolveEventColor`), which is how a source colour
  // tints everything nobody coloured by hand.
  EventColor,
  Instant,
  KloqView,
  // what the slots receive: a CalEvent placed into the current view's
  // column/minute space. `dayIndex` is a visible column, not a weekday.
  PlacedEvent,
  // the branded id a PLACEMENT carries. Not a store id: `store.get` of one
  // returns `undefined`. `masterIdOf` is the bridge back.
  PlacementId,
  StoreId,
  ViewDescriptor,
} from "./lib/calendar-types";
export {
  // what an event with no colour, on no calendar, is drawn in
  DEFAULT_EVENT_COLOR,
  asPlacementId,
  // `segment` predicates — a custom EventBlock slot squares off the cut edge
  // of a cross-midnight event with these
  continuesAfter,
  continuesBefore,
  isBusy,
} from "./lib/calendar-types";
export {
  dateOnlyAfter,
  dateOnlyAt,
  daysBetween,
  formatInstant,
  instantAt,
  instantPlus,
  isDateOnly,
  minutesOfDate,
  parseInstant,
  toDateOnlyString,
  wallMinutesBetween,
} from "./lib/calendar-types";
export {
  addAttendee,
  addAttendees,
  attendeeLabel,
  attendeeStatus,
  initialsFor,
  isValidEmail,
  removeAttendee,
  summarize,
  summaryLabel,
  type AttendeeSummary,
} from "./lib/attendees";
export {
  formatMinutes,
  formatRange,
  type TimeFormatOptions,
  minutesToPx,
  pxToMinutes,
  resolveView,
  HOUR_HEIGHT,
  SNAP_MIN,
  SNAP_FINE_MIN,
  MIN_EVENT_MIN,
} from "./lib/calendar-types";

export {
  isV2Event,
  migrateV1,
  PAYLOAD_VERSION,
  readPayload,
  type PayloadV2,
} from "./lib/migrate";

export { downloadICS, toICS, type ToICSOptions } from "./lib/ics";
export { craftBus } from "./lib/craft-bus";
export type { CraftEvent, DragFrame, DragKind } from "./lib/craft-bus";

// ⌘K command registry — "if it's an action, it's in ⌘K", including yours
export {
  clearCommands,
  getCommands,
  registerCommands,
  subscribeCommands,
  type KloqCommand,
} from "./lib/command-registry";
export {
  COMMAND_GROUPS,
  DEFAULT_COMMAND_GROUP,
  groupCommands,
  matchesQuery,
  normalizeQuery,
  type BuiltInCommandGroup,
  type CommandGroupModel,
} from "./lib/command-model";

// natural-language quick add — pure parse, plus what a live preview needs
export {
  parseQuickAdd,
  type QuickAddOptions,
  type QuickAddResult,
  type QuickAddToken,
  type QuickAddTokenKind,
} from "./lib/quick-add";
export {
  highlightSegments,
  quickAddPreview,
  UNTITLED,
  type QuickAddPreview,
  type QuickAddSegment,
} from "./lib/quick-add-view";
export { DEFAULT_QUICK_ADD_MIN } from "./calendar/kloq-command";

// whole-store event search + the shared "when" formatters
export {
  allDayDisplayEnd,
  formatDayLabel,
  formatDurationShort,
  formatEventWhen,
  formatWhen,
  searchEvents,
  type EventSearchOptions,
  type EventSearchResult,
} from "./lib/event-search";

/* recurrence — the RRULE library stands alone: parse, serialise, describe
   and the preset table, all pure, none of it needing an event to attach to */
export {
  DEFAULT_DESCRIBE_OPTIONS,
  describeRRule,
  endOf,
  isExpressible,
  nthWeekdayOfMonth,
  parseRRule,
  PRESET_IDS,
  presetIdFor,
  presetsFor,
  serializeRRule,
  untilFromDate,
  untilToDate,
  WEEKDAY_CODES,
  weekdayCodeOf,
  withEnd,
  type DescribeOptions,
  type PresetId,
  type RRuleByDay,
  type RRuleEnd,
  type RRuleFreq,
  type RRuleParts,
  type RRulePreset,
  type RRuleUntil,
  type RRuleWeekday,
} from "./lib/rrule";

export {
  THEMES,
  getTheme,
  setTheme,
  getScheme,
  setScheme,
  toggleScheme,
  resolveScheme,
  watchSystemScheme,
  THEME_RESTORE_SCRIPT,
  THEME_STORAGE_KEY,
  SCHEME_STORAGE_KEY,
  type KloqScheme,
  type KloqTheme,
} from "./lib/themes";

/* views & navigation — the surface month/agenda and range stepping expose */
export type { KloqViewKind } from "./lib/calendar-types";
export {
  viewKind,
  isTimeGridView,
  startOfWeek,
  MIN_N_DAY_VIEW,
  MAX_N_DAY_VIEW,
  MONTH_WEEKS,
  MONTH_DAYS,
  AGENDA_DAYS,
  YEAR_MONTHS,
} from "./lib/calendar-types";
export {
  stepAnchor,
  todayAnchor,
  rangeOfView,
  formatViewTitle,
  stepLabel,
  isoWeek,
  isoWeekYear,
  type NavigationKeys,
  type StepDirection,
} from "./lib/navigation";
export {
  layoutMonth,
  hiddenOn,
  compareForDay,
  type MonthChip,
  type MonthLayout,
} from "./lib/month-grid";
export {
  groupAgenda,
  type Agenda,
  type AgendaDay,
  type AgendaEntry,
} from "./lib/agenda";

/* year view — twelve mini-months and the density behind their heat map.
   Pure and exported whole, because the aggregation is the interesting half:
   a host with its own year surface wants `densityByDay` far more than it
   wants ours. */
export {
  buildYearGrid,
  weekdayColumns,
  densityByDay,
  densityBucket,
  densityFill,
  describeLoad,
  loadOn,
  DENSITY_LEVELS,
  DENSITY_MIX,
  EMPTY_DAY,
  FULL_DAY_MINUTES,
  type DayLoad,
  type DensityBucket,
  type YearCell,
  type YearDensityOptions,
  type YearMonth,
} from "./lib/year-grid";

/* projection — placing store events into the visible columns */
export { projectEvents, type Projection, type DayBounds } from "./lib/projection";

/* SSR seam: false on the server and the first client render */
export { useIsClient } from "./lib/use-is-client";

/* ── time zones ────────────────────────────────────────────────────────
   The pure layer. No tz database ships with the component: every reading
   here goes through `Intl`, which is DST-correct and correct for the half-
   and quarter-hour zones that break naive offset arithmetic.

   `instantFromWallClock` is the interesting one — a wall time can happen
   zero times (the spring-forward gap) or twice (the fall-back overlap), and
   `resolveWallClock` says which, with the resolution policy documented on
   `Disambiguation`: gap → shift forward past it, overlap → the earlier. */
export {
  // instant ↔ wall clock
  wallClockIn,
  instantFromWallClock,
  resolveWallClock,
  zoneOffsetMinutes,
  zoneOffsetLabel,
  formatInstantInZone,
  // the zoned proxy Date — how a display zone reaches the local-time helpers
  zonedDate,
  unzonedInstant,
  // zone identity
  localZone,
  isValidTimeZone,
  coerceTimeZone,
  canonicalZone,
  sameZone,
  resetLocalZoneCache,
  // labels + pickers
  zoneAbbr,
  zoneLongName,
  zoneCityLabel,
  formatInZone,
  hourLabel,
  COMMON_ZONES,
  listCommonZones,
  listAllZones,
  searchZones,
  // gutter columns
  normalizeZoneColumn,
  normalizeZoneColumns,
  // per-event authored zone
  isForeignZone,
  formatAuthoredTime,
  describeAuthoredZone,
  toMs,
  type Disambiguation,
  type InstantLike,
  type TimeZoneColumn,
  type WallClockKind,
  type WallClockResolution,
  type ZoneOption,
  type ZoneWallClock,
} from "./lib/timezone";
/* the display-zone bridge, and the CalEvent-shaped authored-zone helpers */
export {
  displayDate,
  displayNow,
  eventZoneNote,
  hasForeignZone,
} from "./lib/calendar-types";

/* the remappable keyboard layer — the table, the resolver, and the pieces a
   keybind editor needs (capture, display, reserved-key checks) */
export {
  KEY_ACTIONS,
  actionForEvent,
  bindingFromEvent,
  displayKey,
  isBindableKey,
  resolveKeymap,
  type KeyActionId,
  type Keymap,
  type ResolvedKeymap,
} from "./lib/keymap";

/* multi-timezone gutter — reached by `<Kloq timeZones={[...]} />`; the slot
   form stays for anyone already wiring it by hand */
export {
  MultiTimeZoneGutter,
  createMultiTimeZoneGutter,
  multiZoneGutterWidth,
  hasFractionalOffset,
  zoneTimeAt,
  formatZoneTime,
  GUTTER_WIDTH,
  type MultiTimeZoneGutterProps,
} from "./calendar/multi-tz-gutter";
export { GutterDateProvider, gutterDateFor, useGutterDate } from "./calendar/time-gutter";

/* recurrence builder UI (the pure rrule layer is exported above) */
export { RRuleBuilder, type RRuleBuilderProps } from "./calendar/rrule-builder";


/* reminders — computed fire times. NOTHING here delivers a notification;
   the host arms its own timer off `nextReminderAt`, same shape as onCommit. */
export {
  REMINDER_PRESETS,
  REMINDER_UNITS,
  DEFAULT_REMINDER,
  MAX_REMINDERS,
  MAX_MINUTES_BEFORE,
  normalizeReminder,
  normalizeReminders,
  addReminder,
  removeReminder,
  replaceReminder,
  describeReminder,
  describeReminders,
  formatReminderOffset,
  splitReminderUnit,
  parseReminderAmount,
  reminderBaseTime,
  reminderTimes,
  nextReminderAt,
  nextReminderAcross,
  type ReminderPreset,
  type ReminderOccurrence,
  type ReminderUnit,
} from "./lib/reminders";
export type { Reminder, ReminderMethod } from "./lib/calendar-types";
export { ReminderField, type ReminderFieldProps } from "./calendar/reminder-field";

/* conflicts — busy-time collisions, attendee-aware. Distinct from
   lib/overlap.ts, which answers the visual layout question. */
export {
  eventInterval,
  intervalsOverlap,
  overlapMs,
  isBlocking,
  participantsOf,
  sharedParticipants,
  conflictBetween,
  isConflicting,
  findConflicts,
  conflictsFor,
  conflictClusters,
  describeConflicts,
  type ConflictOptions,
  type ConflictPair,
  type EventInterval,
} from "./lib/conflicts";

/* attendee mutations */
export {
  findAttendee,
  setAttendeeStatus,
  setAttendeeOptional,
  toggleAttendeeOptional,
  organizerOf,
  isOrganizer,
  RSVP_CHOICES,
} from "./lib/attendees";

/* multi-calendar — the component never owns provider auth; a host registers
   whatever it has connected, real or mock. */
export {
  registerCalendarSources,
  registerCalendarAccounts,
  registerCalendarAccount,
  getCalendarSources,
  getCalendarAccounts,
  subscribeCalendarSources,
  clearCalendarSources,
  setCalendarVisible,
  toggleCalendarVisible,
  setDefaultCalendar,
  useCalendarSources,
  isVisible,
  findCalendar,
  resolveEventColor,
  visibleCalendarIds,
  isEventVisible,
  filterVisibleEvents,
  defaultCalendar,
  defaultCalendarId,
  newEventCalendarId,
  groupByAccount,
  /* Accounts, from the root as well as `kloq/settings`. The subpath owns the
     SETTINGS surface; these four answer "where does a new event land", which
     is a question the host's create path and its server persistence adapter
     ask long before it renders a preferences dialog. */
  accountDefaultCalendar,
  defaultAccount,
  findAccount,
  resolveDefaultCalendar,
  type CalendarAccount,
  type CalendarAccountGroup,
  type CalendarColor,
  type CalendarSource,
} from "./lib/calendar-sources";
export { CalendarList, type CalendarListProps } from "./calendar/calendar-list";
/* The panel's calendar picker, standalone — a host with its own event editor
   gets the same control without reimplementing the grouping rules. */
export {
  CalendarField,
  calendarChoices,
  calendarSummary,
  type CalendarFieldProps,
} from "./calendar/calendar-field";
export { YearView, type YearViewProps } from "./calendar/year-view";

/* ICS import — the inverse of toICS; pure, never throws, reports every drop */
export {
  parseICS,
  unfoldICS,
  parseContentLine,
  unescapeText,
  parseICSDateValue,
  parseICSDuration,
  type ICSContentLine,
  type ICSDate,
  type ICSImportOptions,
  type ICSImportResult,
  type ICSSkip,
} from "./lib/ics-import";

/* recurrence — expansion is a SEAM. `registerRecurrenceEngine` swaps in
   `rrule` or a backend; the built-in covers what the builder emits. */
export {
  expandRecurrence,
  registerRecurrenceEngine,
  getRecurrenceEngine,
  canExpand,
  occurrenceKey,
  masterIdOf,
  occurrenceStartOf,
  isOccurrenceKey,
  nodesFor,
  nodeFor,
  entriesFor,
  segmentKey,
  segmentIndexOf,
  withoutSegment,
  exdatesOf,
  recurrenceIdOf,
  nextOccurrence,
  previousOccurrence,
  occurrenceAt,
  deleteOccurrence,
  editOccurrence,
  applyPlan,
  type Occurrence,
  type ExpandRecurrenceFn,
  type RecurrencePlan,
  type RecurrenceScope,
} from "./lib/recurrence";
export {
  RecurrenceScopeDialog,
  type RecurrenceScopeDialogProps,
} from "./calendar/recurrence-scope-dialog";
export type { PlacedOccurrence } from "./lib/projection";

/* selection & clipboard */
export {
  selectionFrom,
  selectOnly,
  replaceSelection,
  clearSelection,
  addToSelection,
  removeFromSelection,
  toggleSelection,
  extendSelection,
  applySelectionClick,
  selectAll,
  retainSelection,
  isSelected,
  selectionSize,
  selectionIndex,
  isMultiSelection,
  selectionOrder,
  eventsInMarquee,
  type SelectionState,
} from "./lib/selection";
export {
  eventsToICS,
  eventsToText,
  looksLikeICS,
  parseClipboardEvents,
  rebaseEvents,
  buildClipboardPayload,
  writeEventsToClipboard,
  readEventsFromClipboard,
} from "./lib/clipboard";
export type { KloqBatchOp } from "./lib/calendar-store";



/* move-to — relocate the selected event in plain language */
export { parseMoveTarget, describeMove, type MoveTarget, type MoveToOptions } from "./lib/move-to";
