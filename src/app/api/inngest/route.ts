import { serve } from "inngest/next";

import { inngest } from "@/server/sync/inngest/client";
import { functions } from "@/server/sync/inngest/functions";
import { billingFunctions } from "@/server/billing/inngest";
import { peopleFunctions } from "@/server/people/inngest";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [...functions, ...billingFunctions, ...peopleFunctions],
});
