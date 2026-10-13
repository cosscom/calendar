// Static half of the perf baseline: build output, library dist sizes, tree-shaking, benches.
// Merges into round-$ROUND/perf/metrics.json next to what perf.mjs wrote.
//
//   BUILD_ROOT=<tree that has been built> ROUND=1 node screenshots/audit/_scripts/perf-static.mjs
//
// BUILD_ROOT must already contain: `.next` from `next build` (pass its stdout as BUILD_LOG),
// and `packages/kloq/dist` from `npm run build:lib`. Round 1 used an APFS clone of the repo
// (cp -cR) so neither build touched the tree the dev server runs from.
//   BENCH_JSON=<file from `vitest bench --run --config vitest.bench.config.ts --outputJson <file>`> (optional)
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const ROUND = process.env.ROUND ?? "1";
const ROOT = process.env.BUILD_ROOT;
if (!ROOT) throw new Error("set BUILD_ROOT");
const OUT = join(here, "..", `round-${ROUND}`, "perf");
mkdirSync(OUT, { recursive: true });
const metricsPath = join(OUT, "metrics.json");
const metrics = existsSync(metricsPath) ? JSON.parse(readFileSync(metricsPath, "utf8")) : {};

const sizes = (file) => {
  const b = readFileSync(file);
  return { raw: b.length, gzip: gzipSync(b, { level: 9 }).length, brotli: brotliCompressSync(b).length };
};

/* ---- next build output ---- */
{
  const build = {};
  const log = process.env.BUILD_LOG && existsSync(process.env.BUILD_LOG) ? readFileSync(process.env.BUILD_LOG, "utf8") : "";
  const routes = {};
  for (const line of log.split("\n")) {
    const m = line.match(/^[┌├└│ ]+\s*([○●ƒ])\s+(\/\S*)/);
    if (m) routes[m[2]] = m[1] === "ƒ" ? "dynamic" : m[1] === "●" ? "ssg" : "static";
  }
  build.routes = routes;
  build.route_counts = Object.values(routes).reduce((a, k) => ((a[k] = (a[k] ?? 0) + 1), a), {});
  const chunks = join(ROOT, ".next/static/chunks");
  if (existsSync(chunks)) {
    const files = readdirSync(chunks).map((f) => ({ f, s: statSync(join(chunks, f)).size }));
    const js = files.filter((x) => x.f.endsWith(".js"));
    const css = files.filter((x) => x.f.endsWith(".css"));
    build.static_chunks = {
      js_files: js.length, js_bytes: js.reduce((s, x) => s + x.s, 0),
      css_files: css.length, css_bytes: css.reduce((s, x) => s + x.s, 0),
      css: css.sort((a, b) => b.s - a.s).map((x) => ({ file: x.f, ...sizes(join(chunks, x.f)) })),
      largest_js: js.sort((a, b) => b.s - a.s).slice(0, 8).map((x) => ({ file: x.f, bytes: x.s })),
    };
  }
  metrics.build = build;
}

/* ---- library dist ---- */
const dist = join(ROOT, "packages/kloq/dist");
if (existsSync(dist)) {
  const lib = { files: {} };
  for (const f of readdirSync(dist).filter((f) => /\.(js|css)$/.test(f)).sort()) lib.files[f] = sizes(join(dist, f));
  const js = Object.entries(lib.files).filter(([f]) => f.endsWith(".js"));
  lib.js_total = js.reduce((a, [, s]) => ({ raw: a.raw + s.raw, gzip: a.gzip + s.gzip, brotli: a.brotli + s.brotli }), { raw: 0, gzip: 0, brotli: 0 });
  lib.dts_bytes = readdirSync(dist).filter((f) => f.endsWith(".d.ts")).reduce((s, f) => s + statSync(join(dist, f)).size, 0);
  const pkg = JSON.parse(readFileSync(join(ROOT, "packages/kloq/package.json"), "utf8"));
  lib.sideEffects = pkg.sideEffects;
  const barrel = readFileSync(join(ROOT, "packages/kloq/src/index.ts"), "utf8");
  lib.barrel = {
    lines: barrel.split("\n").length,
    export_statements: (barrel.match(/^export /gm) ?? []).length,
    runtime_exports_in_dist: (readFileSync(join(dist, "index.js"), "utf8").match(/export\{([^}]*)\}/)?.[1].split(",").length) ?? null,
  };

  // tree-shaking: what does one import cost a consumer? esbuild and rollup, kloq's own code only
  // (react, base-ui, lucide, cva, clsx, tailwind-merge external) and with those deps bundled.
  const { build, transform } = await import(pathToFileURL(join(ROOT, "node_modules/esbuild/lib/main.js")).href);
  const { rollup } = await import(pathToFileURL(join(ROOT, "node_modules/rollup/dist/es/rollup.js")).href);
  const alias = { kloq: join(dist, "index.js"), "kloq/themes": join(dist, "themes.js"), "kloq/design-mode": join(dist, "design-mode.js"), "kloq/settings": join(dist, "settings.js") };
  const cases = [
    ["kloq", "formatInstant"], ["kloq", "parseQuickAdd"], ["kloq", "useKloqStore"], ["kloq", "QuickAddInput"], ["kloq", "Kloq"],
    ["kloq/themes", "THEMES"], ["kloq/design-mode", "useDesignMode"], ["kloq/settings", "SettingsDialog"],
  ];
  const ownOnly = ["react", "react-dom", "react/*", "react-dom/*", "@base-ui/*", "lucide-react", "clsx", "class-variance-authority", "tailwind-merge"];
  lib.tree_shaking = {};
  for (const [from, sym] of cases) {
    const code = `import { ${sym} } from "${from}"; console.log(${sym});`;
    const row = {};
    for (const [variant, external] of [["esbuild_kloq_only", ownOnly], ["esbuild_with_deps", ["react", "react-dom", "react/*", "react-dom/*"]]]) {
      const r = await build({ stdin: { contents: code, resolveDir: ROOT, loader: "js" }, bundle: true, minify: true, format: "esm", write: false, alias, external, platform: "browser", logLevel: "silent" });
      const b = r.outputFiles[0].contents;
      row[variant] = { min: b.length, gzip: gzipSync(b, { level: 9 }).length };
    }
    const bundle = await rollup({
      input: "virtual-entry", onwarn() {},
      external: (id) => !id.startsWith(".") && !id.startsWith("/") && id !== "virtual-entry",
      plugins: [{ name: "v", resolveId: (id) => (id === "virtual-entry" ? id : null), load: (id) => (id === "virtual-entry" ? `import { ${sym} } from "${alias[from]}"; console.log(${sym});` : null) }],
    });
    const { output } = await bundle.generate({ format: "es", inlineDynamicImports: true });
    const min = (await transform(output[0].code, { minify: true })).code;
    row.rollup_kloq_only = { min: min.length, gzip: gzipSync(min, { level: 9 }).length };
    lib.tree_shaking[`${from}: ${sym}`] = row;
    console.log(`${from}: ${sym}`.padEnd(36), JSON.stringify(row));
  }
  metrics.library_static = { ...(metrics.library_static ?? {}), ...lib };
}

/* ---- benches ---- */
if (process.env.BENCH_JSON && existsSync(process.env.BENCH_JSON)) {
  const raw = JSON.parse(readFileSync(process.env.BENCH_JSON, "utf8"));
  const out = {};
  for (const file of raw.files ?? []) for (const group of file.groups ?? []) {
    const g = group.fullName.replace(/^.*?>\s*/, "");
    out[g] = Object.fromEntries(group.benchmarks.map((b) => [b.name, { hz: Math.round(b.hz * 100) / 100, mean_ms: Math.round(b.mean * 10000) / 10000, p99_ms: Math.round(b.p99 * 10000) / 10000, rme_pct: Math.round(b.rme * 100) / 100 }]));
  }
  metrics.library_static = { ...(metrics.library_static ?? {}), benches: out };
}

writeFileSync(metricsPath, JSON.stringify(metrics, null, 2));
console.log("wrote", metricsPath);
