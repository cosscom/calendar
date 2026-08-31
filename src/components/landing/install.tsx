"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";
import type { InstallChannel } from "./install-data";

export function Install({ channels }: { channels: InstallChannel[] }) {
  const [id, setId] = useState<InstallChannel["id"]>("npm");
  const channel = channels.find((c) => c.id === id) ?? channels[0];
  return (
    <div className="min-w-0">
      <div role="tablist" aria-label="Install channel" className="inline-flex rounded-lg border bg-card p-0.5 shadow-xs">
        {channels.map((c) => {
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
              {pane.command && <CopyButton text={pane.code} label="Copy install command" />}
            </div>
            <pre className={cn("overflow-x-auto px-4 pb-3.5 font-mono text-[13px] leading-6", pane.command ? "pt-0.5" : "pt-1.5")}>
              {pane.command ? (
                <code data-install-command>
                  <span className="select-none text-zinc-500">$ </span>
                  <span dangerouslySetInnerHTML={{ __html: pane.html }} />
                </code>
              ) : (
                <code dangerouslySetInnerHTML={{ __html: pane.html }} />
              )}
            </pre>
          </div>
        ))}
      </div>
      <p className="mt-3 font-mono text-xs leading-5 text-muted-foreground">{channel.note}</p>
    </div>
  );
}
