// @ts-check
/**
 * Turns a choice of pieces into what to run and what to write: the shadcn
 * command that installs them, and the component that mounts them. Pure, and
 * shared by the init wizard and the docs picker so the two never disagree.
 */

/**
 * @typedef {object} Piece
 * @property {string} name the registry item name
 * @property {string} title
 * @property {string} description
 * @property {string[]} needs the pieces it installs with it
 * @property {string} [group] the heading it is offered under; absent for a piece nobody picks directly
 * @property {string} [entry] its import subpath
 * @property {string} [plugin] the plugin `entry` exports
 * @property {string} [child] a component `entry` exports, rendered inside `<Kloq>`
 * @property {string} [stylesheet] a stylesheet to `@import` once, relative to where kloq lands
 *
 * @typedef {object} PickerData
 * @property {string} url a hosted item's address, with `{name}` where the item name goes
 * @property {string} namespace the hosted registry's namespace, for a project that has it configured
 * @property {string} repo the GitHub address prefix
 * @property {Piece[]} pieces in mount order
 *
 * @typedef {object} PlanOptions
 * @property {"hosted" | "namespace" | "github"} [source] how the command addresses an item: its public
 *   URL (the default, nothing to configure), the hosted registry's namespace, or the GitHub repository
 * @property {string} [alias] the consumer's `components` alias; default `@/components`
 * @property {string} [stylesFrom] the path from the consumer's global stylesheet to the folder kloq
 *   lands in; default `../components/kloq`, which is `app/globals.css` beside `components/`
 *
 * @typedef {object} Plan
 * @property {string[]} chosen the selected pieces, in mount order
 * @property {string[]} installed everything that lands, dependencies included
 * @property {string[]} items the registry items the command names
 * @property {string} command
 * @property {string} styles the `@import` lines for the consumer's global stylesheet. They go there, not
 *   in a layout: the stylesheet carries Tailwind theme tokens, and only a file in the same Tailwind build
 *   as `@import "tailwindcss"` gets its utilities generated.
 * @property {string} component the component file that mounts the pieces
 */

/** The one piece every install has. */
export const CORE = "core";
/** The item that is every piece wired together. */
export const EVERYTHING = "kloq";

/** The pieces a user chooses between, in mount order. @param {PickerData} data */
export const choices = (data) => data.pieces.filter((piece) => piece.group);

/** The headings choices are shown under, in the order they read best. */
export const GROUPS = ["Views", "Features", "Chrome", "Look"];

/**
 * The choices as they are shown: one entry per heading, each with its pieces.
 * @param {PickerData} data
 * @returns {{ group: string, pieces: Piece[] }[]}
 */
export function groupedChoices(data) {
  const offered = choices(data);
  const groups = [...GROUPS, ...new Set(offered.map((piece) => piece.group ?? "").filter((g) => !GROUPS.includes(g)))];
  return groups
    .map((group) => ({ group, pieces: offered.filter((piece) => piece.group === group) }))
    .filter(({ pieces }) => pieces.length > 0);
}

/**
 * `names` and everything they need, in the data's own order.
 * @param {PickerData} data
 * @param {Iterable<string>} names
 */
export function withDependencies(data, names) {
  const byName = new Map(data.pieces.map((piece) => [piece.name, piece]));
  const seen = new Set();
  /** @param {string} name */
  const visit = (name) => {
    const piece = byName.get(name);
    if (!piece || seen.has(name)) return;
    seen.add(name);
    piece.needs.forEach(visit);
  };
  for (const name of names) visit(name);
  return data.pieces.filter((piece) => seen.has(piece.name)).map((piece) => piece.name);
}

/**
 * @param {PickerData} data
 * @param {Iterable<string>} selected piece names; unknown names and pieces that are not choices are ignored
 * @param {PlanOptions} [options]
 * @returns {Plan}
 */
export function plan(
  data,
  selected,
  { source = "hosted", alias = "@/components", stylesFrom = "../components/kloq" } = {},
) {
  const picked = new Set(selected);
  const offered = choices(data);
  const chosen = offered.filter((piece) => picked.has(piece.name)).map((piece) => piece.name);
  const everything = chosen.length === offered.length;

  const installed = everything
    ? withDependencies(data, [EVERYTHING])
    : withDependencies(data, [CORE, ...chosen]);

  // name only what nothing else chosen already brings in
  const implied = new Set(
    chosen.flatMap((name) => withDependencies(data, [name]).filter((dep) => dep !== name)),
  );
  const roots = chosen.filter((name) => !implied.has(name));
  const items = everything ? [EVERYTHING] : roots.length > 0 ? roots : [CORE];

  const address = (/** @type {string} */ name) =>
    source === "github"
      ? `${data.repo}/${name}`
      : source === "namespace"
        ? `${data.namespace}/${name}`
        : data.url.replace("{name}", name);
  const command = `npx shadcn@latest add ${items.map(address).join(" ")}`;

  const base = `${alias}/kloq`;
  const pieces = data.pieces.filter((piece) => installed.includes(piece.name));
  const styles = pieces
    .filter((piece) => piece.stylesheet)
    .map((piece) => `@import "${stylesFrom}/${piece.stylesheet}";`)
    .join("\n");

  return {
    chosen,
    installed,
    items,
    command,
    styles,
    // a dependency that is itself a choice was not asked for: its files land, its plugin is left unmounted
    component: everything
      ? wholeComponent(base, pieces)
      : composedComponent(base, pieces.filter((piece) => !piece.group || picked.has(piece.name))),
  };
}

/** @param {string} base @param {Piece[]} pieces */
function wholeComponent(base, pieces) {
  const toolbar = pieces.some((piece) => piece.child);
  return [
    `"use client";`,
    ``,
    `import { Kloq } from "${base}";`,
    ``,
    `export function Calendar() {`,
    ...(toolbar
      ? [`  return (`, `    <Kloq>`, `      <Kloq.Toolbar />`, `    </Kloq>`, `  );`]
      : [`  return <Kloq />;`]),
    `}`,
    ``,
  ].join("\n");
}

/** @param {string} base @param {Piece[]} pieces */
function composedComponent(base, pieces) {
  const plugins = pieces.filter((piece) => piece.plugin && piece.entry);
  const children = pieces.filter((piece) => piece.child && piece.entry);
  const imports = [
    `import { Kloq } from "${base}/${CORE}";`,
    ...plugins.map((piece) => `import { ${piece.plugin} } from "${base}/${piece.entry}";`),
    ...children.map((piece) => `import { ${piece.child} } from "${base}/${piece.entry}";`),
  ];
  const props = plugins.length > 0 ? ` plugins={plugins}` : ``;
  const body =
    children.length > 0
      ? [
          `  return (`,
          `    <Kloq${props}>`,
          ...children.map((piece) => `      <${piece.child} />`),
          `    </Kloq>`,
          `  );`,
        ]
      : [`  return <Kloq${props} />;`];
  return [
    `"use client";`,
    ``,
    ...imports,
    ``,
    ...(plugins.length > 0
      ? [
          `// module-level, so the array keeps its identity between renders`,
          `const plugins = [${plugins.map((piece) => piece.plugin).join(", ")}];`,
          ``,
        ]
      : []),
    `export function Calendar() {`,
    ...body,
    `}`,
    ``,
  ].join("\n");
}
