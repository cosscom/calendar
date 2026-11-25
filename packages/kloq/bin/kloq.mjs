#!/usr/bin/env node
// @ts-check
/**
 * `kloq init` — pick the pieces of the calendar you want, and it runs the
 * shadcn CLI for them, then shows the stylesheet lines and the component that
 * mount them.
 *
 *   npx @kloq/kloq init                       choose interactively
 *   npx @kloq/kloq init --all                 the whole calendar
 *   npx @kloq/kloq init --pieces month-view,event-panel
 *   npx @kloq/kloq init --dry-run             print the command, run nothing
 *   npx @kloq/kloq list                       what there is to choose
 *
 * No dependencies: the choosing is a few lines of readline, the installing is
 * the shadcn CLI's job.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { emitKeypressEvents } from "node:readline";
import { fileURLToPath } from "node:url";
import { choices, groupedChoices, plan } from "./plan.mjs";
import { locateStyles } from "./project.mjs";

/** @type {import("./plan.mjs").PickerData} */
const data = JSON.parse(readFileSync(fileURLToPath(new URL("./pieces.json", import.meta.url)), "utf8"));

const HELP = `kloq — install the calendar, whole or in pieces

  kloq init [options]    choose pieces and install them with the shadcn CLI
  kloq list              list the pieces

Options for init:
  --all                  every piece
  --pieces <a,b,…>       these pieces, without asking (see \`kloq list\`)
  --namespace            address items as @kloq/<item> (needs @kloq in components.json)
  --github               install from the GitHub repository instead of kloq.dev
  --dry-run              print the command and the component, run nothing
  -h, --help             this text
`;

const dim = (/** @type {string} */ text) => (process.stdout.isTTY ? `\x1b[2m${text}\x1b[0m` : text);
const bold = (/** @type {string} */ text) => (process.stdout.isTTY ? `\x1b[1m${text}\x1b[0m` : text);

/** @param {string[]} argv */
function parse(argv) {
  // `kloq --help` has no command before its option
  const [command, ...rest] = argv[0]?.startsWith("-") ? [undefined, ...argv] : argv;
  /** @type {{ command: string | undefined, all: boolean, source: "hosted" | "namespace" | "github", dryRun: boolean, help: boolean, pieces: string[] | null }} */
  const options = { command, all: false, source: "hosted", dryRun: false, help: false, pieces: null };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--all") options.all = true;
    else if (arg === "--namespace") options.source = "namespace";
    else if (arg === "--github") options.source = "github";
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "-h" || arg === "--help") options.help = true;
    else if (arg === "--pieces") options.pieces = (rest[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    else if (arg.startsWith("--pieces=")) options.pieces = arg.slice(9).split(",").map((s) => s.trim()).filter(Boolean);
    else throw new Error(`unknown option "${arg}"`);
  }
  return options;
}

function list() {
  for (const { group, pieces } of groupedChoices(data)) {
    console.log(`\n${bold(group)}`);
    for (const piece of pieces) console.log(`  ${piece.name.padEnd(15)} ${dim(piece.description)}`);
  }
  console.log(`\n${dim("core, the headless time grid, is always installed.")}`);
}

/**
 * A checkbox list on a TTY: ↑/↓ move, space toggles, a toggles all, enter confirms.
 * @returns {Promise<string[]>}
 */
function choose() {
  const groups = groupedChoices(data);
  const offered = groups.flatMap(({ pieces }) => pieces);
  const on = new Set();
  let cursor = 0;
  const { stdin, stdout } = process;

  const lines = () => {
    const out = [`${bold("Which pieces do you want?")} ${dim("↑↓ move · space toggle · a all · enter confirm")}`];
    // one line per row, whatever the terminal's width: a wrapped row would break the redraw
    const room = Math.max(20, (stdout.columns ?? 100) - 22);
    let i = 0;
    for (const { group, pieces } of groups) {
      out.push(dim(`  ${group}`));
      for (const piece of pieces) {
        const mark = on.has(piece.name) ? "◉" : "◯";
        const about = piece.description.length > room ? `${piece.description.slice(0, room - 1)}…` : piece.description;
        out.push(`${i === cursor ? "›" : " "} ${mark} ${piece.name.padEnd(15)} ${dim(about)}`);
        i++;
      }
    }
    return out;
  };

  let drawn = 0;
  const draw = () => {
    if (drawn > 0) stdout.write(`\x1b[${drawn}A`);
    const out = lines();
    for (const line of out) stdout.write(`\x1b[2K${line}\n`);
    drawn = out.length;
  };

  return new Promise((resolve, reject) => {
    emitKeypressEvents(stdin);
    stdin.setRawMode(true);
    stdin.resume();
    const done = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("keypress", onKey);
    };
    /** @param {string} _ @param {{ name?: string, ctrl?: boolean }} key */
    const onKey = (_, key) => {
      if (key.ctrl && key.name === "c") {
        done();
        reject(new Error("cancelled"));
        return;
      }
      if (key.name === "up" || key.name === "k") cursor = (cursor + offered.length - 1) % offered.length;
      else if (key.name === "down" || key.name === "j") cursor = (cursor + 1) % offered.length;
      else if (key.name === "space") {
        const name = offered[cursor].name;
        if (on.has(name)) on.delete(name);
        else on.add(name);
      } else if (key.name === "a") {
        const all = on.size === offered.length;
        on.clear();
        if (!all) for (const piece of offered) on.add(piece.name);
      } else if (key.name === "return") {
        done();
        resolve([...on]);
        return;
      }
      draw();
    };
    stdin.on("keypress", onKey);
    draw();
  });
}

/** A project file's text, or `null` when it is not there. @param {string} path */
const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : null);

/** Where this project's global stylesheet is, and the path from it to kloq. Read from the working directory. */
const stylesLocation = () =>
  locateStyles({
    componentsJson: read("components.json"),
    tsconfigs: ["tsconfig.json", "tsconfig.app.json", "jsconfig.json"].map(read),
    exists: existsSync,
  });

async function init(options) {
  const offered = choices(data);
  const known = new Set(offered.map((piece) => piece.name));
  let selected;
  if (options.all) selected = [...known];
  else if (options.pieces) {
    const unknown = options.pieces.filter((name) => !known.has(name) && name !== "core");
    if (unknown.length > 0) throw new Error(`unknown piece${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")} — see \`kloq list\``);
    selected = options.pieces;
  } else if (process.stdin.isTTY && process.stdout.isTTY) selected = await choose();
  else throw new Error("not a terminal: pass --all or --pieces <a,b,…>");

  const { installed, command } = plan(data, selected, { source: options.source });

  console.log(`\n${bold("Installing")} ${installed.join(", ")}`);
  console.log(`${dim("$")} ${command}\n`);

  if (!options.dryRun) {
    const [bin, ...args] = command.split(" ");
    const run = spawnSync(bin, args, { stdio: "inherit", shell: process.platform === "win32" });
    if (run.error) throw run.error;
    if (run.status !== 0) {
      process.exitCode = run.status ?? 1;
      return;
    }
  }

  // after the install, so where the files landed can settle a project with no path alias to follow
  const styles = stylesLocation();
  const result = plan(data, selected, { source: options.source, stylesFrom: styles.from });
  const where = styles.css ? styles.css : "your global stylesheet";
  console.log(`\n${bold(`In ${where}, after @import "tailwindcss":`)}\n`);
  console.log(result.styles);
  if (!styles.exact) console.log(dim("\nThe paths are relative to that file; adjust them to where kloq landed."));
  console.log(`\n${bold("Then mount it:")} ${dim("calendar.tsx")}\n`);
  console.log(result.component);
}

try {
  const options = parse(process.argv.slice(2));
  if (options.help || !options.command) console.log(HELP);
  else if (options.command === "list") list();
  else if (options.command === "init") await init(options);
  else throw new Error(`unknown command "${options.command}"`);
} catch (error) {
  console.error(`kloq: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
