"use client";

import { useEffect, useRef, useState } from "react";
import * as Primitive from "fumadocs-core/toc";
import { TOCScrollArea, useTOCItems } from "fumadocs-ui/components/toc";
import type { TOCProps } from "fumadocs-ui/layouts/docs/page/slots/toc";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

const INDENT = ["ps-3", "ps-6", "ps-9"];

/* Like the sidebar rows: flush against a clipping scroller, so the ring is drawn inside the row. */
const ITEM =
  "relative block py-1 text-sm leading-5 text-muted-foreground outline-none transition-colors wrap-break-word hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[active=true]:font-medium data-[active=true]:text-foreground data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:-left-px data-[active=true]:before:w-0.5 data-[active=true]:before:bg-brand data-[active=true]:before:content-['']";

function Items({ onNavigate }: { onNavigate?: () => void }) {
  const items = useTOCItems();
  const active = Primitive.useActiveAnchor();
  return (
    <div className="flex flex-col border-s">
      {items.map((item) => (
        <Primitive.TOCItem
          key={item.url}
          href={item.url}
          aria-current={item.url === `#${active}` ? "location" : undefined}
          onClick={onNavigate}
          className={cn(ITEM, INDENT[Math.min(Math.max(item.depth - 2, 0), INDENT.length - 1)])}
        >
          {item.title}
        </Primitive.TOCItem>
      ))}
    </div>
  );
}

export function DocsToc({ container, header, footer }: TOCProps) {
  const items = useTOCItems();
  if (items.length === 0 && !header && !footer) {
    return <div id="nd-toc-placeholder" className="hidden xl:layout:[--fd-toc-width:14rem]" />;
  }
  return (
    <nav
      id="nd-toc"
      aria-label="On this page"
      {...container}
      className={cn(
        "sticky top-(--fd-docs-row-1) flex h-(--docs-pane-height) w-(--fd-toc-width) flex-col [grid-area:toc] pt-16 pe-5 pb-4 max-xl:hidden xl:layout:[--fd-toc-width:14rem]",
        container?.className,
      )}
    >
      {header}
      <p className="font-mono text-xs text-muted-foreground">on this page</p>
      <TOCScrollArea className="mt-2">
        <Items />
      </TOCScrollArea>
      {footer}
    </nav>
  );
}

/** Below xl the same list folds under a bar pinned beneath the top bar. */
export function DocsTocPopover() {
  const items = useTOCItems();
  const active = Primitive.useActiveAnchor();
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !bar.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  if (items.length === 0) return null;
  const current = items.find((item) => item.url === `#${active}`);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-toc-popover=""
      className="sticky top-(--fd-docs-row-2) z-10 h-(--fd-toc-popover-height) [grid-area:toc-popover] max-xl:layout:[--fd-toc-popover-height:--spacing(10)] xl:hidden"
    >
      <nav
        ref={bar}
        aria-label="On this page"
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !open) return;
          setOpen(false);
          trigger.current?.focus();
        }}
        className={cn("border-b backdrop-blur", open ? "bg-background shadow-md" : "bg-background/80")}
      >
        <CollapsibleTrigger
          ref={trigger}
          className="flex h-10 w-full items-center gap-3 px-5 text-start text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:px-6"
        >
          <span className="shrink-0 font-mono text-xs">on this page</span>
          <span className="min-w-0 flex-1 truncate text-foreground">{open ? null : current?.title}</span>
          <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="max-h-80 overflow-y-auto px-5 pb-4 md:px-6">
            <Items onNavigate={() => setOpen(false)} />
          </div>
        </CollapsiblePanel>
      </nav>
    </Collapsible>
  );
}
