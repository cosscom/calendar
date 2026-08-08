# kloq Apps — the integration platform plan

_Last updated: 2026-08-08. Companion to `PLAN.app.md` (app), `PLAN.pro.md`
(billing). This doc covers the generic **App** model: catalog, installs,
encrypted credentials, capabilities, and the migration from today's
calendar-only `sync` context._

**Goal:** one DDD-clean way to install anything — Google, Outlook, ICS
feeds, Notion, Zoom — where an *app* can serve several *capabilities*
(Calendar, Contacts, Notes, Conferencing, Scheduling, Tasks) through
capability-specific ports, with credentials stored once, encrypted, behind
a vault port.

## What this generalizes (already built)

The `sync` context is a single-capability version of this design, and every
piece of it survives:

| Today (`sync`) | Becomes |
| --- | --- |
| `CalendarConnection` (provider tag, nullable Better Auth `accountId`) | `Installation` in the new `apps` context |
| `CalendarProviderPort` + capability flags (`requiresAuth/supportsPush/supportsWatch`) | The **calendar capability port** — one of several capability ports an app's adapter set can implement |
| `providers[]` + `providerFor()` dispatch | The app **catalog** (code-level registry of `AppDefinition`s) |
| `AccessTokenPort` (identity) | One arm of the generalized `AccessPort` (`oauth` arm; new arms: `apiKey`, `none`) |
| `connection_calendars`, outbox, Inngest debounce/poll/watch | Unchanged — calendar-capability state, keyed by install |
| Billing's `maxConnections` | `maxInstalls` of **authenticated** apps (feeds stay free/unmetered, as PLAN.pro.md decided) |

## Core model

### AppDefinition — the catalog (code, not DB)

Apps are shipped, not user-created; a DB catalog would be config theatre.

```ts
// apps/domain/catalog.ts (pure)
type AppKind =
  | "calendar" | "contacts" | "notes"
  | "conferencing" | "scheduling" | "tasks";

type AuthMethod =
  | { kind: "oauth" }                 // via identity/Better Auth linkSocial
  | { kind: "apiKey"; help: string }  // pasted secret → vault
  | { kind: "url" }                   // public resource (ICS feed)
  | { kind: "none" };

interface AppDefinition {
  readonly id: string;                 // "google" | "ics" | "outlook" | "zoom" | "notion"
  readonly name: string;
  readonly auth: AuthMethod;
  readonly kinds: readonly AppKind[];  // "apps can be multiple types"
  readonly metered: boolean;           // counts against maxInstalls
}
```

The catalog row says *what* an app is; the **adapter set** says what it can
*do*. Registered at composition time (`apps/index.ts`), exactly like
`providers: [google, ics]` today:

```ts
interface AppAdapters {
  readonly definition: AppDefinition;
  readonly calendar?: CalendarProviderPort;      // exists today
  readonly contacts?: ContactsProviderPort;      // P2
  readonly notes?: NotesProviderPort;            // P4
  readonly conferencing?: ConferencingPort;      // P3
  // scheduling/tasks ports arrive with their first app
}
```

A capability engine asks the catalog "who implements X?" — Google shows up
under calendar AND contacts AND conferencing; ICS only under calendar. No
inheritance hierarchy: **composition of capability ports over a shared
installation**, which is the DDD-honest version of "everything inherits App".

### Installation — one row per installed app instance

Generalizes `calendar_connections` (a migration, not a rewrite — see below):

```
app_installs
  id            pk
  user_id       fk user cascade
  app_id        text            -- catalog id ("google", "ics", …)
  account_id    text null       -- Better Auth account row (oauth apps)
  credential_id text null       -- app_credentials row (apiKey apps)
  label         text            -- "sean@brydon.io", "UK Holidays", "Acme Zoom"
  status        text            -- active | expired | revoked | error
  last_error    text null
  settings      jsonb null      -- per-install knobs (enabled kinds, app opts)
  created_at / updated_at
```

- An install may have **neither** credential (feeds) — same nullable
  `account_id` shape shipped in migration 0007.
- `settings.enabledKinds` lets a user install Google but switch Contacts
  off — capability opt-in per install, defaulting to all the plan allows.
- Multiple installs of the same app are allowed where it makes sense
  (several Google accounts, several feeds); the catalog can flag
  `singleton: true` later if an app needs it.

### Credentials — the vault

Two storage regimes, one port:

1. **OAuth apps** — tokens stay where they are: Better Auth's `account`
   table via the existing refresh machinery. One config change ships with
   P0: **enable Better Auth's OAuth token encryption** (it already has the
   `decryptOAuthToken` path; we currently store plaintext).
2. **API-key apps** — new table, sealed with AES-256-GCM:

```
app_credentials
  id          pk
  user_id     fk user cascade
  app_id      text
  ciphertext  text      -- base64: iv ‖ tag ‖ sealed JSON payload
  key_version text      -- which KLOQ_CREDENTIALS_KEY sealed it
  created_at / updated_at
```

- Key from env: `KLOQ_CREDENTIALS_KEY` (32 bytes, base64). `key_version`
  makes rotation a background re-seal job instead of a migration.
- The application layer never sees plaintext or crypto: it holds a
  `CredentialRef` and calls one port —

```ts
// apps/application/ports.ts
interface AccessPort {
  /** Null = the grant is gone (revoked/expired) — a product state. */
  access(install: Installation): Promise<Access | null>;
}
type Access =
  | { kind: "bearer"; token: string }   // oauth (via identity) & apiKey alike
  | { kind: "none" };
```

- Adapters receive `Access`, not "an access token" — today's
  `accessToken: string` parameters on `CalendarProviderPort` widen to this
  in P0 (mechanical change; Google reads `bearer`, ICS reads `none`).
- The vault (`apps/infra/vault.ts`) is the only file that imports
  `node:crypto` for this; plaintext exists only inside `access()`.
- Secrets never round-trip to the client: the settings UI shows
  `••••` + created date; "replace key" overwrites, never reveals.

### Capability ports (what each Kind means in code)

| Kind | Port (sketch) | Engine that consumes it |
| --- | --- | --- |
| calendar | `CalendarProviderPort` — as shipped (full/delta/watch/push) | today's sync engine, unchanged |
| contacts | `listContacts(access)` / `deltaContacts(access, cursor)` | inbound-only sweep → **people** context (merge by email with the participant projection) |
| notes | `listNotes(access, cursor)` → title/body/timestamps | inbound sweep → `meeting_notes` (source = app id; the attach scorer already exists) |
| conferencing | `createMeetingLink(access, {title, start, end})` → url | **on-demand action**, not a sync: the panel's Meet chip and event create call it |
| scheduling | booking-page providers (import busy/links) | later; kloq-native scheduling links are their own context and NOT an app |
| tasks | `listTasks` / `completeTask` | later (Todoist/Linear) |

Two engine shapes, deliberately: **sync capabilities** (calendar, contacts,
notes, tasks) run through the install-scoped Inngest machinery; **action
capabilities** (conferencing, scheduling) are called inline by use cases.
The generic event becomes `app/sync.requested { installId, kind }` with
`calendar/sync.requested` kept as an alias until nothing sends it.

## Context boundaries after the change

```
apps        — catalog, installs, vault, AccessPort, install/uninstall use cases
sync        — the CALENDAR capability engine (rename to calendar-sync optional,
              not required; it now takes installId where it took connectionId)
people      — consumes the contacts + notes capability engines' output
scheduling  — unchanged (the calendar itself)
billing     — maxConnections → maxInstalls (metered apps only); the floor
              mechanics from PLAN.pro.md apply unchanged
identity    — unchanged; AccessPort's oauth arm wraps AccessTokenPort
```

Dependency rule stays: `apps` domain → nothing; capability engines depend on
`apps`' ports; `people`/`scheduling` never learn an app exists — they keep
receiving domain-shaped writes through their application services.

## Migration (no user-visible break)

1. `app_installs` created; one row backfilled per `calendar_connections`
   row (`app_id` = `provider`, same account/label/status).
2. `connection_calendars.connection_id` → `install_id` (rename +
   re-point FK). The calendar engine's queries change one column name.
3. `calendar_connections` dropped after the backfill migration verifies
   counts match.
4. Settings' "Connected accounts" + "Calendar feeds" sections become the
   **Apps** section reading installs; the connect/subscribe actions call
   `apps.install(...)` under the hood. URLs and OAuth callbacks unchanged.

## Phases

- **P0 — the `apps` context** ✅ (2026-08-08): catalog + installs table +
  in-place backfill migration (0009/0010; physical column names kept to
  dodge interactive rename prompts), vault + `AccessPort`, adapters take
  `Access`, Better Auth token encryption on, billing counts metered
  installs. Live-verified: real installs migrated and syncing.
- **P1 — Apps directory UI** ✅ (2026-08-08): one settings "Apps" section —
  unified installed list (app badge, per-auth actions, status) + directory
  cards with kind badges and per-auth install flows (OAuth button / URL
  form). Upgrade gating preserved. Capability toggles deferred to P2 as
  decided.
- **P2 — second capability, same app: Google Contacts** ✅ (2026-08-08):
  `ContactsProviderPort` + People API adapter (sync tokens; expired cursor →
  full resync, which also replaces the install's profiles wholesale), new
  `contact_profiles` enrichment table in people (decorates projected people
  by email — name fill + photo — never creates rows), sweep gated by
  `entitlements.contacts` + per-install `enabledKinds` (toggle UI shipped),
  triggered from the Inngest connection sync + connect/sync-now actions.
  `contacts.readonly` scope added to the connect flow (re-consent offered
  via Reconnect, not forced). Also: failed OAuth links now land back in
  settings/welcome with readable copy instead of Better Auth's error page.
- **P3 — first apiKey app: Zoom (conferencing)** 🔶 (2026-08-08, built,
  not live-verified — no Zoom S2S app exists yet): catalog gains `zoom`
  (apiKey with declared `fields`; Server-to-Server OAuth creds), generic
  `installApiKeyApp` use case (validate → probe → seal → install, metered),
  uninstall deletes the sealed credential, `AccessPort` grew per-app token
  exchangers (Zoom mints cached bearer tokens from the sealed payload),
  `ConferencingProviderPort` + Zoom adapter + `createMeetingLink` action
  capability with `createMeetingLinkAction` at the interface. Settings
  directory renders apiKey install forms from catalog fields. REMAINING:
  wire the panel's Meet chip to `createMeetingLinkAction` (packages/kloq
  is under concurrent work), and live-verify once a Zoom app exists.
- **P4 — Notion (notes)** — second apiKey app, first notes sync; feeds
  the existing attach pipeline. **Outlook** lands whenever the Azure app
  registration exists — under this model it is only: one catalog entry +
  one `CalendarProviderPort` adapter + Better Auth `microsoft` provider.

## Open questions (decide before P1 ships)

- **Marketing name for the meter** — "connected apps" vs "connections";
  billing copy + pricing page follow.
- **Capability toggles v1** — per-install toggles in P1, or all-on until
  P2 makes them meaningful? (Leaning: ship the storage in P0, the UI in P2.)
- **`KLOQ_CREDENTIALS_KEY` custody** — env var on Vercel is P0; note that
  rotating requires the re-seal job before old-key removal.
