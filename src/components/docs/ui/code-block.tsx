"use client";

import { useRef, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { Braces, FileCode, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";

export type CodeBlockProps = Omit<ComponentProps<"figure">, "title"> & {
  title?: ReactNode;
  /** fumadocs passes a language icon as an svg string; the frame draws its own glyph */
  icon?: ReactNode;
  allowCopy?: boolean | "true" | "false";
  /** no outer frame — for a block that sits inside another frame */
  flush?: boolean;
  "data-line-numbers"?: boolean;
  "data-line-numbers-start"?: number;
};

function Glyph({ title }: { title?: string }) {
  const Icon = !title || /^(terminal|shell|sh|bash|zsh|\$)$/i.test(title) ? Terminal : /\.json$/.test(title) ? Braces : FileCode;
  return <Icon aria-hidden className="size-3.5 shrink-0" />;
}

export function CodeBlock({ title, icon: _icon, allowCopy = true, flush, className, style, children, ...props }: CodeBlockProps) {
  const pre = useRef<HTMLPreElement>(null);
  const copy = allowCopy !== false && allowCopy !== "false";
  const label = typeof title === "string" ? title : undefined;
  const getText = () => pre.current?.textContent ?? "";
  const lineStart = Number(props["data-line-numbers-start"] ?? 1) - 1;
  return (
    <figure
      dir="ltr"
      {...props}
      className={cn(
        "docs-code group/code not-prose relative overflow-hidden",
        flush ? "my-0" : "my-6 rounded-xl border bg-card shadow-xs",
        className,
      )}
      style={{ ...style, "--padding-left": "1.25rem", "--padding-right": title ? "1.25rem" : "3.5rem" } as CSSProperties}
    >
      {title ? (
        <div className="flex h-9 items-center gap-2 border-b px-3.5 font-mono text-xs text-muted-foreground">
          <Glyph title={label} />
          <figcaption className="flex-1 truncate">{title}</figcaption>
          {copy && <CopyButton getText={getText} className="-me-1" />}
        </div>
      ) : (
        copy && (
          <CopyButton
            getText={getText}
            className="absolute end-2 top-2 z-1 bg-card opacity-0 group-hover/code:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          />
        )
      )}
      <div
        role="region"
        aria-label={label ? `${label} code` : "code"}
        tabIndex={0}
        className="max-h-[40rem] overflow-auto py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        style={{ counterSet: props["data-line-numbers"] ? `line ${lineStart}` : undefined }}
      >
        <pre ref={pre} className="w-max min-w-full font-mono text-[13px] leading-[1.6] *:flex *:flex-col">
          {children}
        </pre>
      </div>
    </figure>
  );
}
