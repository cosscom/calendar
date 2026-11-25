/**
 * Fails when src/registry/generated.json doesn't match what a build would
 * produce. The registry is the distribution channel, so a stale payload ships
 * old code.
 *   npm run registry:check
 *
 * It rebuilds the payload in memory and compares content rather than mtimes:
 * a fresh clone or a CI checkout gives every file the same timestamp within a
 * millisecond or two, in no meaningful order, so a mtime comparison fails on
 * a tree that is perfectly up to date.
 */
import { readFile } from "node:fs/promises";
import { buildRegistry, GENERATED_PATH, GITHUB_PATH, PICKER_PATH, WHAT_LANDS_PATH } from "./build-registry.mjs";

const rel = (path) => path.replace(process.cwd() + "/", "");

const [committed, whatLands, github, picker, { items, json, whatLandsJson, githubJson, pickerJson }] = await Promise.all([
  readFile(GENERATED_PATH, "utf8").catch(() => null),
  readFile(WHAT_LANDS_PATH, "utf8").catch(() => null),
  readFile(GITHUB_PATH, "utf8").catch(() => null),
  readFile(PICKER_PATH, "utf8").catch(() => null),
  buildRegistry(),
]);

// what the init wizard and the docs picker choose from
if (picker !== pickerJson) {
  console.error(`registry: ${rel(PICKER_PATH)} is stale — run \`npm run registry:build\` and commit the result`);
  process.exit(1);
}

// the file list `npx shadcn add cosscom/calendar/<item>` installs from
if (github !== githubJson) {
  console.error(`registry: ${rel(GITHUB_PATH)} is stale — run \`npm run registry:build\` and commit the result`);
  process.exit(1);
}

if (whatLands !== whatLandsJson) {
  console.error(`registry: ${rel(WHAT_LANDS_PATH)} is stale — run \`npm run registry:build\` and commit the result`);
  process.exit(1);
}

if (committed === null) {
  console.error(`registry: ${rel(GENERATED_PATH)} is missing — run \`npm run registry:build\``);
  process.exit(1);
}

if (committed === json) {
  const total = items.reduce((n, i) => n + i.files.length, 0);
  console.log(`registry: ${rel(GENERATED_PATH)} is up to date (${items.length} items, ${total} files)`);
  process.exit(0);
}

// name what actually drifted, so the failure points at a file rather than at a diff
const previous = JSON.parse(committed).items ?? [];
const byName = new Map(previous.map((i) => [i.name, i]));
const drift = [];
for (const item of items) {
  const before = byName.get(item.name);
  if (!before) {
    drift.push(`${item.name}: new item`);
    continue;
  }
  const files = new Map(before.files.map((f) => [f.path, f.content]));
  for (const file of item.files) {
    if (!files.has(file.path)) drift.push(`${item.name}: ${file.path} (added)`);
    else if (files.get(file.path) !== file.content) drift.push(`${item.name}: ${file.path} (changed)`);
    files.delete(file.path);
  }
  for (const path of files.keys()) drift.push(`${item.name}: ${path} (removed)`);
}
for (const item of previous) {
  if (!items.some((i) => i.name === item.name)) drift.push(`${item.name}: item removed`);
}

console.error(`registry: ${rel(GENERATED_PATH)} is stale — run \`npm run registry:build\` and commit the result`);
for (const line of drift.slice(0, 10)) console.error(`  ${line}`);
if (drift.length > 10) console.error(`  … and ${drift.length - 10} more`);
// content differs but no file-level drift found: metadata (title, deps, order) moved
if (drift.length === 0) console.error("  item metadata (title, description, dependencies or order) changed");
process.exit(1);
