import { mustGetQuery } from "@rocicorp/zero";
import { handleQueryRequest } from "@rocicorp/zero/server";
import { queries } from "@/zero/queries";
import { schema } from "@/zero/schema";

/** zero-cache asks here what a named query means; the answer is authoritative ZQL. */
export async function POST(request: Request) {
  const result = await handleQueryRequest({
    handler: (name, args) => mustGetQuery(queries, name).fn({ args }),
    schema,
    request,
    userID: null, // the demo is anonymous; a real host derives this from the session
  });
  return Response.json(result);
}
