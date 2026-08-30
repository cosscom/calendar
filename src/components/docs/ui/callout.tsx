import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type CalloutType = "info" | "warn" | "warning" | "error" | "success" | "idea" | "tip";

const LABEL: Record<CalloutType, string> = {
  info: "note",
  tip: "tip",
  idea: "idea",
  warn: "warning",
  warning: "warning",
  error: "error",
  success: "done",
};

export function Callout({
  type = "info",
  title,
  icon: _icon,
  className,
  children,
  ...props
}: Omit<ComponentProps<"aside">, "title"> & { type?: CalloutType; title?: ReactNode; icon?: ReactNode }) {
  const warn = type === "warn" || type === "warning";
  return (
    <aside
      data-callout={type}
      {...props}
      className={cn("docs-callout my-6 flex gap-3 rounded-xl border bg-card px-4 py-3.5 shadow-xs", className)}
    >
      <span aria-hidden className={cn("mt-1 size-2 shrink-0 rounded-full", warn ? "bg-amber-500" : "bg-red-500")} />
      <div className="min-w-0 flex-1">
        <div className="font-mono text-xs leading-4 text-muted-foreground">{LABEL[type] ?? "note"}</div>
        {title && <div className="mt-1.5 font-medium leading-snug">{title}</div>}
        <div className="docs-prose-body mt-1.5 text-[15px] leading-[1.65]">{children}</div>
      </div>
    </aside>
  );
}
