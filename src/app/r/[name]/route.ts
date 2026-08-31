/**
 * The shadcn registry: `/r/{name}.json`. The index is public metadata; item
 * payloads need a kloq Source token in the Authorization header:
 *
 *   "registries": {
 *     "@kloq": {
 *       "url": "https://kloq.dev/r/{name}.json",
 *       "headers": { "Authorization": "Bearer ${KLOQ_REGISTRY_TOKEN}" }
 *     }
 *   }
 *
 * The 401/403 bodies carry a `message` the shadcn CLI shows verbatim.
 */

import registry from "@/registry/generated.json";
import { licenseState } from "@/lib/registry-license";
import { parseToken, tokenConfigured } from "@/lib/registry-token";
import { stripeConfigured } from "@/lib/stripe";

type RegistryItem = (typeof registry.items)[number];

const BUY = "Get one at https://kloq.dev/pricing, or recover yours at https://kloq.dev/registry/token.";

function json(body: unknown, status = 200, cache = "no-store"): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": cache },
  });
}

function denied(status: 401 | 403, message: string): Response {
  return json({ error: status === 403 ? "Forbidden" : "Unauthorized", message }, status);
}

async function authorize(request: Request): Promise<Response | null> {
  if (!tokenConfigured() || !stripeConfigured()) {
    return json({ error: "Service unavailable", message: "Registry auth is not configured on this deployment." }, 503);
  }
  const bearer = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!bearer) return denied(401, `This item needs a kloq Source token in the Authorization header. ${BUY}`);
  const token = parseToken(bearer.trim());
  if (!token) return denied(401, `That token is not valid — check KLOQ_REGISTRY_TOKEN in your environment. ${BUY}`);

  let state;
  try {
    state = await licenseState(token.customerId);
  } catch {
    return json({ error: "Service unavailable", message: "Could not verify the token right now — try again shortly." }, 503);
  }
  if (state.state === "missing") return denied(401, `That token does not match a kloq Source license. ${BUY}`);
  if (state.state === "revoked") {
    return denied(403, "This license was refunded or disputed, so its token no longer works. Write to hello@kloq.dev if that seems wrong.");
  }
  if (state.generation !== token.generation) {
    return denied(401, "This token was rotated. Get the current one at https://kloq.dev/registry/token.");
  }
  return null;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  if (!name.endsWith(".json")) return json({ error: "Not found" }, 404);
  const slug = name.slice(0, -".json".length);

  if (slug === "registry") {
    const items = registry.items.map(({ files, ...item }) => ({
      ...item,
      files: files.map((file) => ({
        path: file.path,
        target: file.target,
        type: file.type,
      })),
    }));
    return json(
      { name: "kloq", homepage: "https://kloq.dev", items },
      200,
      "public, max-age=300",
    );
  }

  const item: RegistryItem | undefined = registry.items.find(
    (i) => i.name === slug,
  );
  if (!item) return json({ error: `Unknown registry item "${slug}"` }, 404);

  const deny = await authorize(request);
  if (deny) return deny;

  return json(item);
}
