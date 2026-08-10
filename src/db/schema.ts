/**
 * Schema barrel.
 *
 * Tables are owned by the context that owns the concept — this file only
 * re-exports them so Drizzle Kit (and the Drizzle client's relational query
 * builder) see one schema. Never define a table here; add a context's
 * `infra/schema.ts` to the list instead.
 *
 * No context reads another context's tables. The barrel is a build-time
 * convenience, not a licence to cross boundaries.
 */

// Identity & Access — Better Auth's user/session/account/verification tables.
export * from "../server/identity/infra/schema";

// Scheduling — calendars, events, preferences. (milestone 2)
export * from "../server/scheduling/infra/schema";

// Apps — the install platform: catalog-backed installs + sealed credentials.
export * from "../server/apps/infra/schema";

// Sync — calendar-capability state (mirrors, cursors, watches) + outbox.
export * from "../server/sync/infra/schema";

// Billing — Stripe customers, subscriptions, entitlement floors. (Pro P1)
export * from "../server/billing/infra/schema";

// People — derived contacts, meetings, imported notes. (Pro P3)
export * from "../server/people/infra/schema";

// Registry — shadcn registry access tokens for the paid tier.
export * from "../server/registry/infra/schema";
