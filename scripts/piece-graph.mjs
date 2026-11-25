/**
 * Reads the library source against the piece map: which piece owns each file,
 * and what each file imports. Shared by the boundary check and the registry
 * build, so the two can never disagree about what a piece contains.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { CORE, PIECES } from "../src/registry/pieces.ts";
import { walk } from "./walk.mjs";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Repo-relative home of the library source. */
export const SOURCE_ROOT = "packages/kloq/src";
const src = join(root, SOURCE_ROOT);

const isCode = (file) => /\.(ts|tsx)$/.test(file);

/** `@base-ui/react/dialog` → `@base-ui/react`. */
const packageOf = (spec) =>
  spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];

/** The consumer provides these; an item never installs them. */
const PEER = new Set(["react", "react-dom"]);

export async function readPieceGraph() {
  /** every shipped file under the source root, relative to it */
  const files = (await walk(src)).map((path) => relative(src, path));
  const known = new Set(files);
  const errors = [];

  const names = new Set(PIECES.map((piece) => piece.name));
  const byName = new Map(PIECES.map((piece) => [piece.name, piece]));
  const owner = new Map();
  for (const piece of PIECES) {
    for (const entry of piece.files) {
      const claimed = entry.endsWith("/")
        ? files.filter((file) => file.startsWith(entry))
        : files.filter((file) => file === entry);
      if (claimed.length === 0) errors.push(`${piece.name}: "${entry}" matches no source file`);
      for (const file of claimed) {
        if (owner.has(file)) errors.push(`${file} is claimed by both ${owner.get(file)} and ${piece.name}`);
        owner.set(file, piece.name);
      }
    }
    for (const dep of piece.requires ?? []) {
      if (!names.has(dep)) errors.push(`${piece.name}: requires unknown piece "${dep}"`);
    }
    if (piece.dependsOn === "*") continue;
    for (const dep of piece.dependsOn) {
      if (!names.has(dep)) errors.push(`${piece.name}: depends on unknown piece "${dep}"`);
    }
  }
  const pieceOf = (file) => owner.get(file) ?? CORE;

  /** The pieces a piece may import from; `"*"` means every other piece. */
  const dependenciesOf = (name) => {
    const deps = byName.get(name)?.dependsOn ?? [];
    return deps === "*" ? [...names].filter((other) => other !== name) : [...deps];
  };

  const visiting = new Set();
  const done = new Set();
  const visit = (name, trail) => {
    if (done.has(name)) return;
    if (visiting.has(name)) {
      errors.push(`dependency cycle: ${[...trail, name].join(" -> ")}`);
      return;
    }
    visiting.add(name);
    for (const dep of dependenciesOf(name)) visit(dep, [...trail, name]);
    visiting.delete(name);
    done.add(name);
  };
  for (const name of names) visit(name, []);

  const resolveImport = (from, spec) => {
    const base = resolve(src, dirname(from), spec);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
      const file = relative(src, candidate);
      if (known.has(file)) return file;
    }
    return null;
  };

  /** file → the source files and npm packages it imports (type-only imports included) */
  const imports = new Map();
  await Promise.all(
    files.filter(isCode).map(async (file) => {
      const { importedFiles } = ts.preProcessFile(await readFile(join(src, file), "utf8"), true, true);
      const internal = [];
      const external = new Set();
      for (const { fileName: spec } of importedFiles) {
        if (!spec.startsWith(".")) {
          if (!PEER.has(packageOf(spec))) external.add(packageOf(spec));
          continue;
        }
        const target = resolveImport(file, spec);
        if (target !== null) internal.push(target);
        // styles and JSON are not part of the piece graph; a missing module is
        else if (!existsSync(resolve(src, dirname(file), spec))) errors.push(`${file}: "${spec}" resolves to no source file`);
      }
      imports.set(file, { internal, external: [...external] });
    }),
  );

  return { files, pieceOf, dependenciesOf, imports, errors };
}
