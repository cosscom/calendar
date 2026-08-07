/**
 * The one guarantee in this context that belongs to Postgres, tested against
 * Postgres.
 *
 * `ensureUserProvisioned` runs on every load of `/calendar`. Two of them can
 * overlap — a double-clicked sign-up, two tabs restored together — and both
 * will read "this user has no calendar" before either writes one. No amount of
 * care in the application layer fixes that: whatever it reads can be stale by
 * the time it writes. The fix is `calendars_owner_primary_idx`, a partial
 * unique index on `(owner_id) WHERE is_primary`, plus an `ON CONFLICT DO
 * NOTHING` insert that reads back the winner.
 *
 * The fakes in `application/testing/` model that index as an atomic check-set,
 * which is enough to pin the *use case*. It is not enough to pin the index:
 * only two real connections racing on real rows can do that, which is what
 * this file is. It skips itself when `DATABASE_URL` is unset (see
 * `vitest.config.ts`), so a checkout without Docker still runs the suite.
 *
 * Every row it makes is deleted afterwards — the user cascade takes the
 * calendars and preferences with it.
 */

import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { db, pool } from "@/db/client";
import { ensureUserProvisioned } from "@/server/scheduling/application";
import {
  DEFAULT_CALENDAR_COLOR,
  DEFAULT_CALENDAR_NAME,
  type Calendar,
} from "@/server/scheduling/domain";
import { user } from "@/server/identity/infra/schema";
import { asCalendarId, asUserId, newId, type UserId } from "@/server/shared";

import { drizzleSchedulingPorts } from "./repositories";
import { calendars } from "./schema";

const hasDatabase = Boolean(process.env.DATABASE_URL);

const ports = { ...drizzleSchedulingPorts(), newId };

/** Ids of every user this file created, so `afterEach` can take them out. */
const made: string[] = [];

async function makeUser(): Promise<UserId> {
  const id = `test_${randomUUID()}`;
  made.push(id);
  await db.insert(user).values({
    id,
    name: "Provisioning race",
    email: `${id}@kloq.test`,
    emailVerified: false,
  });
  return asUserId(id);
}

const primaryCalendar = (ownerId: UserId): Calendar => ({
  id: asCalendarId(newId()),
  ownerId,
  name: DEFAULT_CALENDAR_NAME,
  color: DEFAULT_CALENDAR_COLOR,
  kind: "native",
  isPrimary: true,
});

describe.skipIf(!hasDatabase)("provisioning, against Postgres", () => {
  afterEach(async () => {
    if (made.length > 0) {
      await db.delete(user).where(inArray(user.id, made.splice(0)));
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("gives two racing first loads the same single calendar", async () => {
    const owner = await makeUser();

    // Genuinely concurrent: the pool hands these two different connections, so
    // both SELECTs land before either INSERT commits.
    const [a, b] = await Promise.all([
      ensureUserProvisioned(ports, owner),
      ensureUserProvisioned(ports, owner),
    ]);

    if (!a.ok) throw new Error(a.error.type);
    if (!b.ok) throw new Error(b.error.type);
    expect(a.value.calendar.id).toBe(b.value.calendar.id);

    const rows = await db
      .select()
      .from(calendars)
      .where(eq(calendars.ownerId, owner));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.isPrimary).toBe(true);
  });

  it("gives eight racing first loads the same single calendar", async () => {
    const owner = await makeUser();

    const results = await Promise.all(
      Array.from({ length: 8 }, () => ensureUserProvisioned(ports, owner)),
    );

    const ids = new Set(
      results.map((r) => {
        if (!r.ok) throw new Error(r.error.type);
        return r.value.calendar.id as string;
      }),
    );
    expect(ids.size).toBe(1);

    const rows = await db
      .select()
      .from(calendars)
      .where(eq(calendars.ownerId, owner));
    expect(rows).toHaveLength(1);
  });

  it("returns the incumbent when a second primary insert loses", async () => {
    const owner = await makeUser();

    // No race to win: the first one is already committed. This is the branch
    // where `returning()` comes back empty and the repository has to read the
    // winner rather than assume it inserted.
    const first = await ports.calendars.insertPrimaryIfAbsent(
      primaryCalendar(owner),
    );
    const second = await ports.calendars.insertPrimaryIfAbsent(
      primaryCalendar(owner),
    );

    expect(second.id).toBe(first.id);
    const rows = await db
      .select()
      .from(calendars)
      .where(eq(calendars.ownerId, owner));
    expect(rows).toHaveLength(1);
  });

  it("still lets the user own several non-primary calendars", async () => {
    // The index is partial for a reason: it must constrain the provisioned
    // calendar and nothing else, or making a second calendar would 500.
    const owner = await makeUser();
    const provisioned = await ensureUserProvisioned(ports, owner);
    if (!provisioned.ok) throw new Error(provisioned.error.type);

    await ports.calendars.save({
      id: asCalendarId(newId()),
      ownerId: owner,
      name: "Work",
      color: "violet",
      kind: "native",
      isPrimary: false,
    });
    await ports.calendars.save({
      id: asCalendarId(newId()),
      ownerId: owner,
      name: "Side project",
      color: "emerald",
      kind: "native",
      isPrimary: false,
    });

    const owned = await ports.calendars.listByOwner(owner);
    expect(owned).toHaveLength(3);
    expect(owned.filter((c) => c.isPrimary)).toHaveLength(1);

    // And the fallback still resolves to the provisioned one, not to whichever
    // calendar happens to be first.
    const primary = await ports.calendars.findPrimaryByOwner(owner);
    expect(primary?.id).toBe(provisioned.value.calendar.id);
  });

  it("keeps two users' primary calendars apart", async () => {
    const [one, two] = await Promise.all([makeUser(), makeUser()]);

    const [a, b] = await Promise.all([
      ensureUserProvisioned(ports, one),
      ensureUserProvisioned(ports, two),
    ]);
    if (!a.ok) throw new Error(a.error.type);
    if (!b.ok) throw new Error(b.error.type);

    expect(a.value.calendar.id).not.toBe(b.value.calendar.id);
  });
});
