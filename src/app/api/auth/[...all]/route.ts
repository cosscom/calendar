import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/server/identity";

/**
 * Better Auth's catch-all handler: sign-up, sign-in, sign-out, OAuth callbacks,
 * session, `linkSocial`. Interface layer only — it forwards the request and
 * owns no logic.
 *
 * `toNextJsHandler` returns GET/POST/PATCH/PUT/DELETE; only GET and POST are
 * exported because those are the methods Better Auth's routes actually use.
 */
export const { GET, POST } = toNextJsHandler(auth.handler);
