/**
 * Build the shadcn registry payloads: inline each catalog item's source into
 * `src/registry/generated.json`, which the `/r/[name]` route imports.
 *
 * Run after editing anything under src/registry/ or packages/kloq/src/:
 *   npm run registry:build
 * The output is committed — the route must not read the filesystem at
 * request time, and the diff doubles as a review of what shipped.
 *
 * Two item shapes (see src/registry/manifest.ts):
 *  - `sourceRoot`: the whole tree (minus tests/benches) targeted to
 *    components/kloq/… — this is how the core `kloq` item ships the library.
 *  - `files`: hand-listed add-on files. These are written against the
 *    workspace's `"kloq"` path aliases so they compile in this repo; the
 *    build rewrites those imports to the copied-source locations consumers
 *    actually have.
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { REGISTRY_ITEMS } from "../src/registry/manifest.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Longest-first, so subpaths win over the bare specifier. */
const IMPORT_REWRITES = [
  ["kloq/styles.css", "@/components/kloq/styles/kloq.css"],
  ["kloq/design-mode", "@/components/kloq/design-mode"],
  ["kloq/settings", "@/components/kloq/settings"],
  ["kloq/themes", "@/components/kloq/lib/themes"],
  ["kloq", "@/components/kloq"],
];

function rewriteImports(source) {
  return source.replace(
    /(from\s+|import\s+)"(kloq[^"]*)"/g,
    (whole, lead, spec) => {
      for (const [from, to] of IMPORT_REWRITES) {
        if (spec === from) return `${lead}"${to}"`;
      }
      return whole;
    },
  );
}

const SKIP = /\.test\.|\.bench\.|(^|\/)bench(\/|$)/;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter((p) => !SKIP.test(relative(root, p)))
    .sort();
}

const fileType = (path) =>
  /\.(ts|tsx)$/.test(path) ? "registry:component" : "registry:file";

const items = await Promise.all(
  REGISTRY_ITEMS.map(async (item) => {
    let files;
    if (item.sourceRoot) {
      const abs = join(root, item.sourceRoot);
      files = await Promise.all(
        (await walk(abs)).map(async (path) => {
          const target = join("components/kloq", relative(abs, path));
          return {
            path: target,
            target,
            type: fileType(path),
            content: await readFile(path, "utf8"),
          };
        }),
      );
    } else {
      files = await Promise.all(
        (item.files ?? []).map(async (file) => ({
          path: file.target,
          target: file.target,
          type: fileType(file.path),
          content: rewriteImports(
            await readFile(join(root, file.path), "utf8"),
          ),
        })),
      );
    }

    return {
      $schema: "https://ui.shadcn.com/schema/registry-item.json",
      name: item.name,
      type: item.type,
      title: item.title,
      description: item.description,
      dependencies: item.dependencies,
      ...(item.registryDependencies
        ? { registryDependencies: item.registryDependencies }
        : {}),
      files,
      // kloq extension, stripped before serving: which tier gates this item.
      pro: item.pro,
    };
  }),
);

const out = join(root, "src", "registry", "generated.json");
await writeFile(out, JSON.stringify({ items }, null, 2) + "\n");
const total = items.reduce((n, i) => n + i.files.length, 0);
console.log(
  `wrote ${items.length} items, ${total} files (${items.filter((i) => i.pro).length} pro) → ${out}`,
);
