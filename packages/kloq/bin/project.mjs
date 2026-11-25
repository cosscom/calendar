// @ts-check
/**
 * Where a project keeps its global stylesheet and its components, worked out
 * from `components.json` and the tsconfig path aliases, so the wizard can
 * print the exact `@import` lines instead of a path to adjust. Pure: the
 * caller reads the files and passes their text in.
 */
import { posix } from "node:path";

/**
 * JSON as tsconfig files write it: comments and trailing commas allowed.
 * @param {string} text
 * @returns {unknown} the parsed value, or `null` when it does not parse
 */
export function parseJsonc(text) {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === "\\") out += text[++i] ?? "";
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 1;
    } else out += ch;
  }
  try {
    return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
  } catch {
    return null;
  }
}

const clean = (/** @type {string} */ path) => posix.normalize(path.replaceAll("\\", "/")).replace(/^\.\//, "").replace(/\/$/, "");

/**
 * The folder an import alias points at, per a tsconfig's `paths`.
 * @param {string} alias e.g. `@/components`
 * @param {unknown} tsconfig a parsed tsconfig or jsconfig
 * @returns {string | null} relative to the project root, e.g. `src/components`
 */
export function resolveAlias(alias, tsconfig) {
  const options = /** @type {{ compilerOptions?: { baseUrl?: string, paths?: Record<string, string[]> } } | null} */ (tsconfig)
    ?.compilerOptions;
  if (!options?.paths) return null;
  for (const [pattern, targets] of Object.entries(options.paths)) {
    const target = targets?.[0];
    if (typeof target !== "string") continue;
    const star = pattern.indexOf("*");
    if (star === -1) {
      if (pattern === alias) return clean(posix.join(options.baseUrl ?? ".", target));
      continue;
    }
    const [head, tail] = [pattern.slice(0, star), pattern.slice(star + 1)];
    if (!alias.startsWith(head) || !alias.endsWith(tail) || alias.length < head.length + tail.length) continue;
    const middle = alias.slice(head.length, alias.length - tail.length);
    return clean(posix.join(options.baseUrl ?? ".", target.replace("*", middle)));
  }
  return null;
}

/**
 * @typedef {object} ProjectFiles
 * @property {string | null} componentsJson the text of `components.json`, when there is one
 * @property {(string | null)[]} tsconfigs the texts of the tsconfig / jsconfig files, most specific first
 * @property {(path: string) => boolean} exists whether a project-relative path is a file
 *
 * @typedef {object} StylesLocation
 * @property {string | null} css the global stylesheet, relative to the project root; `null` when unknown
 * @property {string} from the path from that stylesheet to the folder kloq lands in, for `@import`
 * @property {boolean} exact `false` when `from` is the default layout rather than this project's own
 */

/** What to print when nothing about the project can be read: shadcn's layout for a Next.js app. */
export const DEFAULT_STYLES_FROM = "../components/kloq";

/**
 * @param {ProjectFiles} files
 * @returns {StylesLocation}
 */
export function locateStyles({ componentsJson, tsconfigs, exists }) {
  const config = /** @type {{ tailwind?: { css?: string }, aliases?: { components?: string } } | null} */ (
    componentsJson ? parseJsonc(componentsJson) : null
  );
  const css = config?.tailwind?.css ? clean(config.tailwind.css) : null;
  const alias = config?.aliases?.components ?? "@/components";

  let components = null;
  for (const text of tsconfigs) {
    components = text ? resolveAlias(alias, parseJsonc(text)) : null;
    if (components) break;
  }
  // no alias to follow: go by where the files are, then by where the stylesheet is
  const guesses = ["src/components", "components", "app/components"];
  components ??=
    guesses.find((dir) => exists(`${dir}/kloq/styles/kloq.css`)) ?? (css?.startsWith("src/") ? "src/components" : null);

  if (!css || !components) return { css, from: DEFAULT_STYLES_FROM, exact: false };
  const relative = posix.relative(posix.dirname(css), `${components}/kloq`);
  return { css, from: relative.startsWith(".") ? relative : `./${relative}`, exact: true };
}
