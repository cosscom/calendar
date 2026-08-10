"use server";

/**
 * Server actions for the registry token. Same shape as the billing actions:
 * resolve the caller, call one use case, return a serialisable result.
 */

import { currentUser } from "@/server/identity";
import {
  hasProRegistryAccess,
  mintRegistryToken,
  revokeRegistryToken,
} from "@/server/registry";
import { asUserId } from "@/server/shared";

import type { ActionResult } from "./calendar/types";

const unauthenticated = <T,>(): ActionResult<T> => ({
  ok: false,
  error: { type: "Unauthenticated", message: "Please sign in again." },
});

/** Mint (or rotate) the caller's registry token; the plaintext returns once. */
export async function mintRegistryTokenAction(): Promise<
  ActionResult<{ token: string }>
> {
  const user = await currentUser();
  if (!user) return unauthenticated();
  const userId = asUserId(user.id);
  if (!(await hasProRegistryAccess(userId))) {
    return {
      ok: false,
      error: {
        type: "NotEntitled",
        message: "Registry tokens are for kloq Pro — see /pricing.",
      },
    };
  }
  return { ok: true, data: { token: await mintRegistryToken(userId) } };
}

export async function revokeRegistryTokenAction(): Promise<
  ActionResult<{ revoked: true }>
> {
  const user = await currentUser();
  if (!user) return unauthenticated();
  await revokeRegistryToken(asUserId(user.id));
  return { ok: true, data: { revoked: true } };
}
