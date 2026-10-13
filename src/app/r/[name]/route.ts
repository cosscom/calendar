/** Public shadcn registry: `/r/{name}.json`. */

import registry from "@/registry/generated.json";
import { CORE_ITEM_URL, REGISTRY_ITEMS } from "@/registry/manifest";
import { abs } from "@/lib/site";

type RegistryItem = (typeof registry.items)[number];

/** Registry dependencies use the deployed host and path, not the host used when JSON was generated. */
function currentItem<T extends { name: string }>(item: T): T {
  const dependencies = REGISTRY_ITEMS.find((entry) => entry.name === item.name)?.registryDependencies;
  return dependencies
    ? { ...item, registryDependencies: dependencies.map((url) => url === CORE_ITEM_URL ? abs("/r/kloq.json") : url) }
    : item;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "public, max-age=300" },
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
      ...currentItem(item),
      files: files.map((file) => ({
        path: file.path,
        target: file.target,
        type: file.type,
      })),
    }));
    return json(
      { name: "kloq", homepage: abs("/"), items },
    );
  }

  const item: RegistryItem | undefined = registry.items.find(
    (i) => i.name === slug,
  );
  if (!item) return json({ error: `Unknown registry item "${slug}"` }, 404);

  return json(currentItem(item));
}
