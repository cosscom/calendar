/**
 * Zoom, via a Server-to-Server OAuth app: the vault payload holds
 * {accountId, clientId, clientSecret}; short-lived bearer tokens are minted
 * here (cached per credential) so the rest of the system only ever sees
 * `Access`. Also the conferencing adapter and the install-time probe.
 */

import type {
  Access,
  ConferencingFailure,
  ConferencingProviderPort,
  MeetingInput,
} from "../application/ports";

const TOKEN_URL = "https://zoom.us/oauth/token";
const API = "https://api.zoom.us/v2";

interface CachedToken {
  token: string;
  expiresAt: number;
}

const tokenCache = new Map<string, CachedToken>();

/** Null = Zoom rejected the credentials (a product state, not an error). */
export async function zoomAccessToken(
  payload: Record<string, string>,
  cacheKey?: string,
): Promise<string | null> {
  if (cacheKey) {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.token;
  }

  const { accountId, clientId, clientSecret } = payload;
  if (!accountId || !clientId || !clientSecret) return null;

  const url = new URL(TOKEN_URL);
  url.searchParams.set("grant_type", "account_credentials");
  url.searchParams.set("account_id", accountId);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;

  const body = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!body.access_token) return null;

  if (cacheKey) {
    tokenCache.set(cacheKey, {
      token: body.access_token,
      expiresAt: Date.now() + ((body.expires_in ?? 3600) - 300) * 1000,
    });
  }
  return body.access_token;
}

/** Install-time validation: mint a token, return a label (the account id). */
export async function probeZoom(
  payload: Record<string, string>,
): Promise<string | null> {
  const token = await zoomAccessToken(payload);
  if (!token) return null;

  try {
    const me = await fetch(`${API}/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (me.ok) {
      const body = (await me.json()) as { email?: string };
      if (body.email) return body.email;
    }
  } catch {
    /* the token minted — a label miss shouldn't fail the install */
  }
  return payload.accountId ?? "Zoom";
}

type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: ConferencingFailure };

export class ZoomConferencingAdapter implements ConferencingProviderPort {
  readonly appId = "zoom";

  async createMeetingLink(
    access: Access,
    input: MeetingInput,
  ): Promise<Result<{ joinUrl: string }>> {
    if (access.kind !== "bearer")
      return {
        ok: false,
        error: { type: "unauthorized", message: "no bearer access" },
      };

    const durationMs = input.endAt.getTime() - input.startAt.getTime();
    let response: Response;
    try {
      response = await fetch(`${API}/users/me/meetings`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          topic: input.title || "kloq meeting",
          type: 2,
          start_time: input.startAt.toISOString(),
          duration: Math.max(15, Math.round(durationMs / 60_000)),
          timezone: "UTC",
        }),
      });
    } catch (cause) {
      return {
        ok: false,
        error: {
          type: "unavailable",
          message: cause instanceof Error ? cause.message : "fetch failed",
        },
      };
    }

    if (!response.ok) {
      const type =
        response.status === 401 || response.status === 403
          ? ("unauthorized" as const)
          : ("unavailable" as const);
      return {
        ok: false,
        error: { type, message: `Zoom returned ${response.status}` },
      };
    }

    const body = (await response.json()) as { join_url?: string };
    if (!body.join_url)
      return {
        ok: false,
        error: { type: "unavailable", message: "no join_url in response" },
      };
    return { ok: true, value: { joinUrl: body.join_url } };
  }
}
