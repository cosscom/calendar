/** Public shadcn registry: `/r/{name}.json`. */

import registry from "@/registry/generated.json";
import { REGISTRY_ORIGIN } from "@/registry/manifest";
import { abs } from "@/lib/site";

type RegistryItem = (typeof registry.items)[number];

const HOSTED = `${REGISTRY_ORIGIN}/r/`;

/** Registry dependencies use the deployed host and path, not the host written when the JSON was generated. */
function currentItem<T extends { registryDependencies?: string[] }>(item: T): T {
  return item.registryDependencies
    ? {
        ...item,
        registryDependencies: item.registryDependencies.map((url) =>
          url.startsWith(HOSTED) ? abs(`/r/${url.slice(HOSTED.length)}`) : url,
        ),
      }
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
