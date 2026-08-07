# kloq.dev — app plan

_Last updated: 2026-08-07. Companion to `PLAN.md` (the component). This doc
covers everything **outside** the shareable `kloq` package: the hosted app,
auth, persistence, and calendar sync._

**Goal:** kloq.dev is a real calendar app built *on* the `kloq` component.
Standalone-first: it is a complete calendar with zero connections. Connecting
Google/Outlook is an optional enhancement, never a requirement.

## Decisions (settled)

| Concern | Choice | Why |
| --- | --- | --- |
| Auth | **Better Auth** — email/password + Google social | Provider tokens live in *our* DB; `getAccessToken()` auto-refreshes; Microsoft is the same pattern later |
| Login vs connect | **Separate grants.** Login uses basic scopes only; calendar connect is always `linkSocial` with calendar scopes | Keeps the scary consent screen off the login wall; email/password users and Google users connect through the identical flow; enables multiple calendars per user |
| Database | **Postgres** (plain `pg` + Drizzle). Local Docker for dev; hosting provider decided later (PlanetScale Postgres is the leading candidate) | Nothing may depend on provider-specific features — swap must be a connection-string change |
| Sync engine | **Inngest** | Sync work is short, bursty, event-triggered. Per-key concurrency (`limit: 1` per connection) kills sync races declaratively; runs inside the Next.js app on Vercel |
| Email | Resend (verification, password reset) | Needed by Better Auth email/password |
| Backend style | **DDD-lite / hexagonal** — see below | Domain logic stays pure and testable; providers are adapters behind ports |

## Architecture principle

> The `kloq` component only ever renders **kloq events**. It never knows
> Google exists. Providers are *sources* that feed the native event store.

A standalone user is simply a user with zero connections — not a mode.

## Bounded contexts

Three contexts, each owning its tables, with communication via application
services and domain events (no context reaches into another's tables).

### 1. Identity & Access (`identity`)
Thin. Better Auth owns the mechanics (user, session, account, verification
tables); this context wraps it and is the only place that imports
`better-auth`. Exposes: current user, sign-up/in, `linkSocial`, and — for the
sync context — an **AccessTokenPort** (`getAccessToken(connectionId)`), so
token refresh details never leak outward.

### 2. Scheduling (`scheduling`) — the core domain
Kloq-native calendars and events. This is where invariants live.

- **Entities / VOs:** `Calendar` (user-owned, color, name), `Event`
  (mirrors the `CalEvent` discriminated union from `packages/kloq`: timed
  with ISO instants, or all-day with exclusive end), `EventOrigin`
  (`local` | synced `{ provider, externalId, etag }`).
- **Invariants (pure functions, no I/O):** end > start; all-day end is
  exclusive. Synced events are editable — an edit marks the event `dirty`
  and records a domain event for the outbound push (see Sync design). Until
  outbound push ships (milestone 4), synced events are rejected as read-only
  at the domain layer — a temporary guard, not the design.
- **Use cases:** create/update/delete event, list events in range, manage
  calendars, ICS import/export (component already exports ICS).
- **Preferences:** per-user `defaultCalendarId` — where quick-create and
  drag-create land when the user doesn't pick. Falls back to the user's
  kloq-native calendar; connecting a provider offers (but never forces)
  switching the default to a mirrored calendar. Lives here, not in Identity:
  it's a scheduling concern.
- **Port:** `EventRepository`, `CalendarRepository` (Drizzle implementations
  in infra).

### 3. Sync (`sync`)
Connections to external providers and the machinery that mirrors their events
into Scheduling.

- **Entities:** `CalendarConnection` — points at Better Auth's `account` row,
  holds provider, selected external calendar ids, sync state (`syncToken` /
  delta link), watch-channel id + expiry, status
  (`active | expired | revoked | error`).
- **Ports:** `CalendarProviderPort` — `listCalendars`, `deltaSync(token)`,
  `fullSync()`, `watch()/unwatch()`. One adapter per provider
  (`GoogleCalendarAdapter` first, `MicrosoftGraphAdapter` later).
- **Anti-corruption layer:** each adapter maps provider payloads →
  `ExternalEvent` (our shape) at the boundary. Google's recurrence quirks,
  Microsoft's timezone quirks: contained in the adapter, nowhere else.
- **Writes into Scheduling** only via an application service
  (`applyExternalChanges`), never direct table writes.

Shared kernel (tiny, deliberate): branded id types, time primitives, the
`Result` type. If it grows past a file or two, something's misplaced.

## Directory layout

```
src/
  app/                       # Next.js routes — interface layer only
    (marketing)/             # landing, docs
    (app)/calendar/          # the product: <Kloq> wired to server persistence
    api/auth/[...all]/       # Better Auth handler
    api/inngest/             # Inngest handler
    api/webhooks/google/     # push-notification receiver (ping → emit event)
  server/
    shared/                  # kernel: ids, time, Result
    identity/
      index.ts               # public surface of the context
      auth.ts                # Better Auth config (only better-auth import site)
      access-token.ts        # AccessTokenPort impl
    scheduling/
      domain/                # entities, VOs, invariants — pure, zero deps
      application/           # use cases; depend on ports + domain only
      infra/                 # Drizzle repositories, schema for this context
    sync/
      domain/
      application/           # applyExternalChanges, renewWatches, reconcile
      infra/
        google/              # GoogleCalendarAdapter (ACL lives here)
      inngest/               # function definitions (thin: parse → use case)
  db/                        # drizzle config, migrations, schema barrel
```

Dependency rule (enforce by review, later by eslint boundaries):
`domain → nothing`, `application → domain + ports`, `infra → anything`,
`app/ → application only` (routes never touch Drizzle or domain directly).

## How the component plugs in

`<Kloq>` already has the seams we need: controlled events, `onCommit`
optimistic seam, `persistence` adapter. The app supplies a server-backed
persistence adapter: reads via a range-scoped query (server component or
route handler → `listEventsInRange`), writes via server actions calling
Scheduling use cases. Optimistic UI + revert-on-failure is already the
component's job (`FakeServer` proved the seam) — the app just makes the
promise real.

**Calendar awareness (component surface — mostly already built):**
`packages/kloq/src/lib/calendar-sources.ts` already owns this seam: a
registry of accounts (provider as free-text tag — the component never
branches on it) and calendars with palette-keyed colors, visibility, and
per-account `defaultCalendarId`; `CalEvent` carries `calendarId`; a sidebar
calendar list exists. The app registers what it found (kloq-native calendar +
mirrored provider calendars, labeled by account) via this registry. Remaining
gaps to audit/fill app-side of milestone 2: a calendar selector in the event
panel, create gestures honoring the default calendar, and whatever the
server persistence adapter needs exposed.

## Sync design

**Two-way.** Inbound (provider → kloq) ships first because outbound depends
on its plumbing, but the architecture is designed for both directions from
day one.

### Inbound (provider → kloq)

**Flow:** Google webhook ping → route responds 200 immediately and emits
`calendar/sync.requested { connectionId }` → Inngest function (concurrency
key = connectionId, limit 1, debounced ~5s to fold ping bursts) → adapter
`deltaSync(syncToken)` → `applyExternalChanges` upserts/deletes by
`(provider, externalId)` → store new `syncToken`.

**Scheduled (Inngest cron):**
- Renew Google watch channels before their ~7-day expiry.
- Fallback poll every ~15 min per active connection (missed webhooks; also
  the *only* sync path in local dev — no public HTTPS).
- On `410 Gone` (invalidated sync token): full re-sync, treated as routine.

**Failure states are product states:** token revoked / consent withdrawn
flips the connection to `revoked` and the UI shows a reconnect prompt.

### Outbound (kloq → provider)

**Outbox pattern**, which is also the DDD-clean seam: Scheduling use cases
never call Google. An edit/create/delete touching a synced calendar writes
the change *and* an `outbox` row in the same transaction; an Inngest function
(same per-connection concurrency key as inbound, so the two directions never
interleave for one connection) drains the outbox and calls the provider
adapter (`createEvent` / `patchEvent` / `deleteEvent` join
`CalendarProviderPort`).

- **Optimistic writes:** the local change lands immediately (the component's
  optimistic seam already covers this); the push is async. Push failure after
  retries surfaces on the event as `sync: failed` with a retry affordance —
  the local edit is never rolled back silently.
- **Echo suppression:** every push stores the etag/updated stamp Google
  returns on the event row. When the inbound delta replays our own write, the
  matching etag makes `applyExternalChanges` a no-op. No self-loops.
- **Conflict policy — last-writer-wins, provider wins ties:** if inbound
  delta brings a change for an event with a pending outbox row, compare
  `updated` stamps; the loser is dropped (and if the provider wins, the
  outbox row is cancelled and the local event overwritten). Crude but
  predictable; per-field merge is explicitly out of scope.
- **Deletes:** tombstone locally (`deletedAt`), push the delete, hard-delete
  on ack — so a failed delete push can't resurrect the event in the UI.
- **Creates in a mirrored calendar** push upstream and adopt Google's id as
  `externalId` on ack (the outbox row keys by local event id until then).

**Google gotchas (bake in from day one):** refresh token only arrives on
first consent (`access_type=offline`, `prompt=consent`) — handle its absence
explicitly; calendar scopes are "sensitive" so production needs Google app
verification (start the review early; dev works in testing mode with
allowlisted accounts).

## Onboarding

1. Sign up — email/password or Google (basic scopes).
2. One optional step: **Connect a calendar** (`linkSocial` + calendar scopes,
   then pick which external calendars to mirror) — or **Skip** → empty
   standalone calendar, fully usable.
3. After a connect: "Where should new events go by default?" — one-tap choice
   between the kloq calendar and a mirrored one (sets `defaultCalendarId`).
   Skipping keeps the kloq calendar as default.
4. Connect is always available later from settings; same flow, no special
   cases based on how the user authenticated. Settings also owns: default
   calendar, per-calendar visibility, mirrored-calendar selection, and
   connection status (with reconnect when `revoked`).

## Status — 2026-08-07

Milestones 1 and 2 are **built and largely verified** (one verification thread
still open, below). All work was done by parallel agents, then gated.

- **Foundation** ✅ — Docker Postgres (host port 5433 on this machine; 5432
  default via `KLOQ_DB_PORT`), Drizzle + migrations, Better Auth
  (email/password live and proven end-to-end; Google wired but dormant until
  `GOOGLE_CLIENT_ID/SECRET` are set), context skeletons + dependency rule.
- **Scheduling context** ✅ — pure domain w/ tagged errors, ownership-enforced
  use cases, Drizzle repos; all-day = UTC-midnight timestamptz pairs +
  `all_day` flag; `start/end_offset` columns keep timed round-trips
  byte-exact. The provisioning race is a **database guarantee**: `is_primary`
  partial unique index (migration 0002, backfilled), `INSERT … ON CONFLICT`,
  concurrency-tested against real Postgres. 118 server tests.
- **Component surface** ✅ — audit found most pre-built (`calendar-sources`
  registry, default stamping on every create gesture, visibility, tinting).
  Added: `CalendarField` panel picker, root exports, swatch checked-state
  fix, and **own-color-wins** resolution (event's explicit color now beats
  its calendar's; calendar color is the fallback). 2860 component tests.
- **App wiring** ✅ — `(auth)` sign-in/up, guarded `/calendar`, controlled
  `<Kloq>` + server actions as thin translators; temp→server id rewrite with
  in-flight-create fencing; range fetch ±6wks, merge-by-id server-wins.
  Browser-verified on a production build: signup → create → rename → drag →
  reload → delete, DOM ids ≡ DB ids. Fixed: empty-title creates always
  reverting ("Untitled" at the boundary); double provisioning from
  `push`+`refresh` after signup.
- **Verification** ✅ — all probes closed against the real UI + DB:
  all-day exclusive end (create + resize, same row), cross-midnight
  (gesture clamp is deliberate per `use-drag-engine`; server-injected
  23:00–00:30 renders as two welded segments and round-trips with offsets
  intact), color own-wins re-verified (rose persists; new events store NULL
  and inherit; moving an uncolored event retints), calendar picker
  round-trip, default-calendar create. Regression gate green: typecheck,
  2860 kloq + 118 server tests, 14/14 Playwright, `next build` +
  `build:lib`. **Milestone 2 verdict: GO — shippable standalone calendar.**

### Milestone 3 — built, machine-verified (2026-08-07)

Google OAuth credentials are configured (`.env.local`); the Google Cloud
project has the Calendar API enabled and both calendar scopes on the consent
screen (testing mode).

- **Sync context** — `CalendarConnection` + per-calendar `ConnectionCalendar`
  (sync token and watch channel are calendar-scoped, matching Google's model);
  Drizzle repos (migration 0003); status machine
  `active | expired | revoked | error` with pure transitions.
- **GoogleCalendarAdapter** — REST v3 over `fetch` (no `googleapis` dep).
  `singleEvents=true` expansion (no inbound RRULE machinery), bounded initial
  window (−1y/+2y; the sync token carries it forward), paging, 410 → full
  re-sync, 403 split by reason (rate limit retries, scope problems revoke).
- **applyExternalChanges** — writes Scheduling only through
  `scheduling/application/external.ts` (upsert by `(provider, externalId)`,
  etag echo suppression, stable mirrored ids); full-sync reconcile deletes
  remote ghosts but never local events.
- **Connect flow** — `linkSocial` with calendar scopes (`calendar.readonly` +
  `calendar.events` so milestone 4 needs no re-consent), `accessType:
  "offline"` + `prompt: "consent"`; real `AccessTokenPort` over Better Auth's
  get-access-token with auto-refresh; calendar picker (primary pre-checked,
  reselect idempotent, deselect unmirrors); first sync runs inline on connect.
- **Inngest** — v4 API. `calendar/sync.requested` (per-connection concurrency
  1, 5s debounce), 15-min fallback poll, 6-hourly watch renewal; webhook route
  answers 200 fast, authenticates pings by channel token, emits the event.
- **App** — connections dialog in the toolbar (status, Sync now, reconnect on
  revoked, disconnect), mirrored calendars registered as a Google account in
  the component's calendar list, synced events carry `readOnly` (domain
  enforces it; the UI now says it).
- **Verified** — 140 server tests (22 new: sync engine, adapter over stubbed
  fetch, ACL mapping), 2860 kloq tests, 15/15 Playwright including a live
  connect-flow smoke (signup → dialog → real Google consent URL with the
  right scopes), typecheck, `next build` + `build:lib`.

**Follow-up pass (same day):**

- **App onboarding is live and server-tracked** (PLAN § Onboarding, was
  unbuilt): `/welcome` — connect Google or skip → calendar picker → "where
  should new events go?" (kloq vs mirrored, sets `defaultCalendarId`).
  Completion is `user_preferences.onboarded_at` (migration 0004), so it
  follows the account; `/calendar` routes un-onboarded users there once.
  Existing accounts see it exactly once (Skip is one click). The demo's
  localStorage tour at `/demo` is unchanged and unrelated.
- **Edit calendars** on each connection row — the mirror selection is now
  editable after connect (add/remove; idempotent, deselect unmirrors).
- **e2e drift fixed:** calendar/recurrence specs still drove `/`, which
  became the marketing page (scroll-driven Kloq) when the demo moved to
  `/demo` — that made drags intermittently land in a non-interactive scene.
  Now target `/demo`; suite is 17/17 and ~6× faster.

### Milestone 4 — built, machine-verified (2026-08-07)

Outbound push, per the outbox design — synced events are now editable:

- **Outbox** (migration 0005): a row means "event X needs pushing"; the drain
  derives the op from the event's CURRENT state (tombstoned → delete, no
  external identity → create + adopt Google's id on ack, else patch), so
  bursts coalesce via a unique index on `event_id`. Enqueued **atomically**
  with the event write (`saveWithOutbox`/`tombstoneWithOutbox`, one Drizzle
  transaction). Deletes tombstone until the provider acks — a failed push
  can't resurrect the event.
- **Push** — `createEvent`/`patchEvent`/`deleteEvent` on the provider port +
  Google impl (already-gone 404/410 counts as success). Push acks store the
  fresh etag, which is the echo suppressor for the delta that replays it.
  Failures record attempts/lastError and retry until a budget (5); a fresh
  edit resets the counter. `runConnectionSync` drains BEFORE inbound under
  the same per-connection concurrency key.
- **LWW conflicts** — inbound change vs pending outbox row: compare Google's
  `updated` stamp with the row's `updated_at`; provider wins ties and a
  provider win cancels the pending push. Provider deletes always win.
- **Guard that remains:** moving a synced event between calendars is refused
  (`SyncedEventMoveUnsupported`) until an adapter supports provider `move`.
- **App** — `readOnly` removed from the mapping; mutations nudge Inngest
  (best-effort `requestSync`) so pushes are near-instant when Inngest runs.

### Milestone-2 limitations closed (same day)

- **Panel fields persist** (migration 0006): one `extras` jsonb bag —
  location, meetingUrl, organizer, attendees, reminders, busy, rrule,
  exdates, recurrenceId, timeZone — replaced as a unit by patches. Recurring
  masters are right-unbounded in the range query (`rrule` present ⇒ returned
  for any range after their start). Location round-trips with Google both
  directions; other extras are local-only and survive inbound refreshes (the
  upsert merges rather than replaces).
- **Undo/redo works on /calendar**: host-side inverse-change stacks wired to
  controlled-mode `onUndo`/`onRedo`; undo/redo commits through the same
  server ops, with optimistic stack movement (⌘Z→⇧⌘Z in quick succession
  works) and rollback + toast on a failed commit. History is session-local.
- **Cross-tab deletes reconcile**: a range fetch now REMOVES events that
  overlap the fetched window but weren't returned (guarding in-flight
  creates), and returning to the tab revalidates the visible range.

Verified: 153 server tests, 2860 kloq tests, 18/18 Playwright (including an
app-level create → undo → redo → reload round-trip against the real DB),
typecheck, `next build`.

**Live-verification note (2026-08-07):** first connect attempt surfaced
"grant revoked" — root cause was the **Google Calendar API not being enabled
in the Cloud project** (403 `accessNotConfigured`, which the adapter
mislabeled; now surfaced as unavailable with Google's message). Grant itself
verified healthy: both calendar scopes, refresh token present, token refresh
working end-to-end against the real account row. Enable the API at the
console link Google's error gives, wait a few minutes, reconnect.

Local notes: webhook pushes need `KLOQ_PUBLIC_URL` (public HTTPS); Inngest
functions need `npx inngest-cli dev` locally — without it, connect-time sync
and "Sync now" still run inline (both directions).

Next: finish the live Google round-trip (API now enabled → connect → edit a
synced event → see it in Google Calendar), then milestone 5 (hardening,
Google verification submission).

## Milestones

1. **Foundation** — Docker Postgres, Drizzle, Better Auth (email/password +
   Google login), context skeletons, dependency rule in place.
2. **Standalone calendar** — Scheduling context + server persistence adapter
   wired into `<Kloq>` on kloq.dev; a user can sign up and use kloq as their
   calendar with no connections. Includes the component's calendar-awareness
   surface (`calendars`, `calendarId`, panel picker, `defaultCalendarId`) —
   landing it now, single-calendar, means sync milestones add data, not API.
   *This milestone is a shippable product.*
3. **Google sync, inbound** — connect flow, Inngest delta sync, fallback
   poll, watch channels + renewal, reconnect UX. Synced events temporarily
   read-only.
4. **Google sync, outbound** — outbox + push, echo suppression, LWW
   conflicts, tombstoned deletes. Synced events become editable. kloq is now
   a genuine two-way Google Calendar client.
5. **Hardening** — Google verification submission (needs write scopes —
   `calendar.events` — submitted with two-way in mind from the start),
   hosting decision executed, rate-limit handling, observability on sync lag.
6. **Later** — Outlook via Microsoft Graph (same ports), sharing/multi-user
   calendars, per-field conflict merge if LWW proves too crude.

## Known limitations (milestone 2 — accepted for v1)

- **Batch partial failure:** a multi-event operation (paste, bulk delete) stops
  at the first server failure and the component reverts the whole batch, so
  ops that already landed leave the server ahead of the UI until the next
  range fetch reconciles. Proper fix: a transactional batch use case.
- **Controlled-revert staleness:** the store reverts by restoring the
  pre-change array, so an edit committed *while* another commit is failing
  can be lost from the UI (server state stays correct). Single-user,
  single-tab happy paths are unaffected.
- ~~**Cross-tab deletes linger**~~ ✅ fixed — range fetches remove absent
  events in-window; the visible range revalidates on tab focus.
- ~~**Undo/redo inert on /calendar**~~ ✅ fixed — host-side history.
- ~~**Unpersisted panel fields**~~ ✅ fixed — the `extras` jsonb bag.
- **No clear-color affordance:** the model supports "no own color = inherit
  from calendar" (`color: undefined`), but the panel's swatches only set —
  nothing clears back to inherit.
- **All-day chip resize hit-area:** `overflow-hidden` clips the outer half
  of the lane resize handles; a press exactly on the chip border starts a
  lane create instead of a resize.
- **App mapping untested:** `mapping.ts`/`calendar-client.tsx` are
  browser-verified but have no unit coverage (vitest includes
  `src/server/**` only).

## Open questions

- Which external calendars to mirror by default: primary only, or a picker
  during connect? (Leaning: picker, primary pre-checked.)
- Monorepo shape: app stays at root, or moves to `apps/web` when a second
  deployable appears. (No action until it hurts.)
