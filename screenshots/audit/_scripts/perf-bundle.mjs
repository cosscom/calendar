// Reads `next experimental-analyze --output` data and reports, per route, what the
// client chunks are made of. Usage:
//   ANALYZE_DIR=<build root>/.next/diagnostics/analyze ROUND=1 node screenshots/audit/_scripts/perf-bundle.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const ROUND = process.env.ROUND ?? "1";
const ANALYZE = process.env.ANALYZE_DIR;
if (!ANALYZE) throw new Error("set ANALYZE_DIR to <build>/.next/diagnostics/analyze");
const OUT = join(here, "..", `round-${ROUND}`, "perf");
mkdirSync(OUT, { recursive: true });

const ROUTES = (process.env.ROUTES ??
  "/,/demo,/docs/[[...slug]],/tools/timezones,/tools/spring-easing,/tools/quick-add,/tools/rrule,/tools/rrule-builder,/tools,/waitlist,/compare,/compare/[competitor],/pricing,/_not-found"
).split(",");

function load(route) {
  const f = join(ANALYZE, "data", route === "/" ? "" : route.slice(1), "analyze.data");
  if (!existsSync(f)) return null;
  const b = readFileSync(f);
  const n = b.readUInt32BE(0);
  return JSON.parse(b.subarray(4, 4 + n).toString());
}

function pathOf(sources, i) {
  const parts = [];
  for (let s = sources[i]; s; s = s.parent_source_index == null ? null : sources[s.parent_source_index]) {
    parts.unshift(s.path);
  }
  return parts.join("/").replace(/\/+/g, "/");
}

function bucket(p) {
  let m = p.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/g);
  if (m) {
    const pkg = m[m.length - 1].replace("node_modules/", "");
    if (pkg === "next") return "next (framework)";
    if (pkg === "react" || pkg === "react-dom" || pkg === "scheduler") return "react";
    if (pkg.startsWith("@shikijs/langs") ) return "shiki langs";
    if (pkg.startsWith("@shikijs/themes")) return "shiki themes";
    if (pkg.startsWith("@shikijs") || pkg === "shiki" || pkg === "oniguruma-to-es" || pkg === "oniguruma-parser" || pkg === "regex" || pkg === "regex-recursion" || pkg === "regex-utilities") return "shiki core";
    return pkg;
  }
  m = p.match(/packages\/kloq\/src\/([^/]+)/);
  if (m) return `kloq/${m[1]}`;
  m = p.match(/(?:^|\/)src\/([^/]+)(?:\/([^/]+))?/);
  if (m) return `site/${m[1]}${m[2] && !m[2].includes(".") ? "/" + m[2] : ""}`;
  if (p.includes(".source")) return "fumadocs .source (mdx)";
  if (p.includes("content/docs")) return "content/docs (mdx)";
  return "other";
}

const report = { round: Number(ROUND), routes: {} };
for (const route of ROUTES) {
  const d = load(route);
  if (!d) continue;
  const isClient = (f) => f.filename.startsWith("[client-fs]/_next/static/chunks/");
  const files = new Map();
  const buckets = new Map();
  const mods = new Map();
  let js = 0, jsGz = 0, css = 0, cssGz = 0;
  for (const cp of d.chunk_parts) {
    const of = d.output_files[cp.output_file_index];
    if (!isClient(of)) continue;
    const name = of.filename.replace("[client-fs]/_next/static/", "");
    const isCss = name.endsWith(".css");
    if (isCss) { css += cp.size; cssGz += cp.compressed_size; } else { js += cp.size; jsGz += cp.compressed_size; }
    const fe = files.get(name) ?? { size: 0, gz: 0 };
    fe.size += cp.size; fe.gz += cp.compressed_size; files.set(name, fe);
    if (isCss) continue;
    const p = pathOf(d.sources, cp.source_index);
    const b = bucket(p);
    const be = buckets.get(b) ?? { size: 0, gz: 0 };
    be.size += cp.size; be.gz += cp.compressed_size; buckets.set(b, be);
    const me = mods.get(p) ?? { size: 0, gz: 0 };
    me.size += cp.size; me.gz += cp.compressed_size; mods.set(p, me);
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, n)
    .map(([k, v]) => ({ name: k, bytes: v.size, gzip_parts: v.gz }));
  report.routes[route] = {
    client_js_bytes: js, client_js_gzip_parts: jsGz, client_css_bytes: css, client_css_gzip_parts: cssGz,
    client_files: files.size,
    by_package: top(buckets, 25),
    top_modules: top(mods, 25),
    top_files: top(files, 12),
  };
}
writeFileSync(join(OUT, "bundle.json"), JSON.stringify(report, null, 2));
for (const [r, v] of Object.entries(report.routes)) {
  console.log(`\n${r}  js=${(v.client_js_bytes / 1024).toFixed(0)}kB css=${(v.client_css_bytes / 1024).toFixed(0)}kB files=${v.client_files}`);
  for (const b of v.by_package.slice(0, 12)) console.log(`   ${(b.bytes / 1024).toFixed(1).padStart(8)} kB  ${b.name}`);
}
