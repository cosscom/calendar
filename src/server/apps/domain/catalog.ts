/**
 * The app catalog — code, not database. Apps are shipped, and what each one
 * can DO is expressed by which capability adapters it registers at
 * composition time; the catalog row is the part that's true regardless of
 * wiring: identity, auth method, kinds, and whether it meters.
 */

export const APP_KINDS = [
  "calendar",
  "contacts",
  "notes",
  "conferencing",
  "scheduling",
  "tasks",
] as const;

export type AppKind = (typeof APP_KINDS)[number];

export type AuthMethod =
  /** OAuth through identity/Better Auth (`linkSocial`). */
  | { readonly kind: "oauth" }
  /** A pasted secret, sealed in the vault. */
  | { readonly kind: "apiKey"; readonly help: string }
  /** A public resource address (ICS feed) — no credential at all. */
  | { readonly kind: "url" }
  | { readonly kind: "none" };

export interface AppDefinition {
  readonly id: string;
  readonly name: string;
  /** One sentence for the directory card. */
  readonly description: string;
  readonly auth: AuthMethod;
  readonly kinds: readonly AppKind[];
  /** Counts against the plan's install meter. Feeds don't (PLAN.pro.md). */
  readonly metered: boolean;
}

export const APP_CATALOG: readonly AppDefinition[] = [
  {
    id: "google",
    name: "Google Calendar",
    description: "Two-way sync — edits flow both directions, in seconds.",
    auth: { kind: "oauth" },
    // contacts + conferencing arrive in P2/P3 with their adapters.
    kinds: ["calendar"],
    metered: true,
  },
  {
    id: "ics",
    name: "Calendar feed",
    description: "Follow any public calendar by URL — read-only, kept fresh.",
    auth: { kind: "url" },
    kinds: ["calendar"],
    metered: false,
  },
];

export const appById = (id: string): AppDefinition | null =>
  APP_CATALOG.find((app) => app.id === id) ?? null;
