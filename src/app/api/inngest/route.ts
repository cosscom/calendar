import { serve } from "inngest/next";

import { inngest } from "@/server/sync/inngest/client";
import { functions } from "@/server/sync/inngest/functions";

export const { GET, POST, PUT } = serve({ client: inngest, functions });
