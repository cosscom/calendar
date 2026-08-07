import { eq } from "drizzle-orm";

import { db } from "@/db/client";

import { auth } from "./auth";
import { account } from "./infra/schema";

/**
 * The identity context's contract with `sync`: a currently-valid provider
 * access token, refreshed if needed. Null when the grant is gone — a product
 * state (reconnect UI), not an error. Token mechanics stay behind this port.
 *
 * `accountId` is our `account.id` row id; Better Auth's endpoint wants the
 * provider-side account id plus the user, so we resolve the row first.
 */
export interface AccessTokenPort {
  getAccessToken(input: {
    provider: string;
    accountId: string;
  }): Promise<string | null>;
}

export const accessTokenPort: AccessTokenPort = {
  async getAccessToken({ provider, accountId }) {
    const [row] = await db
      .select({
        userId: account.userId,
        providerAccountId: account.accountId,
      })
      .from(account)
      .where(eq(account.id, accountId))
      .limit(1);
    if (!row) return null;

    try {
      const { accessToken } = await auth.api.getAccessToken({
        body: {
          providerId: provider,
          accountId: row.providerAccountId,
          userId: row.userId,
        },
      });
      return accessToken ?? null;
    } catch (error) {
      // Refresh failed or the grant is gone — either way, reconnect
      // territory. Logged because "null" also swallows config mistakes.
      console.error("[identity] getAccessToken failed:", error);
      return null;
    }
  },
};
