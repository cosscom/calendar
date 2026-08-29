"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

const COMMAND = "npx shadcn@latest add @kloq/kloq";

export function InstallCommand({ className }: { className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-zinc-950 pl-4 pr-2 text-zinc-100 shadow-lg dark:border-zinc-800",
        className,
      )}
    >
      <span aria-hidden className="select-none text-zinc-500">
        $
      </span>
      <code data-install-command className="flex-1 overflow-x-auto py-3 font-mono text-sm">
        {COMMAND}
      </code>
      <button
        type="button"
        aria-label={copied ? "Copied" : "Copy install command"}
        className="grid size-8 shrink-0 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        onClick={async () => {
          await navigator.clipboard.writeText(COMMAND);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
      >
        {copied ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
      </button>
    </div>
  );
}
