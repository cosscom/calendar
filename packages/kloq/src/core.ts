// kloq core — the headless calendar: the data model, the drag engine and the time grid.
// No UI primitives, and none of the optional pieces; those mount through `<Kloq plugins>`.

export { CalendarApp as Kloq, type KloqProps } from "./calendar/calendar-app";

/* plugins — how the optional pieces mount */
export {
  type KloqPlugin,
  type KloqPluginProviderProps,
  type KloqViewContext,
  type PluginViewKind,
} from "./calendar/plugin";
export { useKloqApp, useDesignModeToggle, type KloqApp } from "./calendar/app-context";
export { useKloq, type KloqChrome } from "./calendar/chrome-context";
export {
  fallbackDays,
  gridMenuTarget,
  PlainMenuHost,
  type CalendarMenuTarget,
} from "./calendar/menu-host";
export { JumpToNow, jumpToNowFrame, useJumpToNow } from "./calendar/jump-to-now";
export { PlainScroller } from "./calendar/scroller";
export { NoSlotPreview } from "./calendar/slot-preview";
export { gridBox, gridCellAt, type GridBox, type GridCell, type GridSlot } from "./calendar/grid-slot";
export {
  useRecurrenceScope,
  type AskRecurrenceScope,
  type RecurrenceScopeAction,
  type RecurrenceScopeRequest,
} from "./calendar/recurrence-scope-context";
export { VIEW_META, viewCommandLabel, viewLabel } from "./calendar/view-meta";
export { compactPagers } from "./lib/compact-pagers";
/* configuration */
export {
  createSettings,
  DEFAULT_CONFIG,
  DEFAULT_SETTINGS,
  type KloqConfig,
  type KloqSettings,
} from "./lib/calendar-config";
export { KloqLocale, useKloqSettings, type KloqLocaleProps } from "./calendar/settings-context";
/* language — every string is a key in `EN`; `<Kloq messages>` overrides any of them */
export {
  createTranslator,
  type KloqLocaleMessages,
  type KloqMessageKey,
  type KloqMessages,
  type KloqPluralKey,
  type KloqTranslate,
  type KloqTranslator,
} from "./lib/i18n";
export { EN } from "./lib/messages/en";
export { EVENT_COLORS } from "./calendar/event-block";
export {
  springLinear,
  springSamples,
  getMotion,
  setMotion,
  resetMotion,
  subscribeMotion,
  MOTION_DEFAULTS,
  type MotionState,
  type SpringSpec,
} from "./lib/springs";
// slots
export {
  CORE_COMPONENTS,
  useSlots,
  type AllDayChipProps,
  type KloqComponents,
  type KloqCoreComponents,
  type KloqOptionalComponents,
  type KloqSlots,
  type DayHeaderProps,
  type EventBlockProps,
  type EventPanelProps,
  type JumpToNowProps,
  type MenuHostProps,
  type NowIndicatorProps,
  type ScrollerProps,
  type SlotPreviewProps,
  type TimeGutterProps,
  type TooltipSlotProps,
  type ResourceGutterProps,
  type TimelineHeaderProps,
  type TimelineRowProps,
  type TimelineBlockProps,
} from "./calendar/slots";
export { useKloqStore } from "./calendar/store-context";
// store
export {
  buildSeedEvents,
  localStorageAdapter,
  newEventId,
  SEED_EVENTS,
  STORAGE_KEY,
} from "./lib/calendar-store";
export {
  configureStorage,
  eventsStorageKey,
  type StorageConfig,
  type StorageSetting,
} from "./lib/storage";
export { densityRestoreScript } from "./lib/density";
export {
  type KloqChange,
  type KloqStore,
  type OnCommit,
  type PersistenceAdapter,
} from "./lib/calendar-store";
export type { WorkingHours } from "./calendar/time-shade";
/* constraints — what the grid refuses; the pure half lives in lib/constraints */
export {
  createConstraints,
  slotAllowed,
  disabledBands,
  type Constraints,
  type KloqConstraints,
  type ConstraintGesture,
  type Slot as ConstraintSlot,
} from "./lib/constraints";
export type {
  Attendee,
  AttendeeStatus,
  CalEvent,
  CalEventPatch,
  TimedCalEvent,
  AllDayCalEvent,
  EventColor,
  Instant,
  KloqView,
  PlacedEvent,
  PlacementId,
  StoreId,
  ViewDescriptor,
} from "./lib/calendar-types";
export {
  DEFAULT_EVENT_COLOR,
  asPlacementId,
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
// ⌘K command registry
export {
  clearCommands,
  getCommands,
  registerCommands,
  subscribeCommands,
  type KloqCommand,
} from "./lib/command-registry";
export {
  BUILT_IN_COMMANDS,
  COMMAND_GROUPS,
  DEFAULT_COMMAND_GROUP,
  commandAllowed,
  commandGroupLabel,
  groupCommands,
  matchesQuery,
  normalizeQuery,
  type BuiltInCommand,
  type BuiltInCommandGroup,
  type CommandGroupModel,
} from "./lib/command-model";
// natural-language quick add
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
export { DEFAULT_QUICK_ADD_MIN } from "./lib/grid-defaults";
export { QUICK_ADD_KINDS, QUICK_ADD_KIND_ORDER, quickAddKindLabel } from "./lib/quick-add-kinds";
// event search + "when" formatters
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
/* recurrence — the pure RRULE library */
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
  themeTransition,
  watchSystemScheme,
  THEME_RESTORE_SCRIPT,
  themeRestoreScript,
  THEME_STORAGE_KEY,
  SCHEME_STORAGE_KEY,
  type KloqScheme,
  type KloqTheme,
} from "./lib/themes";
/* views & navigation */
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
/* year view — mini-months and the density behind their heat map */
export {
  buildYearGrid,
  weekdayColumns,
  densityByDay,
  densityBucket,
  densityFill,
  describeLoad,
  loadOn,
  DENSITY_LEVELS,
  type DayLoad,
  type DensityBucket,
  type YearCell,
  type YearDensityOptions,
  type YearMonth,
} from "./lib/year-grid";
/* projection */
export { projectEvents, type Projection, type DayBounds } from "./lib/projection";
/* SSR seam */
export { useIsClient } from "./lib/use-is-client";
/* time zones — the pure layer; everything goes through `Intl`, no tz database ships */
export {
  wallClockIn,
  instantFromWallClock,
  resolveWallClock,
  zoneOffsetMinutes,
  zoneOffsetLabel,
  formatInstantInZone,
  zonedDate,
  unzonedInstant,
  localZone,
  isValidTimeZone,
  coerceTimeZone,
  canonicalZone,
  sameZone,
  zoneAbbr,
  zoneLongName,
  zoneCityLabel,
  formatInZone,
  hourLabel,
  COMMON_ZONES,
  listCommonZones,
  listAllZones,
  searchZones,
  normalizeZoneColumns,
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
export {
  displayDate,
  displayNow,
  eventZoneNote,
  hasForeignZone,
} from "./lib/calendar-types";
/* remappable keyboard layer */
export {
  KEY_ACTIONS,
  actionForEvent,
  bindingFromEvent,
  displayKey,
  keyActionLabel,
  keyGroupLabel,
  isBindableKey,
  resolveKeymap,
  type KeyActionId,
  type Keymap,
  type ResolvedKeymap,
} from "./lib/keymap";
/* multi-timezone gutter */
export {
  MultiTimeZoneGutter,
  createMultiTimeZoneGutter,
  multiZoneGutterWidth,
  zoneTimeAt,
  formatZoneTime,
  GUTTER_WIDTH,
  type MultiTimeZoneGutterProps,
} from "./calendar/multi-tz-gutter";
export { GutterDateProvider, gutterDateFor, useGutterDate } from "./calendar/time-gutter";
/* reminders — computed fire times; nothing here delivers a notification */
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
/* conflicts — busy-time collisions, distinct from the visual overlap layout */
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
  rsvpLabel,
  statusLabel,
} from "./lib/attendees";
/* multi-calendar */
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
  accountDefaultCalendar,
  defaultAccount,
  findAccount,
  resolveDefaultCalendar,
  type CalendarAccount,
  type CalendarAccountGroup,
  type CalendarColor,
  type CalendarSource,
} from "./lib/calendar-sources";
/* ICS import */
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
/* recurrence expansion — `registerRecurrenceEngine` swaps in `rrule` or a backend */
export {
  expandRecurrence,
  registerRecurrenceEngine,
  getRecurrenceEngine,
  occurrenceKey,
  masterIdOf,
  occurrenceStartOf,
  isOccurrenceKey,
  nodesFor,
  nodeFor,
  entriesFor,
  segmentKey,
  withoutSegment,
  exdatesOf,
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
  selectionIndex,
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
/* move-to */
export { parseMoveTarget, describeMove, type MoveTarget, type MoveToOptions } from "./lib/move-to";
/* timeline — the row-binding seam, the window and its axis, and the grid slot */
export { byResourceId, type Lane, type LaneAdapter } from "./lib/lane";
export {
  resolveWindow,
  // the same pixel math the stock header and rows use, for a custom TimelineHeader or anything drawn over a row
  createHorizontalAxis,
  axisLabels,
  instantAtMinute,
  minutesFromStart,
  type AxisLabels,
  type TimelineWindow,
  type TimelineWindowConfig,
} from "./lib/timeline-window";
export type { KloqAxis } from "./lib/axis";
