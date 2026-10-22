import { mustGetMutator } from "@rocicorp/zero";
import { handleMutateRequest } from "@rocicorp/zero/server";
import { dbProvider } from "@/zero/db-provider";
import { mutators } from "@/zero/mutators";

/** zero-cache pushes client mutations here; each runs in its own Postgres transaction. */
export async function POST(request: Request) {
  const result = await handleMutateRequest({
    dbProvider,
    handler: (transact) =>
      transact((tx, name, args) => mustGetMutator(mutators, name).fn({ args, tx })),
    request,
    userID: null,
  });
  return Response.json(result);
}
