/** Server only: the Postgres pool Zero's mutate endpoint runs transactions on. */
import "server-only";
import { zeroNodePg } from "@rocicorp/zero/server/adapters/pg";
import { Pool } from "pg";
import { schema } from "./schema";

const connectionString = process.env.ZERO_UPSTREAM_DB;
if (!connectionString) throw new Error("ZERO_UPSTREAM_DB is not set");

// One pool per process; `globalThis` survives Next's dev-mode module reloads.
const g = globalThis as unknown as { __kloqZeroPool?: Pool };
export const pool = (g.__kloqZeroPool ??= new Pool({ connectionString, max: 10 }));

export const dbProvider = zeroNodePg(schema, pool);

declare module "@rocicorp/zero" {
  interface DefaultTypes {
    dbProvider: typeof dbProvider;
  }
}
