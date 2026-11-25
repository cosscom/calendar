import { readdir } from "node:fs/promises";
import { join } from "node:path";

/** Tests and benches never ship, and neither does the npm build's own stylesheet entry. */
const SKIP = /\.test\.|\.bench\.|(^|\/)(bench|test)(\/|$)|(^|\/)styles\/entry\.css$/;

/** Every shipped file under `dir`, absolute, sorted. */
export async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter((p) => !SKIP.test(p.slice(dir.length + 1)))
    .sort();
}
