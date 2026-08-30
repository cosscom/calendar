import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Chip } from "./pin";

export interface TypeNode {
  description?: ReactNode;
  type: ReactNode;
  typeDescription?: ReactNode;
  typeDescriptionLink?: string;
  default?: ReactNode;
  required?: boolean;
  deprecated?: boolean;
  parameters?: { name: string; description: ReactNode }[];
  returns?: ReactNode;
}

/** backtick spans in a plain-string description become inline code */
function inline(text: ReactNode): ReactNode {
  if (typeof text !== "string") return text;
  return text.split(/(`[^`]+`)/).map((part, i) =>
    part.startsWith("`") ? (
      <code key={i} className="docs-inline-code">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}

const COLS = "sm:grid-cols-[minmax(9rem,12rem)_minmax(0,1fr)] sm:gap-x-6";

export function TypeTable({ type, id, className, ...props }: ComponentProps<"div"> & { type: Record<string, TypeNode> }) {
  return (
    <div id={id} {...props} className={cn("docs-typetable not-prose my-6 border-t", className)}>
      <div className={cn("hidden border-b py-2 font-mono text-xs text-muted-foreground sm:grid", COLS)}>
        <span>prop</span>
        <span>type · description</span>
      </div>
      {Object.entries(type).map(([name, item]) => (
        <div key={name} id={id ? `${id}-${name}` : undefined} className={cn("grid scroll-m-28 gap-y-1 border-b py-3", COLS)}>
          <code className={cn("font-mono text-[13px] leading-6 text-foreground", item.deprecated && "text-muted-foreground line-through")}>
            {name}
            {!item.required && <span className="text-muted-foreground">?</span>}
          </code>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 leading-6">
              {item.typeDescriptionLink ? (
                <a
                  href={item.typeDescriptionLink}
                  className="font-mono text-xs text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  {item.type}
                </a>
              ) : (
                <code className="font-mono text-xs text-muted-foreground">{item.type}</code>
              )}
              {item.default != null && item.default !== "" && (
                <Chip>
                  default&nbsp;<span className="text-foreground/80">{item.default}</span>
                </Chip>
              )}
            </div>
            {item.description && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{inline(item.description)}</p>}
            {item.typeDescription && <p className="mt-1.5 font-mono text-xs leading-relaxed text-muted-foreground">{item.typeDescription}</p>}
            {item.parameters && item.parameters.length > 0 && (
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {item.parameters.map((p) => (
                  <div key={p.name} className="contents">
                    <dt className="font-mono text-xs leading-6 text-foreground">{p.name}</dt>
                    <dd className="leading-6 text-muted-foreground">{inline(p.description)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {item.returns && (
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                <span className="font-mono text-xs">returns</span> {inline(item.returns)}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
