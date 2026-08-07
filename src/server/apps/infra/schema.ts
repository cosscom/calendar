/**
 * Tables owned by the apps context. `app_installs` generalizes the old
 * `calendar_connections` (backfilled by migration, then dropped);
 * `app_credentials` holds AES-GCM-sealed secrets for apiKey apps — only the
 * vault reads `ciphertext`.
 */

import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// FK-only imports, same allowance the other contexts use.
import { account, user } from "../../identity/infra/schema";

export const appCredentials = pgTable("app_credentials", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  appId: text("app_id").notNull(),
  /** base64: iv ‖ auth tag ‖ sealed JSON payload. */
  ciphertext: text("ciphertext").notNull(),
  /** Which KLOQ_CREDENTIALS_KEY sealed it — rotation is a re-seal sweep. */
  keyVersion: text("key_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const appInstalls = pgTable(
  "app_installs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Catalog id — `"google"`, `"ics"`, … */
    appId: text("app_id").notNull(),
    /** Better Auth account row; oauth apps only. */
    accountId: text("account_id").references(() => account.id, {
      onDelete: "cascade",
    }),
    /** Vault row; apiKey apps only. */
    credentialId: text("credential_id").references(() => appCredentials.id, {
      onDelete: "set null",
    }),
    label: text("label").notNull(),
    /** `active | expired | revoked | error` */
    status: text("status").notNull().default("active"),
    lastError: text("last_error"),
    settings: jsonb("settings"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("app_installs_user_idx").on(table.userId),
    // Reinstalling with the same provider account updates, never duplicates.
    uniqueIndex("app_installs_account_idx").on(table.accountId),
  ],
);

export type AppInstallRow = typeof appInstalls.$inferSelect;
export type AppCredentialRow = typeof appCredentials.$inferSelect;
