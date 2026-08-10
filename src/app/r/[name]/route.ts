/**
 * The shadcn registry: `/r/{name}.json`.
 *
 * Consumers add to components.json:
 *
 *   "registries": {
 *     "@kloq": {
 *       "url": "https://kloq.dev/r/{name}.json",
 *       "headers": { "Authorization": "Bearer ${KLOQ_REGISTRY_TOKEN}" }
 *     }
 *   }
 *
 * Free items are public. Pro items require a registry token (minted in
 * Settings → Developer) belonging to a plan that isn't `free` — checked at
 * request time, so a lapsed subscription stops new installs without touching
 * anything already copied into a consumer's repo.
 *
 * `/r/registry.json` is the index: every item's metadata, no file contents,
 * `pro` flags left in so a catalog UI can label the tiers.
 */

import registry from "@/registry/generated.json";
import {
  hasProRegistryAccess,
  resolveRegistryToken,
} from "@/server/registry";

type RegistryItem = (typeof registry.items)[number];

function json(body: unknown, status = 200, cache = "no-store"): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": cache },
  });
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

  const { pro, ...payload } = item;
  if (!pro) return json(payload, 200, "public, max-age=300");

  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
  if (!token) {
    return json(
      {
        error:
          "This is a kloq Pro block. Add your registry token from kloq.dev/settings as an Authorization header — see kloq.dev/docs/registry-pro.",
      },
      401,
    );
  }

  const userId = await resolveRegistryToken(token);
  if (!userId) {
    return json(
      { error: "Unknown or revoked registry token. Mint a fresh one at kloq.dev/settings." },
      401,
    );
  }
  if (!(await hasProRegistryAccess(userId))) {
    return json(
      { error: "This token's account is on the free plan. Pro blocks need an active kloq Pro subscription — kloq.dev/pricing." },
      403,
    );
  }

  return json(payload);
}
