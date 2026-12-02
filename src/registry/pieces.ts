/**
 * The piece map — how the library source divides into separately installable
 * pieces. Each piece is a registry item (`npx shadcn add cosscom/calendar/<name>`),
 * built by `scripts/build-registry.mjs`; `scripts/check-pieces.mjs` fails when
 * a file imports from a piece its own piece does not declare in `dependsOn`.
 *
 * Registry source is copied into the consumer's repo, so an import of a file
 * from a piece they did not install does not compile. That makes the rule
 * one-directional: `core` imports nothing else, and an optional piece reaches
 * it as a plugin (`<Kloq plugins>`) rather than being imported by it.
 */

export interface PieceDef {
  /** the registry item name: `npx shadcn add cosscom/calendar/<name>` */
  name: string;
  title: string;
  description: string;
  /** pieces this one may import from; `"*"` is the all-in-one entry */
  dependsOn: readonly string[] | "*";
  /** paths under `packages/kloq/src`; a trailing slash claims a directory */
  files: readonly string[];
  /**
   * Pieces this one needs installed without importing them — a stylesheet, or
   * data another piece supplies. Registry dependencies are otherwise read off
   * the imports.
   */
  requires?: readonly string[];
  /** The import subpath: `@/components/kloq/<entry>` in source, `@kloq/kloq/<entry>` on npm. */
  entry?: string;
  /** The plugin `entry` exports, for `<Kloq plugins>`. */
  plugin?: string;
  /** A component `entry` exports that is rendered as a child of `<Kloq>`. */
  child?: string;
  /** A stylesheet the consumer imports once, under `components/kloq/`. */
  stylesheet?: string;
  /** Offered as a choice by the init wizard and the docs picker, under this heading. */
  group?: "Views" | "Features" | "Chrome" | "Look";
}

/** Every source file no other piece claims. */
export const CORE = "core";

const FEATURE = [CORE, "ui", "parts"] as const;

/**
 * Every piece drawn with coss ui brings `parts` along, imported or not, so the
 * core's own controls and scroll area match the rest of what was installed.
 */
const COSS_LOOK = ["parts"] as const;

export const PIECES: readonly PieceDef[] = [
  {
    name: CORE,
    title: "kloq core",
    entry: "core",
    stylesheet: "styles/kloq.css",
    description:
      "Headless calendar: the data model, drag engine, time grid and default event blocks, with no UI primitives.",
    dependsOn: [],
    files: [],
  },
  {
    name: "themes",
    title: "kloq themes",
    stylesheet: "styles/themes.css",
    group: "Look",
    description: "The eighteen named themes, light and dark, as one stylesheet.",
    dependsOn: [],
    requires: [CORE],
    files: ["styles/themes.css"],
  },
  {
    name: "ui",
    title: "kloq ui primitives",
    description: "The coss ui primitives the optional pieces are built from.",
    dependsOn: [CORE],
    files: ["ui/"],
  },
  {
    name: "parts",
    title: "coss parts",
    entry: "parts",
    plugin: "cossParts",
    description:
      "coss ui renderings of the core's plain controls, and the small composites other pieces share.",
    dependsOn: [CORE, "ui"],
    files: [
      "parts.ts",
      "calendar/coss-parts.tsx",
      "calendar/kbd-keys.tsx",
      "calendar/event-overflow.tsx",
      "calendar/scroll-viewport.tsx",
    ],
  },
  {
    name: "recurrence",
    title: "Recurrence scope chooser",
    entry: "recurrence",
    plugin: "recurrenceScope",
    group: "Features",
    description: "The this / this-and-following / all chooser for recurring events.",
    dependsOn: [CORE, "ui"],
    requires: COSS_LOOK,
    files: [
      "recurrence.tsx",
      "calendar/recurrence-scope-dialog.tsx",
      "calendar/use-recurrence-scope.tsx",
    ],
  },
  {
    name: "month-view",
    title: "Month view",
    entry: "month",
    plugin: "monthView",
    group: "Views",
    description: "Month view.",
    dependsOn: FEATURE,
    files: ["month.tsx", "calendar/month-view.tsx"],
  },
  {
    name: "year-view",
    title: "Year view",
    entry: "year",
    plugin: "yearView",
    group: "Views",
    description: "Year view.",
    dependsOn: FEATURE,
    requires: COSS_LOOK,
    files: ["year.tsx", "calendar/year-view.tsx"],
  },
  {
    name: "agenda-view",
    title: "Schedule view",
    entry: "agenda",
    plugin: "agendaView",
    group: "Views",
    description: "Schedule (agenda) view.",
    dependsOn: FEATURE,
    requires: COSS_LOOK,
    files: ["agenda.tsx", "calendar/agenda-view.tsx"],
  },
  {
    name: "context-menus",
    title: "Context menus",
    entry: "context-menus",
    plugin: "contextMenus",
    group: "Features",
    description: "Right-click menus for events and empty slots.",
    dependsOn: FEATURE,
    files: [
      "context-menus.tsx",
      "calendar/event-context-menu.tsx",
      "calendar/context-menu-shared.tsx",
    ],
  },
  {
    name: "timeline-view",
    title: "Resource timeline view",
    entry: "timeline",
    plugin: "timelineView",
    group: "Views",
    description: "Resource timeline view, with its own right-click menus.",
    dependsOn: [...FEATURE, "context-menus"],
    files: ["timeline/"],
  },
  {
    name: "event-panel",
    title: "Event panel",
    entry: "event-panel",
    plugin: "eventPanel",
    group: "Features",
    description: "The event editor, with the recurrence builder and reminders.",
    dependsOn: FEATURE,
    files: [
      "event-panel.tsx",
      "calendar/event-panel.tsx",
      "calendar/rrule-builder.tsx",
      "calendar/reminder-field.tsx",
      "calendar/calendar-field.tsx",
      "calendar/attendee-chip.tsx",
      "calendar/use-anchored-panel.ts",
      "calendar/use-panel-keys.ts",
      "calendar/use-time-edit.ts",
      "calendar/use-follow-drag.ts",
    ],
  },
  {
    name: "command",
    title: "Command palette",
    entry: "command",
    plugin: "commandPalette",
    group: "Features",
    description: "The ⌘K palette, quick add and move-to.",
    dependsOn: FEATURE,
    // "Set theme…" lists the named themes
    requires: ["themes"],
    files: [
      "command.tsx",
      "calendar/kloq-command.tsx",
      "calendar/quick-add-input.tsx",
      "calendar/move-to-input.tsx",
    ],
  },
  {
    name: "shortcuts",
    title: "Shortcuts sheet",
    entry: "shortcuts",
    plugin: "shortcuts",
    group: "Features",
    description: "The keyboard shortcuts sheet.",
    dependsOn: FEATURE,
    files: ["shortcuts.tsx", "calendar/shortcuts-overlay.tsx"],
  },
  {
    name: "toolbar",
    title: "Toolbar",
    entry: "toolbar",
    child: "KloqToolbar",
    group: "Chrome",
    description: "The app bar: navigation, view switcher, date picker.",
    dependsOn: FEATURE,
    requires: COSS_LOOK,
    files: [
      "toolbar.ts",
      "calendar/chrome.tsx",
      "calendar/nav.tsx",
      "calendar/month-year-picker.tsx",
    ],
  },
  {
    name: "calendar-list",
    title: "Calendar list",
    entry: "calendar-list",
    group: "Chrome",
    description: "The calendar sidebar list.",
    dependsOn: FEATURE,
    requires: COSS_LOOK,
    files: ["calendar-list.ts", "calendar/calendar-list.tsx"],
  },
  {
    name: "settings",
    title: "Settings dialog",
    entry: "settings",
    group: "Chrome",
    description: "The settings dialog.",
    dependsOn: [...FEATURE, "calendar-list"],
    requires: COSS_LOOK,
    files: ["settings.ts", "calendar/settings-dialog.tsx"],
  },
  {
    name: "design-mode",
    title: "Design mode",
    entry: "design-mode",
    plugin: "designMode",
    group: "Features",
    description: "Design mode: annotations, inspector and theme picker.",
    dependsOn: FEATURE,
    // its theme tab lists the named themes
    requires: ["themes", ...COSS_LOOK],
    files: ["design-mode/"],
  },
  {
    name: "kloq",
    title: "kloq",
    description:
      "The calendar itself — every piece wired together: the full MIT-licensed source (drag engine, views, themes, ⌘K, design mode) copied into your repo.",
    dependsOn: "*",
    files: ["index.ts", "kloq.tsx"],
  },
];
