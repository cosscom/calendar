/** Tables owned by the registry context — shadcn registry access tokens. */

import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// Table-definition import for foreign keys only — no query joins these.
import { user } from "../../identity/infra/schema";

/**
 * One registry token per user. The plaintext is shown once at mint time and
 * only its SHA-256 lands here — a leaked database cannot impersonate anyone
 * against the registry. Re-minting overwrites the row (rotation).
 */
export const registryTokens = pgTable(
  "registry_tokens",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** Touched on every authenticated registry fetch — "is my CI using this". */
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [
    // The route resolves a presented token back to its user.
    uniqueIndex("registry_tokens_hash_idx").on(table.tokenHash),
  ],
);
