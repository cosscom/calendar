import { Inngest, eventType, staticSchema } from "inngest";

export const inngest = new Inngest({ id: "kloq" });

export const syncRequested = eventType("calendar/sync.requested", {
  schema: staticSchema<{ connectionId: string }>(),
});
