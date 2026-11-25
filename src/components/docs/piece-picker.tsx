"use client";

import { Fragment, useMemo, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import pieces from "../../../packages/kloq/bin/pieces.json";
import { groupedChoices, plan, type PickerData } from "../../../packages/kloq/bin/plan.mjs";
import { CodeBlock } from "./ui/code-block";
import type { SnippetPalette, SnippetTokenKind } from "./ui/snippet-palette";

const data = pieces as PickerData;
const groups = groupedChoices(data);
const everything = groups.flatMap((group) => group.pieces.map((piece) => piece.name));

type Token = [text: string, kind?: SnippetTokenKind];

/* The generated file's grammar is closed — imports, one array, one JSX element — so it is tokenised
   here, in the colours the server-side highlighter gives the same tokens (see the playground). */
function tokens(line: string): Token[] {
  const out: Token[] = [];
  const pattern = /("[^"]*")|(<\/?)([A-Z][\w.]*)|\b(plugins)(=)/g;
  let from = 0;
  for (const match of line.matchAll(pattern)) {
    if (match.index > from) out.push([line.slice(from, match.index)]);
    if (match[1]) out.push([match[1], "string"]);
    else if (match[3]) out.push([match[2]], [match[3], "tag"]);
    else out.push([match[4], "attr"], [match[5], "op"]);
    from = match.index + match[0].length;
  }
  if (from < line.length) out.push([line.slice(from)]);
  return out;
}

function Code({ text, palette }: { text: string; palette?: SnippetPalette }) {
  const lines = text.replace(/\n$/, "").split("\n");
  return (
    <code>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && "\n"}
          <span className="line">
            {(palette ? tokens(line) : [[line] as Token]).map(([part, kind], j) => {
              const color = kind && palette?.[kind];
              return (
                <span key={j} style={color ? ({ "--shiki-light": color[0], "--shiki-dark": color[1] } as CSSProperties) : undefined}>
                  {part}
                </span>
              );
            })}
          </span>
        </Fragment>
      ))}
    </code>
  );
}

/** Tick the pieces you want; the command that installs them and the component that mounts them follow. */
export function PiecePicker({ palette }: { /** from `snippetPalette()` on the server */ palette: SnippetPalette }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const result = useMemo(() => plan(data, selected), [selected]);

  const toggle = (name: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });

  // what a ticked piece brings with it, shown ticked and locked so the list matches what will land
  const pulled = new Set(result.installed);

  return (
    <div data-piece-picker className="not-prose my-6 overflow-hidden rounded-xl border bg-background shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">core</span> is always installed
          <span className="max-sm:hidden"> — the headless time grid</span>
        </p>
        <div className="flex shrink-0 gap-1.5">
          <Button size="xs" variant="outline" onClick={() => setSelected(new Set(everything))}>
            Everything
          </Button>
          <Button size="xs" variant="ghost" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      </div>

      <div className="grid gap-x-6 gap-y-4 border-b p-4 sm:grid-cols-2">
        {groups.map(({ group, pieces }) => (
          <fieldset key={group} className="min-w-0">
            <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{group}</legend>
            <ul className="flex flex-col gap-2">
              {pieces.map((piece) => {
                const chosen = selected.has(piece.name);
                const dependency = !chosen && pulled.has(piece.name);
                return (
                  <li key={piece.name}>
                    <label className="flex items-start gap-2.5 text-sm">
                      <Checkbox
                        className="mt-0.5"
                        checked={chosen || dependency}
                        disabled={dependency}
                        onCheckedChange={(on) => toggle(piece.name, on)}
                      />
                      <span className="min-w-0">
                        <span className="font-mono text-[0.8125rem]">{piece.name}</span>
                        <span className="block text-muted-foreground">
                          {dependency ? "Installed with another piece you picked; not mounted." : piece.description}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>

      <CodeBlock flush title="terminal" className="shiki border-b">
        <Code text={result.command} />
      </CodeBlock>
      {/* a stylesheet, not a layout: only CSS in the app's Tailwind build gets kloq's utilities generated */}
      <CodeBlock flush title="app/globals.css" className="shiki border-b">
        <Code text={result.styles} palette={palette} />
      </CodeBlock>
      <CodeBlock flush title="calendar.tsx" className="shiki">
        <Code text={result.component} palette={palette} />
      </CodeBlock>
    </div>
  );
}
