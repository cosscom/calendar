/**
 * Fails when src/registry/generated.json is older than the sources it inlines.
 * The registry is the distribution channel, so a stale payload ships old code.
 *   npm run registry:check
 */
import { readdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const generated = join(root, "src/registry/generated.json");
const sources = [join(root, "packages/kloq/src"), join(root, "src/registry")];

async function newest(dir) {
  let max = { mtime: 0, file: "" };
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = await newest(path);
      if (sub.mtime > max.mtime) max = sub;
      continue;
    }
    if (path === generated || /\.(test|bench)\.[tj]sx?$/.test(entry.name)) continue;
    const { mtimeMs } = await stat(path);
    if (mtimeMs > max.mtime) max = { mtime: mtimeMs, file: path };
  }
  return max;
}

const payload = await stat(generated).catch(() => null);
if (!payload) {
  console.error("registry: src/registry/generated.json is missing — run `npm run registry:build`");
  process.exit(1);
}
let latest = { mtime: 0, file: "" };
for (const dir of sources) {
  const n = await newest(dir);
  if (n.mtime > latest.mtime) latest = n;
}
if (latest.mtime > payload.mtimeMs) {
  console.error(
    `registry: generated.json is older than ${latest.file.replace(root + "/", "")} — run \`npm run registry:build\` and commit the result`,
  );
  process.exit(1);
}
console.log("registry: generated.json is up to date");
