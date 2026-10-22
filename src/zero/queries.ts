/** Synced queries. The server resolves the name to ZQL (`/api/zero/query`), so the client can't widen them. */
import { defineQueries, defineQuery } from "@rocicorp/zero";
import { z } from "zod";
import { zql } from "./schema";

export const queries = defineQueries({
  events: {
    /** Everything — the demo syncs the whole calendar, like the localStorage path holds it. */
    all: defineQuery(() => zql.event.orderBy("startMs", "asc")),
    /** Events touching `[startMs, endMs)`; what a paged host would hand to `onRangeChange`. */
    inRange: defineQuery(
      z.object({ startMs: z.number(), endMs: z.number() }),
      ({ args }) =>
        zql.event
          .where("startMs", "<", args.endMs)
          .where("endMs", ">", args.startMs)
          .orderBy("startMs", "asc"),
    ),
  },
});
