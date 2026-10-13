"use client";

import { useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import type * as PageTree from "fumadocs-core/page-tree";
import { useOnChange } from "fumadocs-core/utils/use-on-change";
import {
  SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarViewport,
} from "fumadocs-ui/components/sidebar/base";
import { createPageTreeRenderer } from "fumadocs-ui/components/sidebar/page-tree";
import { useTreeContext } from "fumadocs-ui/contexts/tree";
import type { SidebarProps } from "fumadocs-ui/layouts/docs/slots/sidebar";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { SchemeToggle } from "@/components/landing/scheme-toggle";
import { cn } from "@/lib/utils";
import { useDocsSidebar } from "./sidebar-state";

/* The rows sit flush against a scrolling, clipping column, so the focus ring is drawn inside the row. */
const ROW =
  "relative flex items-center gap-2 py-1.5 ps-5 pe-4 text-sm leading-5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset wrap-break-word [&_svg]:size-4 [&_svg]:shrink-0";
const ACTIVE =
  "data-[active=true]:font-medium data-[active=true]:text-foreground data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:left-0 data-[active=true]:before:w-0.5 data-[active=true]:before:bg-brand data-[active=true]:before:content-['']";

const current = (active?: boolean) => (active ? ("page" as const) : undefined);

function Item(props: ComponentProps<typeof SidebarItem>) {
  return <SidebarItem aria-current={current(props.active)} {...props} className={cn(ROW, ACTIVE, props.className)} />;
}

function FolderLink(props: ComponentProps<typeof SidebarFolderLink>) {
  return (
    <SidebarFolderLink aria-current={current(props.active)} {...props} className={cn(ROW, ACTIVE, "w-full", props.className)} />
  );
}

function FolderTrigger(props: ComponentProps<typeof SidebarFolderTrigger>) {
  return <SidebarFolderTrigger {...props} className={cn(ROW, "w-full", props.className)} />;
}

function FolderContent(props: ComponentProps<typeof SidebarFolderContent>) {
  return <SidebarFolderContent {...props} className={cn("ms-5 border-s", props.className)} />;
}

const Tree = createPageTreeRenderer({
  SidebarItem: Item,
  SidebarSeparator,
  SidebarFolder,
  SidebarFolderLink: FolderLink,
  SidebarFolderTrigger: FolderTrigger,
  SidebarFolderContent: FolderContent,
});

function Separator({ item }: { item: PageTree.Separator }) {
  const { root } = useTreeContext();
  const n = root.children.filter((node) => node.type === "separator").indexOf(item) + 1;
  return (
    <SidebarSeparator className="mt-7 mb-1.5 flex items-center gap-2 ps-5 font-mono text-xs text-muted-foreground first:mt-0">
      <span className="text-brand-foreground tabular-nums">{String(n).padStart(2, "0")}</span>
      <span>{typeof item.name === "string" ? item.name.toLowerCase() : item.name}</span>
    </SidebarSeparator>
  );
}

/* fumadocs' tree parts read its own sidebar context; it is mounted here, around the tree only,
   so its mount-time media query cannot touch the page. */
function Pages() {
  const { defaultOpenLevel, prefetch } = useDocsSidebar();
  return (
    <nav aria-label="Docs pages" className="flex min-h-0 flex-1 flex-col">
      <SidebarProvider defaultOpenLevel={defaultOpenLevel} prefetch={prefetch}>
        <SidebarViewport viewport={{ className: "px-0 py-6" }}>
          <Tree Separator={Separator} />
        </SidebarViewport>
      </SidebarProvider>
    </nav>
  );
}

function Footer({ children }: { children?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-4 border-t py-2.5 ps-5 pe-3 font-mono text-xs text-muted-foreground">
      <span className="tabular-nums">v0.1.0 · MIT</span>
      {children}
    </div>
  );
}

function Drawer() {
  const { open, setOpen } = useDocsSidebar();
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetPopup id="nd-sidebar-mobile" side="right" className="max-w-sm" closeProps={{ "aria-label": "Close navigation" }}>
        <SheetHeader>
          <SheetTitle>Navigation</SheetTitle>
        </SheetHeader>
        <Pages />
        <Footer>
          <SchemeToggle />
        </Footer>
      </SheetPopup>
    </Sheet>
  );
}

/** A collapsed column slides back in while the pointer rests on the left edge. */
function usePeek(collapsed: boolean) {
  const [hovered, setHovered] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const timer = useRef(0);
  useOnChange(collapsed, () => {
    if (collapsed) setHovered(false);
  });
  const ignore = (e: PointerEvent) => !ref.current || !collapsed || e.pointerType === "touch" || ref.current.getAnimations().length > 0;
  return {
    ref,
    hovered: collapsed && hovered,
    handlers: {
      onPointerEnter(e: PointerEvent) {
        if (ignore(e)) return;
        window.clearTimeout(timer.current);
        setHovered(true);
      },
      onPointerLeave(e: PointerEvent) {
        if (ignore(e)) return;
        window.clearTimeout(timer.current);
        const nearEdge = Math.min(e.clientX, document.body.clientWidth - e.clientX) <= 100;
        timer.current = window.setTimeout(() => setHovered(false), nearEdge ? 500 : 0);
      },
    },
  };
}

export function DocsSidebar({ className }: SidebarProps) {
  const { collapsed, setCollapsed } = useDocsSidebar();
  const { ref, hovered, handlers } = usePeek(collapsed);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  /* the pressed button goes inert with its panel; its counterpart takes the focus */
  const toggle = (next: boolean) => {
    setCollapsed(next);
    requestAnimationFrame(() => (next ? expandButton : collapseButton).current?.focus());
  };
  return (
    <>
      <div
        data-sidebar-placeholder=""
        className="pointer-events-none sticky top-(--fd-docs-row-1) z-20 h-(--docs-pane-height) [grid-area:sidebar] *:pointer-events-auto max-md:hidden md:layout:[--fd-sidebar-width:16rem]"
      >
        {collapsed && <div className="absolute inset-y-0 inset-s-0 w-4" {...handlers} />}
        <aside
          id="nd-sidebar"
          ref={ref}
          inert={collapsed && !hovered}
          data-collapsed={collapsed}
          data-hovered={hovered}
          className={cn(
            "absolute inset-y-0 inset-s-0 flex w-full flex-col items-end border-e bg-background text-sm transition-[translate,inset-block,border-radius] duration-200 *:w-(--fd-sidebar-width)",
            collapsed && [
              "inset-y-2 w-(--fd-sidebar-width) rounded-xl border shadow-xs",
              hovered ? "translate-x-2" : "-translate-x-(--fd-sidebar-width)",
            ],
            className,
          )}
          {...handlers}
        >
          <Pages />
          <Footer>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Collapse sidebar"
              aria-expanded
              aria-controls="nd-sidebar"
              ref={collapseButton}
              onClick={() => toggle(true)}
              className="text-muted-foreground"
            >
              <PanelLeftClose />
            </Button>
          </Footer>
        </aside>
      </div>
      <div
        data-sidebar-panel=""
        inert={!collapsed || hovered}
        className={cn(
          "fixed inset-s-3 top-[calc(--spacing(3)+var(--fd-docs-row-3))] z-10 rounded-lg border bg-background p-0.5 shadow-xs transition-opacity max-md:hidden",
          (!collapsed || hovered) && "pointer-events-none opacity-0",
        )}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Expand sidebar"
          aria-expanded={false}
          aria-controls="nd-sidebar"
          ref={expandButton}
          onClick={() => toggle(false)}
          className="text-muted-foreground"
        >
          <PanelLeftOpen />
        </Button>
      </div>
      <Drawer />
    </>
  );
}
