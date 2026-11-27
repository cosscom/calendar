/**
 * Writes packages/kloq/messages/en.json — the calendar's English strings as an
 * i18next namespace file, for a host whose translation pipeline works from
 * JSON. The source of truth is packages/kloq/src/lib/messages/en.ts.
 *   npm run messages:build
 *   npm run messages:check   fails when the committed file is stale
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = resolve(root, "packages/kloq/src/lib/messages/en.ts");
const TARGET = resolve(root, "packages/kloq/messages/en.json");

const bundle = await build({ entryPoints: [SOURCE], bundle: true, format: "esm", write: false });
const { EN } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);
const json = `${JSON.stringify(EN, null, 2)}\n`;

if (process.argv.includes("--check")) {
  const committed = await readFile(TARGET, "utf8").catch(() => null);
  if (committed !== json) {
    console.error("messages: packages/kloq/messages/en.json is stale — run `npm run messages:build` and commit the result");
    process.exit(1);
  }
  console.log(`messages: en.json is current, ${Object.keys(EN).length} keys`);
} else {
  await mkdir(dirname(TARGET), { recursive: true });
  await writeFile(TARGET, json);
  console.log(`wrote ${Object.keys(EN).length} keys → ${TARGET}`);
}
