/**
 * Mutators run twice: optimistically on the client against the local
 * replica, then authoritatively on the server inside a Postgres transaction
 * (`/api/zero/mutate`). Same code both times; `tx.location` tells them apart.
 *
 * Args are row-shaped (see `convert.ts`), so a cleared field arrives as
 * `null` rather than vanishing in JSON.
 */
import { defineMutator, defineMutators } from "@rocicorp/zero";
import { z } from "zod";
import { zql } from "./schema";
import { eventRowPatchSchema, eventRowSchema, opSchema } from "./rows";

export { type EventOp } from "./rows";

/**
 * The demo's server-side rule: a title of exactly "fail" is refused by the
 * server only. The client applies it, the server throws, Zero rolls the
 * local write back and `onCommit`'s rejection plays kloq's revert spring.
 */
const REJECTED_TITLE = "fail";
function guard(location: "client" | "server", title: string | undefined) {
  if (location === "server" && title?.trim().toLowerCase() === REJECTED_TITLE)
    throw new Error(`Server refused the title "${title}"`);
}

// The json() columns are untyped on the Zero side; the zod schema above is the real contract.
type AnyRow = Record<string, unknown>;

export const mutators = defineMutators({
  event: {
    create: defineMutator(eventRowSchema, async ({ tx, args }) => {
      guard(tx.location, args.title);
      await tx.mutate.event.insert(args as AnyRow as never);
    }),
    update: defineMutator(eventRowPatchSchema, async ({ tx, args }) => {
      guard(tx.location, args.title);
      await tx.mutate.event.update(args as AnyRow as never);
    }),
    remove: defineMutator(z.object({ id: z.string() }), async ({ tx, args }) => {
      await tx.mutate.event.delete({ id: args.id });
    }),
    /** kloq's `batch` change: several ops, one transaction, one undo step. */
    batch: defineMutator(z.object({ ops: z.array(opSchema) }), async ({ tx, args }) => {
      for (const op of args.ops) {
        switch (op.type) {
          case "add":
            guard(tx.location, op.row.title);
            await tx.mutate.event.insert(op.row as AnyRow as never);
            break;
          case "update":
            guard(tx.location, op.row.title);
            await tx.mutate.event.update(op.row as AnyRow as never);
            break;
          case "remove":
            await tx.mutate.event.delete({ id: op.id });
            break;
        }
      }
    }),
    /** Wipe and reseed. On the client this only sees synced rows, which is all of them here. */
    reset: defineMutator(z.object({ events: z.array(eventRowSchema) }), async ({ tx, args }) => {
      const all = await tx.run(zql.event);
      for (const row of all) await tx.mutate.event.delete({ id: row.id });
      for (const row of args.events) await tx.mutate.event.insert(row as AnyRow as never);
    }),
  },
});
