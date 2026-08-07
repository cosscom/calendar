import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";

import { db as defaultDb, type Db } from "@/db/client";
import { asInstallId, asUserId, type InstallId, type UserId } from "@/server/shared";

import { APP_CATALOG } from "../domain";
import type { InstallationRepository } from "../application/ports";
import type {
  AppInstall,
  InstallSettings,
  InstallStatus,
} from "../domain";
import { type AppInstallRow, appInstalls } from "./schema";

function toInstall(row: AppInstallRow): AppInstall {
  return {
    id: asInstallId(row.id),
    userId: asUserId(row.userId),
    appId: row.appId,
    accountId: row.accountId,
    credentialId: row.credentialId,
    label: row.label,
    status: row.status as InstallStatus,
    lastError: row.lastError,
    settings: (row.settings as InstallSettings | null) ?? null,
  };
}

const METERED_APP_IDS = APP_CATALOG.filter((a) => a.metered).map((a) => a.id);

export class DrizzleInstallationRepository implements InstallationRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async findById(id: InstallId): Promise<AppInstall | null> {
    const [row] = await this.db
      .select()
      .from(appInstalls)
      .where(eq(appInstalls.id, id))
      .limit(1);
    return row ? toInstall(row) : null;
  }

  async findByAccountId(accountId: string): Promise<AppInstall | null> {
    const [row] = await this.db
      .select()
      .from(appInstalls)
      .where(eq(appInstalls.accountId, accountId))
      .limit(1);
    return row ? toInstall(row) : null;
  }

  async listByUser(userId: UserId): Promise<AppInstall[]> {
    const rows = await this.db
      .select()
      .from(appInstalls)
      .where(eq(appInstalls.userId, userId))
      .orderBy(asc(appInstalls.createdAt), asc(appInstalls.id));
    return rows.map(toInstall);
  }

  async listActive(): Promise<AppInstall[]> {
    const rows = await this.db
      .select()
      .from(appInstalls)
      .where(inArray(appInstalls.status, ["active", "expired", "error"]))
      .orderBy(asc(appInstalls.createdAt), asc(appInstalls.id));
    return rows.map(toInstall);
  }

  async countActiveMetered(userId: UserId): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(appInstalls)
      .where(
        and(
          eq(appInstalls.userId, userId),
          inArray(appInstalls.appId, METERED_APP_IDS),
          // Meter what actually holds a grant, matching the old semantics.
          isNotNull(appInstalls.accountId),
          ne(appInstalls.status, "revoked"),
        ),
      );
    return row?.n ?? 0;
  }

  async save(install: AppInstall): Promise<void> {
    await this.db
      .insert(appInstalls)
      .values({
        id: install.id,
        userId: install.userId,
        appId: install.appId,
        accountId: install.accountId,
        credentialId: install.credentialId,
        label: install.label,
        status: install.status,
        lastError: install.lastError,
        settings: install.settings,
      })
      .onConflictDoUpdate({
        target: appInstalls.id,
        set: {
          label: install.label,
          status: install.status,
          lastError: install.lastError,
          credentialId: install.credentialId,
          settings: install.settings,
        },
      });
  }

  async delete(id: InstallId): Promise<void> {
    await this.db.delete(appInstalls).where(eq(appInstalls.id, id));
  }
}
