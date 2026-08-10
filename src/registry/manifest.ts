/**
 * The registry catalog — which items exist and which source files each
 * ships. `scripts/build-registry.mjs` imports this (Node's native type
 * stripping), inlines the file contents, and writes
 * `src/registry/generated.json`; the `/r/[name]` route serves that.
 *
 * kloq is registry-only: there is no npm package. The `kloq` item IS the
 * calendar — the whole library source, copied into the consumer's repo —
 * and every item is pro: fetching any of them requires a registry token
 * belonging to a paid plan.
 *
 * Items with `sourceRoot` have their file list computed by the build script
 * (everything under the root except tests and benches), targeted to
 * `components/kloq/…` preserving structure. Items with explicit `files`
 * additionally get their imports rewritten from the workspace's `"kloq"`
 * specifiers to the copied-source paths — see IMPORT_REWRITES in the script.
 */

export interface RegistryItemDef {
  name: string;
  title: string;
  description: string;
  type: "registry:block" | "registry:component";
  pro: boolean;
  /** npm deps the shadcn CLI should install alongside the files */
  dependencies: string[];
  /** other registry items (full URLs) the CLI must install first */
  registryDependencies?: string[];
  /** copy an entire tree (repo-relative); mutually exclusive with `files` */
  sourceRoot?: string;
  files?: {
    /** repo path under src/registry */
    path: string;
    /** where the CLI drops it in the consumer's project */
    target: string;
  }[];
}

/** The registry dependency every add-on block declares on the core. */
export const CORE_ITEM_URL = "https://kloq.dev/r/kloq.json";

export const REGISTRY_ITEMS: RegistryItemDef[] = [
  {
    name: "kloq",
    title: "kloq",
    description:
      "The calendar itself — the full library source (drag engine, views, themes, ⌘K, design mode) copied into your repo as code you own.",
    type: "registry:component",
    pro: true,
    dependencies: [
      "@base-ui/react",
      "class-variance-authority",
      "clsx",
      "lucide-react",
      "tailwind-merge",
    ],
    sourceRoot: "packages/kloq/src",
  },
  {
    name: "calendar",
    title: "Calendar starter",
    description:
      "A full-page kloq calendar with the stock toolbar — the quick start as a drop-in block.",
    type: "registry:block",
    pro: true,
    dependencies: [],
    registryDependencies: [CORE_ITEM_URL],
    files: [
      {
        path: "src/registry/calendar/calendar.tsx",
        target: "components/kloq-blocks/calendar.tsx",
      },
    ],
  },
  {
    name: "utc-gutter",
    title: "UTC gutter",
    description:
      "A two-column time axis (UTC + local) for the TimeGutter slot — the slot contract in its simplest useful form.",
    type: "registry:component",
    pro: true,
    dependencies: [],
    registryDependencies: [CORE_ITEM_URL],
    files: [
      {
        path: "src/registry/utc-gutter/utc-gutter.tsx",
        target: "components/kloq-blocks/utc-gutter.tsx",
      },
    ],
  },
  {
    name: "zone-gutter",
    title: "Zone gutter",
    description:
      "A time axis with extra columns for any IANA zones, DST-correct against the represented day.",
    type: "registry:component",
    pro: true,
    dependencies: [],
    registryDependencies: [CORE_ITEM_URL],
    files: [
      {
        path: "src/registry/zone-gutter/zone-gutter.tsx",
        target: "components/kloq-blocks/zone-gutter.tsx",
      },
    ],
  },
  {
    name: "booking-picker",
    title: "Booking picker",
    description:
      "A booking-page slot picker: busy times as the backdrop, snapped slot clicks, a draft block you can re-place, confirm.",
    type: "registry:block",
    pro: true,
    dependencies: [],
    registryDependencies: [CORE_ITEM_URL],
    files: [
      {
        path: "src/registry/booking-picker/booking-picker.tsx",
        target: "components/kloq-blocks/booking-picker.tsx",
      },
    ],
  },
];
