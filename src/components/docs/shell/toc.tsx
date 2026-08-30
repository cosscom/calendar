"use client";

import * as Primitive from "fumadocs-core/toc";
import { TOCScrollArea, useTOCItems } from "fumadocs-ui/components/toc";
import type { TOCProps } from "fumadocs-ui/layouts/docs/page/slots/toc";
import { cn } from "@/lib/utils";

export function DocsToc({ container, header, footer }: TOCProps) {
  const items = useTOCItems();
  if (items.length === 0 && !header && !footer) {
    return <div id="nd-toc-placeholder" className="hidden xl:layout:[--fd-toc-width:14rem]" />;
  }
  return (
    <div
      id="nd-toc"
      {...container}
      className={cn(
        "sticky top-(--fd-docs-row-1) flex h-[calc(var(--fd-docs-height)-var(--fd-docs-row-1))] w-(--fd-toc-width) flex-col [grid-area:toc] pt-16 pe-5 pb-4 max-xl:hidden xl:layout:[--fd-toc-width:14rem]",
        container?.className,
      )}
    >
      {header}
      <p className="font-mono text-xs text-muted-foreground">on this page</p>
      <TOCScrollArea className="mt-2">
        <div className="flex flex-col border-s">
          {items.map((item) => (
            <Primitive.TOCItem
              key={item.url}
              href={item.url}
              style={{ paddingInlineStart: 12 + Math.max(0, item.depth - 2) * 12 }}
              className="relative block py-1 text-[13px] leading-5 text-muted-foreground transition-colors wrap-anywhere hover:text-foreground data-[active=true]:text-foreground data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:-left-px data-[active=true]:before:w-0.5 data-[active=true]:before:bg-red-500 data-[active=true]:before:content-['']"
            >
              {item.title}
            </Primitive.TOCItem>
          ))}
        </div>
      </TOCScrollArea>
      {footer}
    </div>
  );
}
