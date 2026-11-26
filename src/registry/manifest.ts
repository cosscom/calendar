/**
 * The registry catalog. Two kinds of item ship:
 *
 *  - the library's pieces — `core`, the views, the event panel, ⌘K and so on,
 *    plus `kloq`, which is all of them wired together. They are defined in
 *    `./pieces.ts` and their file lists are computed from the source.
 *  - the add-on blocks below, hand-listed files built on the library.
 *
 * `scripts/build-registry.mjs` imports both (Node's native type stripping) and
 * writes two things: `src/registry/generated.json`, with file contents
 * inlined, which the hosted `/r/[name]` route serves; and the root
 * `registry.json`, which `npx shadcn add cosscom/calendar/<name>` reads
 * straight from GitHub.
 *
 * The npm package `@kloq/kloq` is the compiled build. The registry serves the
 * source, copied into the consumer's repo under `components/kloq/…`.
 *
 * The blocks are written against the workspace's `"kloq"` specifiers so they
 * compile in this repo; the build rewrites those imports to the copied-source
 * paths (IMPORT_REWRITES in the script). GitHub serves files untouched, so the
 * blocks are on the hosted registry only.
 */

export interface RegistryItemDef {
  name: string;
  title: string;
  description: string;
  type: "registry:block" | "registry:component";
  /** npm deps the shadcn CLI should install alongside the files */
  dependencies: string[];
  /** other registry items the CLI must install first: full URLs, or a bare name from the consumer's own ui registry */
  registryDependencies?: string[];
  files: {
    /** repo path under src/registry */
    path: string;
    /** where the CLI drops it in the consumer's project */
    target: string;
  }[];
}

/** Where the hosted registry lives. The route swaps in the deployed origin at request time. */
export const REGISTRY_ORIGIN = "https://www.kloq.dev";

/** The GitHub address prefix: `npx shadcn add cosscom/calendar/<name>`. */
export const GITHUB_REPO = "cosscom/calendar";

export const itemUrl = (name: string) => `${REGISTRY_ORIGIN}/r/${name}.json`;

/** The whole calendar — the registry dependency every add-on block declares. */
export const CORE_ITEM_URL = itemUrl("kloq");

/**
 * Every npm package the library source imports. The build computes each
 * piece's own list from its imports and fails if their union is not this.
 */
export const LIBRARY_DEPENDENCIES = [
  "@base-ui/react",
  "class-variance-authority",
  "clsx",
  "lucide-react",
  "tailwind-merge",
];

export const BLOCK_ITEMS: RegistryItemDef[] = [
  {
    name: "calendar",
    title: "Calendar starter",
    description:
      "A full-page kloq calendar with the stock toolbar — the quick start as a drop-in block.",
    type: "registry:block",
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
    name: "timeline",
    title: "Resource timeline",
    description:
      "Rooms, staff or machines as rows along a horizontal time axis — drag to book, drag across rows to reassign.",
    type: "registry:block",
    dependencies: [],
    registryDependencies: [CORE_ITEM_URL],
    files: [
      {
        path: "src/registry/timeline/timeline.tsx",
        target: "components/kloq-blocks/timeline.tsx",
      },
    ],
  },
  {
    name: "appointment-book",
    title: "Appointment book",
    description:
      "The chart a front desk runs its day from, on the resource timeline — a row per chair, room or bay, status as fill, and a slot finder that lays one-click openings into the rows. The sample is a salon.",
    type: "registry:block",
    dependencies: ["lucide-react"],
    // the bare core and two pieces, not the whole calendar: this block mounts no event panel or ⌘K
    registryDependencies: [itemUrl("core"), itemUrl("parts"), itemUrl("timeline-view"), "button"],
    files: [
      {
        path: "src/registry/appointment-book/appointment-book.tsx",
        target: "components/kloq-blocks/appointment-book/appointment-book.tsx",
      },
      {
        path: "src/registry/appointment-book/chart.tsx",
        target: "components/kloq-blocks/appointment-book/chart.tsx",
      },
      {
        path: "src/registry/appointment-book/use-book.tsx",
        target: "components/kloq-blocks/appointment-book/use-book.tsx",
      },
      {
        path: "src/registry/appointment-book/salon.ts",
        target: "components/kloq-blocks/appointment-book/salon.ts",
      },
    ],
  },
  {
    name: "utc-gutter",
    title: "UTC gutter",
    description:
      "A two-column time axis (UTC + local) for the TimeGutter slot — the slot contract in its simplest useful form.",
    type: "registry:component",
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
    dependencies: [],
    registryDependencies: [CORE_ITEM_URL],
    files: [
      {
        path: "src/registry/zone-gutter/zone-gutter.tsx",
        target: "components/kloq-blocks/zone-gutter.tsx",
      },
    ],
  },
];
