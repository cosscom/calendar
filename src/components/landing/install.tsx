"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

type Pane = { file: string; code: string; command?: true };

const PAGE = (from: string) => `import { Kloq, KloqToolbar } from "${from}";

export default function Page() {
  return (
    <div className="h-dvh">
      <Kloq>
        <KloqToolbar />
      </Kloq>
    </div>
  );
}`;

const CHANNELS = [
  {
    id: "npm",
    label: "npm",
    tag: "free",
    panes: [
      { file: "terminal", code: "npm install kloq", command: true },
      { file: "app/layout.tsx", code: `import "kloq/styles.css";` },
      { file: "app/page.tsx", code: PAGE("kloq") },
    ] as Pane[],
    note: "Free. Compiled and typed, in node_modules. React 19 and Tailwind v4 assumed. Updates with npm update.",
  },
  {
    id: "registry",
    label: "Source",
    tag: "paid",
    panes: [
      { file: "components.json", code: `{ "registries": { "@kloq": "https://kloq.dev/r/{name}.json" } }` },
      { file: "terminal", code: "npx shadcn@latest add @kloq/kloq", command: true },
      { file: "app/layout.tsx", code: `import "@/components/kloq/styles/kloq.css";` },
      { file: "app/page.tsx", code: PAGE("@/components/kloq") },
    ] as Pane[],
    note: "Paid. The whole calendar lands under components/kloq/ as files you own — a custom slot is another file, a spring tweak is a line you can edit. Nothing updates unless you re-run the CLI.",
  },
] as const;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : "Copy install command"}
      className="grid size-8 shrink-0 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
    >
      {copied ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
    </button>
  );
}

export function Install() {
  const [id, setId] = useState<(typeof CHANNELS)[number]["id"]>("npm");
  const channel = CHANNELS.find((c) => c.id === id) ?? CHANNELS[0];
  return (
    <div>
      <div role="tablist" aria-label="Install channel" className="inline-flex rounded-lg border bg-card p-0.5 shadow-xs">
        {CHANNELS.map((c) => {
          const on = c.id === id;
          return (
            <button
              key={c.id}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => setId(c.id)}
              className={cn(
                "flex items-baseline gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {c.label}
              <span className={cn("font-mono text-[11px]", on ? "text-primary-foreground/70" : "text-muted-foreground/70")}>{c.tag}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border bg-zinc-950 text-zinc-100 shadow-lg dark:border-zinc-800">
        {channel.panes.map((pane) => (
          <div key={pane.file} data-install-step className="border-b border-zinc-800 last:border-b-0">
            <div className="flex items-center justify-between gap-3 px-4 pt-2.5 font-mono text-[11px] text-zinc-500">
              <span>{pane.file}</span>
              {pane.command && <CopyButton text={pane.code} />}
            </div>
            <pre className={cn("overflow-x-auto px-4 pb-3.5 font-mono text-[13px] leading-6", pane.command ? "pt-0.5" : "pt-1.5")}>
              {pane.command ? (
                <code data-install-command>
                  <span className="select-none text-zinc-500">$ </span>
                  {pane.code}
                </code>
              ) : (
                <code>{pane.code}</code>
              )}
            </pre>
          </div>
        ))}
      </div>
      <p className="mt-3 font-mono text-xs leading-5 text-muted-foreground">{channel.note}</p>
    </div>
  );
}
