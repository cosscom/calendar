import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

/**
 * The single Drizzle instance for the app.
 *
 * Plain `pg.Pool` on purpose — nothing here may depend on a hosting
 * provider's driver. Moving off local Docker to a hosted Postgres must be a
 * change to `DATABASE_URL` and nothing else.
 *
 * Only `infra` layers (and `identity`, which hands it to Better Auth) import
 * this. Routes and application code go through repositories.
 */

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env.local and start Postgres with `docker compose up -d`.",
  );
}

/**
 * Next's dev server re-evaluates modules on every edit; without this the pool
 * count climbs until Postgres refuses connections.
 */
const globalForDb = globalThis as unknown as { kloqPool?: Pool };

const pool =
  globalForDb.kloqPool ??
  new Pool({
    connectionString,
    max: 10,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.kloqPool = pool;
}

export const db = drizzle(pool, { schema });

export type Db = typeof db;

export { pool };
