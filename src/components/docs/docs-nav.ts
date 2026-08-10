/**
 * The docs information architecture — one flat, ordered model that the
 * sidebar, the prev/next pager and the overview page all render from, so a
 * new page is one entry here plus its `page.tsx`.
 */

export interface DocPageMeta {
  /** URL segment under /docs — "" is the overview. */
  slug: string;
  title: string;
  /** One line, used by the pager and the overview index. */
  description: string;
}

export interface DocGroup {
  label: string;
  pages: DocPageMeta[];
}

export const DOCS_NAV: DocGroup[] = [
  {
    label: "Getting started",
    pages: [
      { slug: "", title: "Overview", description: "What kloq is and how the pieces fit." },
      { slug: "installation", title: "Installation", description: "One CLI command; the calendar lands in your repo as source." },
      { slug: "quick-start", title: "Quick start", description: "A working calendar in one component." },
      { slug: "playground", title: "Playground", description: "Every prop on knobs, with a snippet that writes itself." },
    ],
  },
  {
    label: "Registry",
    pages: [
      { slug: "registry", title: "The registry", description: "How kloq ships: pro blocks you install and own." },
      { slug: "registry-pro", title: "Tokens & access", description: "Mint a token, wire components.json, install anywhere." },
    ],
  },
  {
    label: "Core concepts",
    pages: [
      { slug: "events", title: "Events", description: "CalEvent: timed vs all-day, instants, colors, attendees." },
      { slug: "controlled-state", title: "Controlled state", description: "view, date and events as controlled or uncontrolled props." },
      { slug: "persistence", title: "Persistence", description: "localStorage by default, adapters for everything else." },
      { slug: "optimistic-sync", title: "Optimistic sync", description: "onCommit, the revert spring, and range fetching." },
      { slug: "views", title: "Views & navigation", description: "Day, week, n-day, month, agenda, year — and moving between them." },
    ],
  },
  {
    label: "Customization",
    pages: [
      { slug: "theming", title: "Theming", description: "Fourteen themes, light/dark schemes, zero-flash SSR restore." },
      { slug: "slots", title: "Slots", description: "Swap any visual piece; the drag engine keeps the physics." },
      { slug: "chrome", title: "Toolbar & chrome", description: "Kloq.Toolbar, Kloq.Nav, Kloq.Reset and useKloq()." },
      { slug: "settings", title: "Settings dialog", description: "kloq/settings — the preferences model and dialog." },
    ],
  },
  {
    label: "Interaction",
    pages: [
      { slug: "command-palette", title: "Command palette", description: "⌘K, the open command registry, and custom commands." },
      { slug: "keyboard", title: "Keyboard", description: "Navigation, nudging, remappable keybinds, the ? overlay." },
      { slug: "quick-add", title: "Quick add", description: "Natural-language event entry and its pure parser." },
      { slug: "design-mode", title: "Design mode", description: "⌥D — annotation pins, live inspect, the craft bus." },
    ],
  },
  {
    label: "Advanced",
    pages: [
      { slug: "time-zones", title: "Time zones", description: "Display zone, extra gutter columns, per-event authored zones." },
      { slug: "recurrence", title: "Recurrence", description: "Repeating events, RRULE, and drag semantics on instances." },
      { slug: "ics", title: "ICS import & export", description: "RFC 5545 in and out — toICS, downloadICS, feeds." },
      { slug: "api", title: "API reference", description: "Every export of kloq and its subpaths, in one place." },
    ],
  },
];

export const DOCS_FLAT: DocPageMeta[] = DOCS_NAV.flatMap((g) => g.pages);

export function docHref(slug: string): string {
  return slug === "" ? "/docs" : `/docs/${slug}`;
}

export function docNeighbors(slug: string): {
  prev: DocPageMeta | null;
  next: DocPageMeta | null;
} {
  const i = DOCS_FLAT.findIndex((p) => p.slug === slug);
  if (i === -1) return { prev: null, next: null };
  return { prev: DOCS_FLAT[i - 1] ?? null, next: DOCS_FLAT[i + 1] ?? null };
}
