#!/bin/sh
# One command for the whole perf baseline. Builds in a throwaway copy of the tree so the dev
# server on :3217 and the working tree are never written to.
#
#   ROUND=2 sh screenshots/audit/_scripts/perf-run.sh
#
# Env: ROUND (default 1), PERF_PORT (3218), RUNS (3), PARTS (site,lib,stress,shots), ROUTES, MODES,
#      SKIP_BENCH=1, REACT=1 (second build with --profile --no-mangling, writes react.json),
#      LIGHTHOUSE_BIN=/path/to/lighthouse (adds the lighthouse part), KEEP_WORK=1.
set -eu

REPO=$(cd "$(dirname "$0")/../../.." && pwd)
ROUND=${ROUND:-1}
PORT=${PERF_PORT:-3218}
WORK=$(mktemp -d "${TMPDIR:-/tmp}/kloq-perf.XXXXXX")
SERVER=""
NEXT="node node_modules/next/dist/bin/next"
export NEXT_TELEMETRY_DISABLED=1

cleanup() {
  [ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null || true
  [ "${KEEP_WORK:-0}" = "1" ] || rm -rf "$WORK"
}
trap cleanup EXIT INT TERM

echo "[perf] cloning $REPO -> $WORK"
cd "$REPO"
for f in $(ls -A); do
  case "$f" in .git|.next|video|screenshots|test-results|playwright-report|.claude|.vercel|.DS_Store) continue ;; esac
  cp -cR "$f" "$WORK/" 2>/dev/null || cp -R "$f" "$WORK/"
done

cd "$WORK"
echo "[perf] next build"
$NEXT build > "$WORK/build.log" 2>&1 || { tail -40 "$WORK/build.log"; exit 1; }
echo "[perf] bundle analyzer"
$NEXT experimental-analyze --output > "$WORK/analyze.log" 2>&1 || echo "[perf] analyzer failed (see analyze.log)"
echo "[perf] build:lib"
rm -rf packages/kloq/dist
npm run build:lib > "$WORK/lib.log" 2>&1 || { tail -40 "$WORK/lib.log"; exit 1; }
if [ "${SKIP_BENCH:-0}" != "1" ]; then
  echo "[perf] benches"
  (cd packages/kloq && npx vitest bench --run --config vitest.bench.config.ts --outputJson "$WORK/bench.json" > "$WORK/bench.log" 2>&1) || echo "[perf] bench failed (see bench.log)"
fi

serve() {
  $NEXT start -p "$PORT" > "$WORK/start.log" 2>&1 &
  SERVER=$!
  i=0
  until curl -s -o /dev/null "http://localhost:$PORT/compare"; do
    i=$((i + 1)); [ "$i" -gt 60 ] && { echo "[perf] server did not start"; cat "$WORK/start.log"; exit 1; }
    sleep 1
  done
}
stop() { kill "$SERVER" 2>/dev/null || true; wait "$SERVER" 2>/dev/null || true; SERVER=""; }

echo "[perf] serving production build on :$PORT"
serve
cd "$REPO"
PARTS_RUN=${PARTS:-site,lib,stress,shots}
[ -n "${LIGHTHOUSE_BIN:-}" ] && PARTS_RUN="$PARTS_RUN,lighthouse"
PERF_URL="http://localhost:$PORT" ROUND="$ROUND" PARTS="$PARTS_RUN" node screenshots/audit/_scripts/perf.mjs
stop

[ -d "$WORK/.next/diagnostics/analyze" ] && ANALYZE_DIR="$WORK/.next/diagnostics/analyze" ROUND="$ROUND" node screenshots/audit/_scripts/perf-bundle.mjs > /dev/null
BUILD_ROOT="$WORK" BUILD_LOG="$WORK/build.log" BENCH_JSON="$WORK/bench.json" ROUND="$ROUND" node screenshots/audit/_scripts/perf-static.mjs

if [ "${REACT:-0}" = "1" ]; then
  echo "[perf] profiling build (react.json)"
  cd "$WORK"
  $NEXT build --profile --no-mangling > "$WORK/build-prof.log" 2>&1 || { tail -40 "$WORK/build-prof.log"; exit 1; }
  serve
  cd "$REPO"
  PERF_URL="http://localhost:$PORT" ROUND="$ROUND" PARTS=react node screenshots/audit/_scripts/perf.mjs
  stop
fi
echo "[perf] done -> screenshots/audit/round-$ROUND/perf/"
