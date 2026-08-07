# kloq Pro — monetization plan

_Last updated: 2026-08-07. Companion to `PLAN.md` (component) and
`PLAN.app.md` (app). This doc covers billing, entitlements, and the two paid
features: metered connections and contacts + notes. Feature sections are
in-depth: schema, file-by-file changes, flows, edge cases, tests._

**Goal:** monetize the *connections*, never the craft. The calendar itself —
springs, palette, themes, timezones, quick add — is the brand and stays free
for everyone, forever. Pro is for capability with ongoing marginal cost
(sync infra, note pipelines) or that doesn't exist yet (contacts).

## Principles (settled)

- **Free = the whole calendar + one connected account.** A Free user is
  never degraded; the line is drawn where new capacity begins.
- **No clawbacks, mechanically enforced.** The entitlement *floor* (below)
  means anything a user has keeps working — at gate-ship time, at downgrade
  time, always. "The plan you're on today is the plan you keep" is a query,
  not a promise.
- **Self-hosting keeps everything.** Gates live in the hosted app's billing
  context, never in the component or the domain invariants.
- **Subtle upgrades — the class rules** (section below).

## Decisions

| Concern | Choice | Why |
| --- | --- | --- |
| Billing provider | **Stripe** — Checkout + Customer Portal, no in-app card forms | Boring, survivable; portal handles cancel/invoices/receipts. Wrapped in `billing/infra` so a swap is an adapter, not a rewrite |
| Price | **$8/mo, $80/yr**, plus a **founders' lifetime** ($129, cap ~500, unpublicized cap) open only at launch | Under Vimcal/Fantastical; lifetime converts believers and funds runway |
| Entitlement model | Thin **`billing` context**; one query `entitlements(userId)` → `{ maxConnections, contacts }` | One source of truth; consumers take a port, never read Stripe or the tables |
| Free limits | Code constants (`FREE_MAX_CONNECTIONS = 1`) | Changing the line is a deploy + changelog, not a migration |
| What counts against the meter | **Authenticated provider accounts only** (Google, later Microsoft). ICS feeds are free and unmetered | Feeds are poll-only and cheap; generosity here is cheap marketing. The schema already separates them (`accountId IS NULL`) |
| Webhooks | Stripe → `/api/webhooks/stripe` → verify signature → Inngest event → idempotent apply | Same shape as the Google webhook path; Inngest owns retries/ordering |
| Enforcement | **In the use case** (`connectCalendars`), via a port on `SyncPorts` | Same pattern as `AccessTokenPort` from identity; a hacked client changes nothing |
| Stripe Tax | On from day one | Retrofitting tax is misery |

---

## Bounded context 4: Billing (`billing`)

Thin, like Identity. The only place that imports `stripe`. Directory shape
mirrors the other contexts:

```
src/server/billing/
  domain/            # Plan, SubscriptionStatus, entitlement math (pure)
  application/       # use cases + ports
  infra/             # schema.ts, repositories.ts, stripe.ts
  index.ts           # public surface: entitlements(), startCheckout(), openPortal()
```

### Tables (`billing/infra/schema.ts`, added to the `src/db/schema.ts` barrel)

- `billing_customers` — `userId` (pk, fk user cascade), `stripeCustomerId`
  (unique). Created lazily on first checkout.
- `billing_subscriptions` — `userId` (pk), `stripeSubscriptionId` (null for
  lifetime), `plan` (`monthly | annual | lifetime`), `status`
  (`active | past_due | canceled`), `currentPeriodEnd` (null for lifetime),
  `updatedFromEventAt`. One row per user, upserted.
- `billing_processed_events` — `stripeEventId` pk, `processedAt`. The
  idempotency ledger; apply is a no-op if the id exists.
- `entitlement_floors` — `userId` pk, `maxConnections` int. Written by the
  grandfather backfill and by the downgrade path; only ever raised by those
  two writers, read by the entitlements query.

### Domain (pure)

```ts
type Plan = "free" | "monthly" | "annual" | "lifetime";
interface Entitlements { maxConnections: number; contacts: boolean }

// the whole business model in one function — unit-test this to death
function entitlementsFor(plan: Plan, floor: number | null): Entitlements {
  const pro = plan !== "free";
  return {
    maxConnections: Math.max(pro ? PRO_MAX_CONNECTIONS : FREE_MAX_CONNECTIONS, floor ?? 0),
    contacts: pro, // flipped to `true` for everyone while PEOPLE_BETA is on
  };
}
```

`FREE_MAX_CONNECTIONS = 1`, `PRO_MAX_CONNECTIONS = 10` (soft abuse cap, not
a marketed number).

### Use cases (`billing/application`)

- `getEntitlements(userId)` — resolve plan from `billing_subscriptions`
  (status `active` → plan; else free), read floor, call `entitlementsFor`.
  Exposed to other contexts as **`EntitlementsPort`**.
- `startCheckout(userId, plan)` — ensure customer, create Checkout Session
  (mode `subscription`, or `payment` for lifetime), return URL. Success/
  cancel URLs land back on `/pricing?welcome=1` / `/pricing`.
- `openPortal(userId)` — portal session URL. The **only** subscription
  management UI we ship.
- `applyStripeEvent(event)` — guard on `billing_processed_events`; handle
  `checkout.session.completed` (lifetime → upsert plan lifetime),
  `customer.subscription.created|updated|deleted` (upsert status/plan/
  periodEnd). On transition to `canceled`/`past_due` **run the floor rule**:
  `floor = max(floor, currentActiveAuthedConnections(userId))` — this is the
  no-clawback mechanism at downgrade.

### Wiring

- `src/app/api/webhooks/stripe/route.ts` — raw-body signature verify
  (`STRIPE_WEBHOOK_SECRET`), then `inngest.send({ name: "billing/stripe.event",
  data: { id, type, payload } })`, return 200. Never applies inline.
- Inngest function `apply-stripe-event` (concurrency key: `event.data.id`,
  retries 3) → `billing.applyStripeEvent`.
- Server actions `src/app/(app)/billing-actions.ts`: `startCheckout`,
  `openPortal` (both `requireUser()`).
- Env: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_ANNUAL`, `STRIPE_PRICE_LIFETIME`.
  All absent → billing context reports `plan: "free"` for everyone and the
  gates never fire (self-host default, and local dev default).

---

## Feature 1 — Metered connections (in depth)

**The line:** Free syncs one authenticated provider account; Pro syncs up to
ten. ICS feeds never count. Reconnects never count. Nothing already
connected ever stops working.

### Code changes, file by file

1. **`src/server/sync/domain/errors.ts`** — add
   `connectionLimitReached(limit: number)` to the `SyncError` union. It
   carries the limit so the UI can say "one account" vs "ten".
2. **`src/server/sync/application/ports.ts`** — add to `SyncPorts`:
   ```ts
   readonly entitlements: { maxConnections(userId: UserId): Promise<number> };
   ```
   (narrowed to what sync needs; billing's port satisfies it). Also add
   `ConnectionRepository.countActiveAuthed(userId, tx?)` — authed = `accountId
   IS NOT NULL`, status ≠ `revoked`.
3. **`src/server/sync/application/connect.ts`** — in `connectCalendars`,
   **only on the `existing === null` branch** (new connection; reconnects
   and calendar re-selection are exempt by construction):
   ```ts
   const limit = await sync.entitlements.maxConnections(input.userId);
   const current = await sync.connections.countActiveAuthed(input.userId);
   if (current >= limit) return err(connectionLimitReached(limit));
   ```
   `subscribeIcsFeed` is untouched.
4. **Race hardening (`sync/infra/repositories.ts`)** — the check-then-insert
   pair runs in one transaction; `countActiveAuthed` takes
   `FOR UPDATE` on the user's connection rows so two concurrent connects
   serialize. (Low stakes — worst case is one free extra connection — but
   it's three lines.)
5. **`src/server/sync/application/testing/fakes.ts`** — fake entitlements
   port, default `maxConnections: ∞` so every existing test is untouched;
   the new tests pin it to 1.
6. **Composition root** (`src/server/sync/index.ts`) — inject billing's
   port. Sync depends on billing the same way it depends on identity.
7. **Server action surface** (`connections-actions.ts`) — map
   `connectionLimitReached` to a typed result the client can branch on (not
   a thrown error, not a toast).

### UI (the one touchpoint)

- The connections surface keeps its "Add another account" affordance,
  always enabled-looking. When entitlements (fetched with the dialog's
  data) say the next one is over the line, the row carries a single quiet
  caption: *"Second accounts are a Pro thing — penciled in at $8/mo."*
- Activating it — or a raced server rejection — opens **the** upgrade
  dialog (`src/components/upgrade-dialog.tsx`, the only one in the app):
  one sentence, the price, `Upgrade` (→ `startCheckout`) and ghost
  `Not now`. Dismissal writes a per-surface key in the existing
  preferences store; the caption doesn't return.

### Edge cases (decided now, so they're not decided in a hotfix)

| Case | Behavior |
| --- | --- |
| Reconnecting an expired/revoked grant while over the line | Allowed — it's the `existing` branch; a reconnect is repair, not expansion |
| Selecting more calendars on an existing connection | Allowed — the meter counts *accounts*, not calendars |
| Subscription lapses with 3 connections | Floor rises to 3 in `applyStripeEvent`; everything keeps syncing; the *fourth* account gates |
| Gate ships with users already at 2+ | One-off backfill script sets floors before the flag flips (part of P1's deploy checklist, alongside the drizzle migration) |
| Stripe webhook outage | Entitlements read yesterday's truth; fails *open for existing*, closed for new — acceptable in both directions |
| Self-host / no Stripe env | Everyone resolves `free` but the gate needs `maxConnections`: with no `STRIPE_SECRET_KEY` the billing context returns `∞` — self-hosters are never metered |

### Tests

- `connect.test.ts` (new, beside fakes): second authed connect rejected at
  limit 1; reconnect at limit passes; ICS ignored by the meter; calendar
  re-selection at limit passes.
- `billing/domain` unit tests: `entitlementsFor` matrix (plan × floor).
- `applyStripeEvent`: same event id twice → one write; lapse raises floor.

---

## Feature 2 — Contacts + notes (`people` context, in depth)

"A calendar knows who you actually spend time with." Everything is derived
or imported — no manual CRM entry in v1.

### Ground truth in today's schema

Attendees live in `events.extras` (jsonb) as
`EventAttendee { email, name?, status?, optional? }`, plus `organizer`.
That means People cannot join its way to attendees — it **projects** them.
Projection also has to denormalize what the timeline shows, because no
context reads another's tables.

### Tables (`people/infra/schema.ts`)

- `people` — `id` pk, `userId` fk cascade, `email` (normalized: trim +
  lowercase), `displayName` (best name seen so far), `firstSeenAt`,
  `lastSeenAt`. Unique `(userId, email)`.
- `person_meetings` — `personId` fk cascade, `eventId` (text — a reference
  by id, not an FK across contexts), denormalized snapshot: `title`,
  `startAt`, `endAt`, `allDay`, `role` (`attendee | organizer`), unique
  `(personId, eventId)`. Index `(personId, startAt)` — the timeline read.
- `meeting_notes` — `id` pk, `userId` fk cascade, `source`
  (`granola | import | manual`), `title`, `body` (markdown), `noteAt`
  (the meeting time the note claims), `eventId` (nullable — null = review
  tray), `externalRef` (unique per user, dedupe on re-import), `createdAt`.
- `note_people` — `noteId` fk cascade, `personId` fk cascade, unique pair.

### Projection (attendees → people)

- **Trigger:** Scheduling's application layer gains one line after its
  create/update/delete use cases commit: `inngest.send("scheduling/event.written",
  { eventId, ownerId })`. (Precedent: repositories already write sync's
  outbox in-transaction; an *application-layer* event is milder than that.)
- **Projector** (Inngest, concurrency key `ownerId`): load the event through
  a **Scheduling read port** (`getEventForProjection(eventId)` — id, title,
  when, extras; added to `scheduling/application`), extract
  `organizer + attendees`, normalize emails, drop the user's own addresses
  (identity port: `listUserEmails(userId)` = login email + provider account
  emails), upsert people, replace that event's `person_meetings` rows
  (delete-by-eventId + insert — handles removed attendees), refresh
  snapshots. Event deleted/tombstoned → delete its `person_meetings`.
- **Nightly sweep** (cron, like `fallback-poll`): walk events updated since
  the last cursor and re-project — heals missed sends; also the backfill
  mechanism for launch (cursor starts at epoch).
- **Never** projected: the demo, obviously; also events with zero
  non-self attendees (solo blocks create no people).

### Notes import

- **v1 ingestion:** file/paste import (server action, multipart) accepting
  `.md`/`.txt`, one note per file; Granola's markdown export is the target
  format. Parse order for `noteAt` + `title`: front-matter → first heading →
  filename date → file mtime. `externalRef` = content hash → re-import is
  idempotent.
- **Attach heuristic (pure function, heavily tested):** candidate events =
  user's events within ±2h of `noteAt`; score = attendee-name overlap
  (note body mentions person displayNames/emails) + title token overlap;
  attach on unique high scorer, else leave `eventId` null → **review tray**
  (a list in the people surface: "3 notes need a home", manual attach
  picker). Attaching links `note_people` from the event's attendees.
- **v1.5:** Granola watch-folder / API if their surface allows; same
  pipeline, different feeder.

### Read surface (`people/application` queries)

- `listPeople(userId, query?)` — name/email search (ILIKE; pg_trgm only if
  it proves slow), ordered by `lastSeenAt`.
- `personPeek(userId, personId)` — **free tier**: displayName, last meeting,
  next meeting. Two indexed reads.
- `personTimeline(userId, personId)` — **Pro**: full `person_meetings`
  history + attached notes, paginated by `startAt`.

### UI

- **v1 surfaces (app-side only, no package changes):** a ⌘K group —
  `registerCommands` with "Open person — {name}" for recent people plus a
  "People…" browser — opening a right-hand sheet over `/calendar` (the
  existing Sheet component): peek header, timeline, notes, review tray.
- **v1.5 (one small package addition):** `<Kloq onAttendeeSelect={(email) =>
  openPersonSheet(email)}>` — a callback prop on the event panel's attendee
  chips, useful to every consumer, ~20 lines in the component. Until then
  the panel's chips are inert, which is today's behavior.
- **Gating:** peek free; timeline/notes/import call the entitlements port
  and — on free — render the same upgrade dialog, with contacts copy.
  While `PEOPLE_BETA=1`, `contacts` resolves `true` for everyone and every
  Pro-gated view carries a quiet caption: *"Pro preview — free while in
  beta."* Beta data stays visible at GA (clawback rule: history a user has
  seen stays; net-new imports gate).

### Privacy & deletion

- All people/notes rows FK to `user.id` with cascade — account deletion is
  already complete.
- Deleting a person (allowed, e.g. "not actually a contact") cascades
  `person_meetings` + `note_people`; the projector must not resurrect them:
  deletion writes the email to a small `people_suppressions` (userId, email)
  table the projector checks.
- Notes never leave the DB; no LLM anything in v1.

### Tests

- Pure: email normalization, self-address filtering, attendee extraction
  from `EventExtras`, the note-attach scorer (the big matrix), note parsing
  (front-matter/heading/filename variants).
- Projector integration (vitest + test db, like existing server tests):
  event written → people upserted; attendee removed → meeting row gone;
  suppressed email → never returns; sweep is idempotent.
- Query tests: peek returns exactly next+last; timeline pagination.

---

## Upgrade UX — the class rules

1. **No persistent banners, ever.** Nothing rides the toolbar, nothing dots
   the sidebar, nothing counts down.
2. **Gates live only where the feature lives.** Connection gate in the
   connections surface; contacts gate on the person sheet. Never on the grid.
3. **One dialog in the whole app.** One sentence, the price, `Upgrade`,
   ghost `Not now`. No feature grids, no testimonials, no "are you sure".
4. **"Not now" is remembered per surface, forever.** The affordance stays;
   the salesmanship stops.
5. **Commands stay visible.** ⌘K shows Pro commands to everyone; running one
   on Free opens the dialog. Hiding features is worse than gating them.
6. **The demo and self-host never see any of this.** No Stripe env → no
   meter, no gates, no dialog.

## Status — 2026-08-07

- **P1 — built, machine-verified.** Billing context (4 tables, no jsonb),
  Stripe checkout/portal, webhook → Inngest idempotent apply, entitlements
  port, connect gate + `countActiveAuthed`, fakes, 32 new tests
  (259 server tests green). Migration `0008` applied. Backfill script at
  `scripts/backfill-entitlement-floors.sql` (run before setting Stripe env
  in prod). Upgrade dialog component built.
- **P3 server side — built, machine-verified.** People context (6 tables,
  no jsonb), sweep projector, queries split on the free/Pro line, notes
  import, 63 tests. Scheduling gained `listUpdatedSince`; identity gained
  `listUserEmails`.
- **P2 — pricing flipped, ships dark.** `/pricing` renders three Pro-card
  states: penciled-in (no Stripe env — verified in browser, byte-identical
  to before), "Now booking" with checkout buttons, and "Your plan" with
  portal (both compile-verified; runtime needs Stripe test keys).
  `isBillingConfigured()` + `currentPlan()` added to billing's surface.
- **P2/P3 UI — built, browser-verified.** Settings gate touchpoint (caption
  + the one upgrade dialog, dismissal remembered, reconnect exempt), People
  sheet over /calendar (⌘K group, search, peek free, gated timeline inline,
  review tray with ±24h attach picker, notes import). Gated states are
  compile-verified only — this install has no Stripe env, so the meter never
  fires locally (class rule 6, working as designed).
- **Remaining to GA:** Stripe products + env in prod, run the backfill,
  end-to-end checkout drill with test keys (VERIFY.md), PEOPLE_BETA flag on
  + instrumentation (person-sheet opens), P4 notes GA gate.

## Milestones

- **P1 — Billing skeleton (ships dark).** `billing` context + tables +
  migration, Stripe checkout/portal/webhook→Inngest apply, entitlements
  port, connect gate + fakes + tests, grandfather backfill script, upgrade
  dialog component (unreachable until P2). DoD: a Stripe test-mode
  subscription flips `entitlements()`; the gate test matrix is green;
  `VERIFY.md` gains the checkout + webhook drill.
- **P2 — Pricing goes live.** Pro card on `/pricing` becomes purchasable,
  founders' window opens, connections caption appears for capped users,
  changelog entry. The Free card's "one connected Google account" line has
  been published since before the gate existed.
- **P3 — People beta.** `people` context + projection + sweep + ⌘K + person
  sheet, `PEOPLE_BETA=1`, "Pro preview" captions. Instrument one number:
  person-sheet opens per weekly active.
- **P4 — Notes + GA.** Import + review tray, beta flag off, `contacts`
  gates on, beta-seen data stays visible.

Sequencing note: P1's `connect.ts` edit lands in a file the sync milestones
are actively changing — rebase P1 on whatever the sync session ships;
the gate is ~10 lines and moves cleanly.

## Open questions

- Lifetime-deal accounting cap: 500 penciled; revisit after week one.
- `onAttendeeSelect` in the component: land with P3 or defer to demand.
- Does Granola ship a stable export/API surface worth building v1.5 against,
  or does the watch-folder stay the integration?
