/**
 * The shadcn registry: `/r/{name}.json`. Every item is public.
 *
 * Consumers add to components.json:
 *
 *   "registries": { "@kloq": "https://kloq.dev/r/{name}.json" }
 *
 * `/r/registry.json` is the index: every item's metadata, no file contents.
 */

import registry from "@/registry/generated.json";

type RegistryItem = (typeof registry.items)[number];

function json(body: unknown, status = 200, cache = "no-store"): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": cache },
  });
}

export async function GET(
  _request: Request,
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

  return json(item, 200, "public, max-age=300");
}
