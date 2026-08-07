import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The site's one code-block style: dark card, faux file-tab title bar. */
export function CodeCard({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-zinc-950 font-mono text-sm text-zinc-100 shadow-lg dark:border-zinc-800",
        className,
      )}
    >
      {title && (
        <div className="border-b border-zinc-800 px-4 py-2.5 text-xs text-zinc-500">
          {title}
        </div>
      )}
      <pre className="overflow-x-auto p-4 leading-6">
        <code>{children}</code>
      </pre>
    </div>
  );
}
