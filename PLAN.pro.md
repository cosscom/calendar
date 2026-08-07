# kloq Pro — monetization plan

_Last updated: 2026-08-07. Companion to `PLAN.md` (component) and
`PLAN.app.md` (app). This doc covers billing, entitlements, and the two paid
features: metered connections and contacts + notes._

**Goal:** monetize the *connections*, never the craft. The calendar itself —
springs, palette, themes, timezones, quick add — is the brand and stays free
for everyone, forever. Pro is for capability that has ongoing marginal cost
(sync infra, note pipelines) or that doesn't exist yet (contacts).

## Principles (settled)

- **Free = the whole calendar + one connected account.** A Free user is
  never degraded; the line is drawn where new capacity begins.
- **No clawbacks.** The pricing page already promises "the plan you're on
  today is the plan you keep." Anything a user has when a gate ships is
  grandfathered (entitlement floor = current usage).
- **Self-hosting keeps everything.** MIT stays MIT; gates live in the hosted
  app's billing context, not in the component or the domain logic. The
  self-hoster is marketing, not a leak.
- **Subtle upgrades — the class rules** (see below). One quiet touchpoint per
  surface, no banners, no locks, dismissal remembered.

## Decisions

| Concern | Choice | Why |
| --- | --- | --- |
| Billing provider | **Stripe** — Checkout + Customer Portal, no in-app card forms | Boring, survivable, portal handles cancel/invoice/receipts so we build zero billing UI. Wrapped behind a port so Polar/LemonSqueezy stays a swap, not a rewrite |
| Price | **~$8/mo** (annual ~$80), plus a **founders' lifetime deal** ($99–149) open only for the launch window | Under Vimcal/Fantastical; lifetime converts early believers and funds runway without promising free infra forever to everyone |
| Entitlement model | New thin **`billing` context**; single query `entitlements(userId)` → `{ maxConnections, contacts }` | One source of truth; other contexts consume a port, never read Stripe or the subscription table |
| Free tier limits | Code constants, not DB rows | `FREE_MAX_CONNECTIONS = 1`; changing the line is a deploy and a changelog entry, not a migration |
| Webhooks | Stripe → `/api/webhooks/stripe` → Inngest event → idempotent subscription upsert | Same shape as Google sync webhooks; retries and ordering handled by Inngest, not by us |
| Enforcement | **Server-side in the use case**, UI merely reflects it | The connect use case throws `ConnectionLimitExceeded`; a hacked client changes nothing |

## Bounded context 4: Billing (`billing`)

Thin, like Identity. The only place that imports `stripe`.

- **Tables:** `billing_customer` (userId ↔ stripeCustomerId),
  `billing_subscription` (userId, status, plan, `lifetime` flag,
  currentPeriodEnd, raw price id). One active row per user.
- **Ports exposed:** `EntitlementsPort.entitlements(userId)` — consumed by
  Sync (connection limit) and People (contacts gate). Pure read, cacheable
  per request.
- **Use cases:** `startCheckout(userId, plan)` → Stripe Checkout URL;
  `openPortal(userId)` → portal URL; `applyStripeEvent(event)` — idempotent
  (keyed on Stripe event id), driven from Inngest.
- **Grandfathering:** at gate-ship time, a one-off backfill sets
  `entitlement_floor.maxConnections = max(1, current active connections)`
  per user. The entitlements query takes the max of plan and floor.

## Feature 1 — Metered connections (multi-account sync)

The line: **Free syncs one provider account; Pro syncs them all** (soft cap
10). Any provider counts — the second Google account and the first Outlook
account hit the same meter.

- **Domain:** `sync/application/connect.ts` gains a precondition — count
  active `CalendarConnection`s, compare to
  `entitlements.maxConnections`, throw `ConnectionLimitExceeded` (a domain
  error alongside the existing ones in `sync/domain/errors.ts`).
- **No schema change.** The connection tables already exist; this is a
  guard, not a model.
- **UI (connections surface):** the "Add another account" affordance is
  always visible and never disabled-grey. On Free with one connection it
  carries one quiet caption — *"Second accounts are a Pro thing — penciled
  in at ~$8/mo."* Activating it opens the standard upgrade dialog (below),
  not an error toast.
- **Outlook (milestone 6 in PLAN.app.md)** ships directly behind the same
  meter — it is never a separate SKU.

## Feature 2 — Contacts + notes (`people` context)

"A calendar knows who you actually spend time with." New bounded context;
no manual CRM data entry in v1 — everything is derived or imported.

- **Entities:** `Person` (normalized email is identity; display name, the
  timezone we last saw them in), `PersonMeeting` (person ↔ scheduling event,
  role), `MeetingNote` (source: `granola` | `import` | `manual`, markdown
  body, optional eventId, personIds, externalRef for dedupe).
- **Derivation:** an Inngest projection walks scheduling events' attendees →
  upserts people and person-meetings. Runs on event write (domain event) +
  a nightly sweep. The People context reads Scheduling through a port
  (read-model query), never its tables.
- **Notes import, v1:** file/paste import — Granola exports markdown; also
  accept generic `.md`/`.txt`. Attach heuristic: match note timestamp +
  attendee names to the nearest event within ±2h; unmatched notes land in a
  review tray for manual attach. v1.5: Granola watch-folder/API if their
  surface allows.
- **UI:** clicking an attendee chip (event panel already renders attendees)
  opens the person panel — next shared block, meeting history timeline,
  notes. ⌘K gets `Open person…` commands via `registerCommands`.
- **The gate:** the attendee **peek** (name, next + last meeting) is free —
  it makes the feature legible. Full history, the person page, and notes
  import are Pro. During beta (milestone P3) the whole thing is free and
  labeled *"Pro preview — free while in beta"*, which is both honest and
  the classiest possible marketing.

## Upgrade UX — the class rules

1. **No persistent banners, ever.** Nothing rides the toolbar, nothing dots
   the sidebar, nothing counts down.
2. **Gates live only where the feature lives.** You meet the connection gate
   in the connections dialog, the contacts gate on a person panel — never on
   the calendar grid.
3. **One sentence, one price, two buttons.** The upgrade dialog states what
   the thing is, what it costs, `Upgrade` and a ghost `Not now`. No feature
   grids, no testimonials, no "are you sure".
4. **"Not now" is remembered.** Dismissing a gate suppresses its caption on
   that surface; the affordance stays, the salesmanship stops.
5. **Commands stay visible.** ⌘K shows Pro commands to everyone; running one
   on Free opens the same quiet dialog. Hiding features is worse than
   gating them.
6. **The demo and self-host never see any of this.** Entitlements are a
   hosted-app concern; `persistence: false` land is sacred.

## Milestones

- **P1 — Billing skeleton.** `billing` context, Stripe Checkout/Portal,
  webhook → Inngest → subscription table, `EntitlementsPort`, connection
  limit enforced in `connect.ts` with grandfathering backfill. No UI beyond
  the upgrade dialog. *Ships dark: nobody hits the gate until P2 flips.*
- **P2 — Pricing goes live.** Pro card on `/pricing` becomes purchasable
  (Checkout link), founders' lifetime window opens, changelog entry. The
  Free card's "one connected account" line has been published since before
  the gate existed — no surprise, no clawback.
- **P3 — People beta.** `people` context, attendee derivation, person panel
  behind a flag, free-for-all "Pro preview" label. Instruments the question
  that matters: do people open person panels?
- **P4 — Notes + GA.** Granola/markdown import, review tray, Pro gate turns
  on for full history + notes. Beta users' existing derived data stays
  visible (clawback rule: history they've *seen* stays; net-new import
  gates).

## Open questions

- Stripe tax handling (Stripe Tax on from day one vs. later) — leaning on
  from day one; retrofitting tax is misery.
- Lifetime deal accounting cap — how many before it's a liability (leaning:
  500, unpublicized).
- Does the People context eventually want its own search index (pg_trgm is
  probably enough for v1).
