/**
 * Fails when a library file imports across a piece boundary that
 * `src/registry/pieces.ts` does not allow.
 *   npm run registry:check
 *
 * Each piece is a registry item installed on its own, so a file that imports
 * from a piece its own piece does not depend on breaks the consumer's build.
 * Type-only imports count: copied source that names a missing file fails to
 * typecheck just as surely as one that calls into it. Tests and benches are
 * skipped, because the registry does not ship them.
 */
import { PIECES } from "../src/registry/pieces.ts";
import { readPieceGraph } from "./piece-graph.mjs";

const fail = (lines) => {
  for (const line of lines) console.error(line);
  process.exit(1);
};

const { files, pieceOf, dependenciesOf, imports, errors } = await readPieceGraph();

if (errors.length > 0) {
  fail(["pieces: src/registry/pieces.ts does not match the source", ...errors.sort().map((e) => `  ${e}`)]);
}

const crossings = [];
for (const [file, { internal }] of imports) {
  const from = pieceOf(file);
  const allowed = new Set(dependenciesOf(from));
  for (const target of internal) {
    const to = pieceOf(target);
    if (to !== from && !allowed.has(to)) crossings.push(`  ${file} -> ${target}   (${from} may not import ${to})`);
  }
}

if (crossings.length > 0) {
  fail([
    "pieces: imports across a piece boundary",
    ...crossings.sort(),
    "  Pass the dependency in through a plugin or a slot, move the shared code into core, or declare it in `dependsOn`.",
  ]);
}

console.log(`pieces: ${PIECES.length} pieces over ${files.length} files, every import inside its piece's dependencies`);
if (process.argv.includes("--list")) {
  const counts = new Map();
  for (const file of files) counts.set(pieceOf(file), (counts.get(pieceOf(file)) ?? 0) + 1);
  for (const piece of PIECES) console.log(`  ${piece.name.padEnd(14)} ${counts.get(piece.name) ?? 0} files`);
}
