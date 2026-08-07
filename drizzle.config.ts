import { existsSync } from "node:fs";

import { defineConfig } from "drizzle-kit";

// Next loads `.env.local` natively; Drizzle Kit runs outside Next, so it has
// to be loaded by hand. `process.loadEnvFile` is Node 20.6+.
if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

// Prefer the DIRECT connection when a pooled/unpooled pair exists (Neon via
// Vercel): migrations must not run through pgbouncer.
const url =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.POSTGRES_URL_NON_POOLING ??
  process.env.DATABASE_URL;

if (!url) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env.local and start Postgres with `docker compose up -d`.",
  );
}

export default defineConfig({
  dialect: "postgresql",
  // Each context owns its tables; `src/db/schema.ts` is the barrel for the
  // app, this glob is the equivalent for the CLI (which resolves no aliases).
  schema: "./src/server/*/infra/schema.ts",
  out: "./src/db/migrations",
  dbCredentials: { url },
  // Plain Postgres — nothing provider-specific.
  strict: true,
  verbose: true,
});
