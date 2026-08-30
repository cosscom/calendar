"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export function CommandLine({ code, command = false, className }: { code: string; command?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div
      className={cn(
        "flex max-w-lg items-start justify-between gap-3 rounded-lg border bg-muted/40 py-2 pr-1.5 pl-3 shadow-xs",
        className,
      )}
    >
      <pre className="min-w-0 overflow-x-auto py-1 font-mono text-[13px] leading-5 text-foreground">
        <code>
          {command && <span className="select-none text-muted-foreground">$ </span>}
          {code}
        </code>
      </pre>
      <button
        type="button"
        aria-label={copied ? "Copied" : "Copy"}
        className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
      >
        {copied ? <Check className="size-3.5 text-red-500" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  );
}
