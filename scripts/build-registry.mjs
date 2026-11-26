/**
 * Build the shadcn registry from the piece map and the add-on blocks.
 *
 * Run after editing anything under src/registry/ or packages/kloq/src/:
 *   npm run registry:build
 * The outputs are committed — the route must not read the filesystem at
 * request time, and the diff doubles as a review of what shipped.
 *
 * `buildRegistry()` is exported so `npm run registry:check` can rebuild the
 * payloads in memory and compare them to the committed files.
 *
 * Two channels, one set of items:
 *  - hosted (`src/registry/generated.json`, served at `/r/{name}.json`): file
 *    contents inlined, dependencies as registry URLs.
 *  - GitHub (the root `registry.json`, read by
 *    `npx shadcn add cosscom/calendar/<name>`): the CLI takes the files
 *    straight from the repository, so nothing is inlined and nothing can be
 *    rewritten on the way out.
 *
 * Two item shapes:
 *  - a piece (`src/registry/pieces.ts`): its files come from the source tree,
 *    and its npm and registry dependencies from what those files import. Files keep their
 *    relative imports, so the tree lands intact under components/kloq/….
 *  - a block (`src/registry/manifest.ts`): hand-listed files written against
 *    the workspace's `"@kloq/kloq"` specifiers so they compile in this repo; the
 *    build rewrites those imports to the copied-source paths. That rewrite is
 *    why blocks are hosted only.
 */

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { argv } from "node:process";

import {
  BLOCK_ITEMS,
  GITHUB_REPO,
  itemUrl,
  LIBRARY_DEPENDENCIES,
  REGISTRY_ORIGIN,
} from "../src/registry/manifest.ts";
import { CORE, PIECES } from "../src/registry/pieces.ts";
import { readPieceGraph, root, SOURCE_ROOT } from "./piece-graph.mjs";

/** Longest-first, so subpaths win over the bare specifier. */
const IMPORT_REWRITES = [
  ["@kloq/kloq/styles.css", "@/components/kloq/styles/kloq.css"],
  ["@kloq/kloq/design-mode", "@/components/kloq/design-mode"],
  ["@kloq/kloq/settings", "@/components/kloq/settings"],
  ["@kloq/kloq/timeline", "@/components/kloq/timeline"],
  ["@kloq/kloq/parts", "@/components/kloq/parts"],
  ["@kloq/kloq/core", "@/components/kloq/core"],
  ["@kloq/kloq/themes", "@/components/kloq/lib/themes"],
  ["@kloq/kloq", "@/components/kloq"],
];

/**
 * A block imports npm's compiled stylesheet so it runs in this repo. The source
 * stylesheet cannot be imported from a component — it has to be in the
 * consumer's Tailwind build — so on the way out the import becomes a pointer
 * to where it goes.
 */
const STYLES_IMPORT = /^import "@kloq\/kloq\/styles\.css";$/gm;
const STYLES_SOURCE =
  '// The stylesheet goes in your global CSS, after `@import "tailwindcss"`:\n' +
  '//   @import "../components/kloq/styles/kloq.css";\n' +
  '//   @import "../components/kloq/styles/themes.css";';

function rewriteImports(source) {
  return source.replace(STYLES_IMPORT, STYLES_SOURCE).replace(
    /(from\s+|import\s+)"(@kloq\/kloq[^"]*)"/g,
    (whole, lead, spec) => {
      for (const [from, to] of IMPORT_REWRITES) {
        if (spec === from) return `${lead}"${to}"`;
      }
      return whole;
    },
  );
}

const fileType = (path) =>
  /\.(ts|tsx)$/.test(path) ? "registry:component" : "registry:file";

/** Where the library lands in a consumer's project, relative to its root. */
const LANDS = "components/kloq";

/** Repo files outside the source tree that ship with a piece. */
const EXTRA_FILES = { [CORE]: ["LICENSE"] };

const ITEM_SCHEMA = "https://ui.shadcn.com/schema/registry-item.json";

/** One entry per piece: its files (repo paths → landing paths) and what it depends on. */
async function readPieces() {
  const { files, pieceOf, dependenciesOf, imports, errors } = await readPieceGraph();
  if (errors.length > 0) {
    throw new Error(`src/registry/pieces.ts does not match the source:\n  ${errors.sort().join("\n  ")}`);
  }

  const pieces = PIECES.map((piece) => {
    const own = files.filter((file) => pieceOf(file) === piece.name);
    const dependencies = new Set();
    const reached = new Set();
    for (const file of own) {
      const { internal = [], external = [] } = imports.get(file) ?? {};
      for (const dep of external) dependencies.add(dep);
      for (const target of internal) reached.add(pieceOf(target));
    }
    return {
      name: piece.name,
      title: piece.title,
      description: piece.description,
      pick: {
        ...(piece.group ? { group: piece.group } : {}),
        ...(piece.entry ? { entry: piece.entry } : {}),
        ...(piece.plugin ? { plugin: piece.plugin } : {}),
        ...(piece.child ? { child: piece.child } : {}),
        ...(piece.stylesheet ? { stylesheet: piece.stylesheet } : {}),
      },
      dependencies: [...dependencies].sort(),
      // what the files import, not everything `dependsOn` allows: an install pulls in no more than it
      // uses. The all-in-one item is the exception — it is every piece, imported by its entry or not.
      dependsOn: [
        ...new Set([
          ...dependenciesOf(piece.name).filter((dep) => piece.dependsOn === "*" || reached.has(dep)),
          ...(piece.requires ?? []),
        ]),
      ],
      files: [
        ...own.map((file) => ({ source: join(SOURCE_ROOT, file), lands: join(LANDS, file) })),
        ...(EXTRA_FILES[piece.name] ?? []).map((file) => ({ source: file, lands: join(LANDS, file) })),
      ],
    };
  });

  const used = [...new Set(pieces.flatMap((piece) => piece.dependencies))].sort();
  const declared = [...LIBRARY_DEPENDENCIES].sort();
  if (used.join() !== declared.join()) {
    throw new Error(
      `LIBRARY_DEPENDENCIES in src/registry/manifest.ts is [${declared.join(", ")}] but the source imports [${used.join(", ")}]`,
    );
  }
  return pieces;
}

/** The payload, exactly as it is written to disk — trailing newline included. */
export async function buildRegistry() {
  const pieces = await readPieces();

  const pieceItems = await Promise.all(
    pieces.map(async (piece) => ({
      $schema: ITEM_SCHEMA,
      name: piece.name,
      type: "registry:component",
      title: piece.title,
      description: piece.description,
      dependencies: piece.dependencies,
      ...(piece.dependsOn.length > 0 ? { registryDependencies: piece.dependsOn.map(itemUrl) } : {}),
      files: await Promise.all(
        piece.files.map(async ({ source, lands }) => ({
          path: lands,
          target: lands,
          type: fileType(source),
          content: await readFile(join(root, source), "utf8"),
        })),
      ),
    })),
  );

  const blockItems = await Promise.all(
    BLOCK_ITEMS.map(async (item) => ({
      $schema: ITEM_SCHEMA,
      name: item.name,
      type: item.type,
      title: item.title,
      description: item.description,
      dependencies: item.dependencies,
      ...(item.registryDependencies ? { registryDependencies: item.registryDependencies } : {}),
      files: await Promise.all(
        item.files.map(async (file) => ({
          path: file.target,
          target: file.target,
          type: fileType(file.path),
          content: rewriteImports(await readFile(join(root, file.path), "utf8")),
        })),
      ),
    })),
  );

  const items = [...pieceItems, ...blockItems];
  const names = new Set();
  for (const { name } of items) {
    if (names.has(name)) throw new Error(`two registry items are named "${name}"`);
    names.add(name);
  }

  return {
    items,
    json: JSON.stringify({ items }, null, 2) + "\n",
    whatLandsJson: JSON.stringify(whatLands(pieceItems), null, 2) + "\n",
    githubJson: JSON.stringify(githubRegistry(pieces), null, 2) + "\n",
    pickerJson: JSON.stringify(pickerData(pieces), null, 2) + "\n",
  };
}

/**
 * What the init wizard (`packages/kloq/bin`) and the docs picker choose from:
 * each piece, what it needs, and how it is imported and mounted. It ships
 * inside the npm package, so it carries no file lists.
 */
function pickerData(pieces) {
  return {
    url: itemUrl("{name}"),
    namespace: "@kloq",
    repo: GITHUB_REPO,
    pieces: pieces.map((piece) => ({
      name: piece.name,
      title: piece.title,
      description: piece.description,
      needs: piece.dependsOn,
      ...piece.pick,
    })),
  };
}

/**
 * The root `registry.json`. Targets use the CLI's `@components/` placeholder,
 * which follows the consumer's `components` alias (a `src/` directory
 * included). A dependency on another piece is a full GitHub address — the CLI
 * does not resolve bare names against the same repository.
 */
function githubRegistry(pieces) {
  return {
    $schema: "https://ui.shadcn.com/schema/registry.json",
    name: "kloq",
    homepage: REGISTRY_ORIGIN,
    items: pieces.map((piece) => ({
      name: piece.name,
      type: "registry:component",
      title: piece.title,
      description: piece.description,
      dependencies: piece.dependencies,
      ...(piece.dependsOn.length > 0
        ? { registryDependencies: piece.dependsOn.map((dep) => `${GITHUB_REPO}/${dep}`) }
        : {}),
      files: piece.files.map(({ source, lands }) => ({
        path: source,
        type: fileType(source),
        target: `@${lands}`,
      })),
    })),
  };
}

/** File and line counts for the whole library, so pages can show them without importing the payload. */
function whatLands(pieceItems) {
  const files = pieceItems.flatMap((item) => item.files);
  const lines = (s) => s.split("\n").length;
  const dirs = new Map();
  for (const file of files) {
    const rest = file.path.slice(LANDS.length + 1);
    const key = rest.includes("/") ? rest.split("/")[0] + "/" : rest;
    const entry = dirs.get(key) ?? { path: key, files: 0, lines: 0 };
    entry.files += 1;
    entry.lines += lines(file.content ?? "");
    dirs.set(key, entry);
  }
  return {
    files: files.length,
    lines: files.reduce((n, f) => n + lines(f.content ?? ""), 0),
    dirs: [...dirs.values()].sort((a, b) => b.lines - a.lines),
  };
}

export const GENERATED_PATH = join(root, "src", "registry", "generated.json");
export const WHAT_LANDS_PATH = join(root, "src", "components", "registry", "what-lands.json");
export const GITHUB_PATH = join(root, "registry.json");
export const PICKER_PATH = join(root, "packages", "kloq", "bin", "pieces.json");

// only when run as a script — `registry:check` imports buildRegistry instead
if (argv[1] === fileURLToPath(import.meta.url)) {
  const { items, json, whatLandsJson, githubJson, pickerJson } = await buildRegistry();
  await writeFile(GENERATED_PATH, json);
  await writeFile(WHAT_LANDS_PATH, whatLandsJson);
  await writeFile(GITHUB_PATH, githubJson);
  await writeFile(PICKER_PATH, pickerJson);
  const total = items.reduce((n, i) => n + i.files.length, 0);
  console.log(`wrote ${items.length} items, ${total} files → ${GENERATED_PATH}`);
}
