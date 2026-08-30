"use client";

import { useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { Chip } from "./ui/pin";
import { Dot, Live, LiveFrame, StatusBar, StatusText } from "./ui/live-frame";
import { UnderlinePanel, UnderlineTab, UnderlineTabList, UnderlineTabs } from "./ui/tabs";

export function ExampleFrame({
  slug,
  title,
  uses,
  preview,
  files,
}: {
  slug: string;
  title: string;
  uses: string[];
  preview: ReactNode;
  files: { name: string; code: ReactNode }[];
}) {
  const [tab, setTab] = useState("preview");
  const [epoch, setEpoch] = useState(0);
  return (
    <LiveFrame data-example={slug}>
      <UnderlineTabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <StatusBar>
          <StatusText>
            <Live />
            <Dot />
            <span className="text-foreground">{title}</span>
            {uses.length > 0 && (
              <span className="flex flex-wrap gap-1 sm:ms-1">
                {uses.slice(0, 4).map((u) => (
                  <Chip key={u}>{u}</Chip>
                ))}
              </span>
            )}
          </StatusText>
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => setEpoch((e) => e + 1)}
              className="my-1.5 inline-flex items-center gap-1.5 rounded-md px-2 font-mono text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="size-3" aria-hidden /> Reset
            </button>
            <UnderlineTabList aria-label="Preview or source">
              <UnderlineTab value="preview">Preview</UnderlineTab>
              {files.map((f) => (
                <UnderlineTab key={f.name} value={f.name}>
                  {f.name}
                </UnderlineTab>
              ))}
            </UnderlineTabList>
          </div>
        </StatusBar>
        <UnderlinePanel value="preview" keepMounted className="bg-background">
          <div key={epoch}>{preview}</div>
        </UnderlinePanel>
        {files.map((f) => (
          <UnderlinePanel key={f.name} value={f.name} keepMounted>
            {f.code}
          </UnderlinePanel>
        ))}
      </UnderlineTabs>
    </LiveFrame>
  );
}
