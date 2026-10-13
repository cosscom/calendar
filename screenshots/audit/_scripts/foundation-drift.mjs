// Primitive drift: src/components/ui/* against the COSS registry, and packages/kloq/src/ui/* against
// its site twin. Needs network (coss.com). Read-only.
//   ROUND=1 node screenshots/audit/_scripts/foundation-drift.mjs
// Writes screenshots/audit/round-$ROUND/foundation/upstream-drift.json.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const ROUND = process.env.ROUND ?? "1";
const OUT = join(ROOT, `screenshots/audit/round-${ROUND}/foundation`);
// TREE points the comparison at another checkout of the two directories (e.g. an export of HEAD)
const TREE = process.env.TREE ?? ROOT;
const SITE = join(TREE, "src/components/ui");
const LIB = join(TREE, "packages/kloq/src/ui");
const REGISTRY = JSON.parse(readFileSync(join(ROOT, "components.json"), "utf8")).registries["@coss"];

const siteImports = (s) =>
  s
    .replaceAll("@/registry/default/ui/", "@/components/ui/")
    .replaceAll("@/registry/default/lib/", "@/lib/")
    .replaceAll("@/registry/default/hooks/", "@/hooks/");
// the library's two systematic edits: relative imports and runtime shadow tokens
const libAsSite = (s) =>
  s
    .replace(/from "\.\.\/lib\/(utils|segmented-control)"/g, 'from "@/lib/$1"')
    .replace(/from "\.\/(?!portal-container)([\w-]+)"/g, 'from "@/components/ui/$1"')
    .replace(/shadow-\(--shadow-(xs|sm|md|lg)\)/g, "shadow-$1/5");

/** Lines present on one side only, as a multiset difference. */
function lineDiff(a, b) {
  const count = (text) => {
    const m = new Map();
    for (const l of text.split("\n").map((l) => l.trim()).filter(Boolean)) m.set(l, (m.get(l) ?? 0) + 1);
    return m;
  };
  const [ca, cb] = [count(a), count(b)];
  const only = (x, y) => [...x].flatMap(([l, n]) => Array(Math.max(0, n - (y.get(l) ?? 0))).fill(l));
  return { removed: only(ca, cb), added: only(cb, ca) };
}
/** Class tokens that differ between two sets of lines. */
function tokenDiff(removed, added) {
  const toks = (lines) => new Set(lines.join(" ").split(/[\s"'`{}(),;]+/).filter((t) => t.length > 1));
  const [r, a] = [toks(removed), toks(added)];
  return { dropped: [...r].filter((t) => !a.has(t)).slice(0, 40), gained: [...a].filter((t) => !r.has(t)).slice(0, 40) };
}

const site = {};
for (const file of readdirSync(SITE).filter((f) => f.endsWith(".tsx")).sort()) {
  const name = file.replace(".tsx", "");
  const local = readFileSync(join(SITE, file), "utf8");
  try {
    const res = await fetch(REGISTRY.replace("{name}", name), { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) {
      site[name] = { status: `no upstream item (${res.status})` };
      continue;
    }
    const item = await res.json();
    const upstream = siteImports(item.files.find((f) => f.path.endsWith(`/${file}`))?.content ?? "");
    const d = lineDiff(upstream, local);
    site[name] = d.removed.length + d.added.length === 0
      ? { status: "identical" }
      : { status: "differs", upstream_only_lines: d.removed.length, local_only_lines: d.added.length, ...tokenDiff(d.removed, d.added), needs: item.registryDependencies ?? [] };
  } catch (e) {
    site[name] = { status: `fetch failed: ${e.message}` };
  }
}

const lib = {};
for (const file of readdirSync(LIB).filter((f) => f.endsWith(".tsx")).sort()) {
  const name = file.replace(".tsx", "");
  let twin;
  try {
    twin = readFileSync(join(SITE, file), "utf8");
  } catch {
    lib[name] = { status: "library only" };
    continue;
  }
  const d = lineDiff(twin, libAsSite(readFileSync(join(LIB, file), "utf8")));
  lib[name] = d.removed.length + d.added.length === 0
    ? { status: "same as site (imports and shadow tokens aside)" }
    : { status: "differs", site_only_lines: d.removed.length, lib_only_lines: d.added.length, ...tokenDiff(d.removed, d.added) };
}

const tally = (o, s) => Object.values(o).filter((v) => v.status.startsWith(s)).length;
const out = {
  round: Number(ROUND),
  registry: REGISTRY,
  site_vs_upstream: { identical: tally(site, "identical"), differs: tally(site, "differs"), files: site },
  lib_vs_site: { same: tally(lib, "same"), differs: tally(lib, "differs"), library_only: tally(lib, "library only"), files: lib },
};
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "upstream-drift.json"), `${JSON.stringify(out, null, 2)}\n`);

console.log(`site vs upstream: ${out.site_vs_upstream.identical} identical, ${out.site_vs_upstream.differs} differ`);
for (const [n, v] of Object.entries(site)) if (v.status !== "identical") console.log(`  ${n.padEnd(16)} ${v.status === "differs" ? `-${v.upstream_only_lines} +${v.local_only_lines} lines` : v.status}`);
console.log(`\nlib vs site: ${out.lib_vs_site.same} same, ${out.lib_vs_site.differs} differ, ${out.lib_vs_site.library_only} library only`);
for (const [n, v] of Object.entries(lib)) if (v.status === "differs") console.log(`  ${n.padEnd(16)} -${v.site_only_lines} +${v.lib_only_lines} lines`);
