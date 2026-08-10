/**
 * Public surface of the Registry context — access tokens for the paid tier
 * of the shadcn registry served at `/r/{name}.json`.
 *
 * Thin, like Identity: the token table and its hashing live here; whether a
 * user is *entitled* to the pro items is Billing's answer, taken through
 * `currentPlan` so this context never reads Stripe or the billing tables.
 */

import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { currentPlan } from "@/server/billing";
import type { UserId } from "@/server/shared";

import { registryTokens } from "./infra/schema";

const TOKEN_PREFIX = "kloq_";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mint (or rotate) the user's registry token. Returns the plaintext — the
 * only time it exists outside the caller's screen; we store the hash.
 */
export async function mintRegistryToken(userId: UserId): Promise<string> {
  const token = TOKEN_PREFIX + randomBytes(24).toString("hex");
  const tokenHash = hashToken(token);
  await db
    .insert(registryTokens)
    .values({ userId, tokenHash })
    .onConflictDoUpdate({
      target: registryTokens.userId,
      set: { tokenHash, createdAt: new Date(), lastUsedAt: null },
    });
  return token;
}

export async function revokeRegistryToken(userId: UserId): Promise<void> {
  await db.delete(registryTokens).where(eq(registryTokens.userId, userId));
}

/** Metadata for the settings surface — never the token itself. */
export async function getRegistryTokenInfo(
  userId: UserId,
): Promise<{ createdAt: Date; lastUsedAt: Date | null } | null> {
  const [row] = await db
    .select({
      createdAt: registryTokens.createdAt,
      lastUsedAt: registryTokens.lastUsedAt,
    })
    .from(registryTokens)
    .where(eq(registryTokens.userId, userId))
    .limit(1);
  return row ?? null;
}

/**
 * Resolve a presented token to its user, touching `lastUsedAt`.
 * Unknown or malformed tokens resolve to `null`, never throw.
 */
export async function resolveRegistryToken(
  token: string,
): Promise<UserId | null> {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const [row] = await db
    .select({ userId: registryTokens.userId })
    .from(registryTokens)
    .where(eq(registryTokens.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return null;
  const userId = row.userId as UserId;
  // Best-effort telemetry; a failed touch must not fail the fetch.
  db.update(registryTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(registryTokens.userId, userId))
    .catch(() => {});
  return userId;
}

/** Is this user entitled to the pro registry items right now? */
export async function hasProRegistryAccess(userId: UserId): Promise<boolean> {
  return (await currentPlan(userId)) !== "free";
}
