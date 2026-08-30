"use client";

import type { ComponentProps, ReactNode } from "react";
import type * as PageTree from "fumadocs-core/page-tree";
import {
  SidebarCollapseTrigger,
  SidebarContent,
  SidebarDrawerContent,
  SidebarDrawerOverlay,
  SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem,
  SidebarSeparator,
  SidebarTrigger,
  SidebarViewport,
} from "fumadocs-ui/components/sidebar/base";
import { createPageTreeRenderer } from "fumadocs-ui/components/sidebar/page-tree";
import { useTreeContext } from "fumadocs-ui/contexts/tree";
import type { SidebarProps } from "fumadocs-ui/layouts/docs/slots/sidebar";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SchemeToggle } from "@/components/landing/scheme-toggle";
import { GITHUB_URL } from "@/components/landing/site-chrome";
import { cn } from "@/lib/utils";

const ROW =
  "relative flex items-center gap-2 py-1.5 ps-5 pe-4 text-[13.5px] leading-5 text-muted-foreground transition-colors hover:text-foreground wrap-anywhere [&_svg]:size-4 [&_svg]:shrink-0";
const ACTIVE =
  "data-[active=true]:font-medium data-[active=true]:text-foreground data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:left-0 data-[active=true]:before:w-0.5 data-[active=true]:before:bg-red-500 data-[active=true]:before:content-['']";

function Item(props: ComponentProps<typeof SidebarItem>) {
  return <SidebarItem {...props} className={cn(ROW, ACTIVE, props.className)} />;
}

function FolderLink(props: ComponentProps<typeof SidebarFolderLink>) {
  return <SidebarFolderLink {...props} className={cn(ROW, ACTIVE, "w-full", props.className)} />;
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
      <span className="text-red-500 tabular-nums">{String(n).padStart(2, "0")}</span>
      <span>{typeof item.name === "string" ? item.name.toLowerCase() : item.name}</span>
    </SidebarSeparator>
  );
}

function Viewport() {
  return (
    <SidebarViewport viewport={{ className: "px-0 py-6" }}>
      <Tree Separator={Separator} />
    </SidebarViewport>
  );
}

function Footer({ children }: { children?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-4 border-t ps-5 pe-3 py-2.5 font-mono text-xs text-muted-foreground">
      <span className="tabular-nums">v0.1.0 · MIT</span>
      <a href={GITHUB_URL} className="transition-colors hover:text-foreground">
        github ↗
      </a>
      {children}
    </div>
  );
}

export function DocsSidebar({ className }: SidebarProps) {
  return (
    <>
      <SidebarContent>
        {({ collapsed, hovered, ref, ...hover }) => (
          <>
            <div
              data-sidebar-placeholder=""
              className="pointer-events-none sticky top-(--fd-docs-row-1) z-20 h-[calc(var(--fd-docs-height)-var(--fd-docs-row-1))] [grid-area:sidebar] *:pointer-events-auto max-md:hidden md:layout:[--fd-sidebar-width:16rem]"
            >
              {collapsed && <div className="absolute inset-y-0 inset-s-0 w-4" {...hover} />}
              <aside
                id="nd-sidebar"
                ref={ref}
                data-collapsed={collapsed}
                data-hovered={collapsed && hovered}
                className={cn(
                  "absolute inset-y-0 inset-s-0 flex w-full flex-col items-end border-e bg-background text-sm transition-[translate,inset-block,border-radius] duration-250 *:w-(--fd-sidebar-width)",
                  collapsed && [
                    "inset-y-2 w-(--fd-sidebar-width) rounded-xl border shadow-xs",
                    hovered ? "translate-x-2" : "-translate-x-(--fd-sidebar-width)",
                  ],
                  className,
                )}
                {...hover}
              >
                <Viewport />
                <Footer>
                  <SidebarCollapseTrigger
                    className={cn(buttonVariants({ variant: "ghost", size: "icon-xs" }), "ms-auto text-muted-foreground")}
                  >
                    <PanelLeftClose />
                  </SidebarCollapseTrigger>
                </Footer>
              </aside>
            </div>
            <div
              data-sidebar-panel=""
              className={cn(
                "fixed inset-s-3 top-[calc(--spacing(3)+var(--fd-docs-row-3))] z-10 rounded-lg border bg-background p-0.5 shadow-xs transition-opacity max-md:hidden",
                (!collapsed || hovered) && "pointer-events-none opacity-0",
              )}
            >
              <SidebarCollapseTrigger
                className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "text-muted-foreground")}
              >
                <PanelLeftOpen />
              </SidebarCollapseTrigger>
            </div>
          </>
        )}
      </SidebarContent>
      <SidebarDrawerOverlay className="fixed inset-0 z-40 bg-background/50 backdrop-blur-xs data-[state=open]:animate-fd-fade-in data-[state=closed]:animate-fd-fade-out" />
      <SidebarDrawerContent
        className={cn(
          "fixed inset-y-0 inset-e-0 z-40 flex w-[85%] max-w-[380px] flex-col border-s bg-background shadow-sm data-[state=open]:animate-fd-sidebar-in data-[state=closed]:animate-fd-sidebar-out",
          className,
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b ps-5 pe-3">
          <span className="font-mono text-xs text-muted-foreground">docs</span>
          <div className="flex items-center gap-1">
            <SchemeToggle />
            <SidebarTrigger className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }))}>
              <X />
            </SidebarTrigger>
          </div>
        </div>
        <Viewport />
        <Footer />
      </SidebarDrawerContent>
    </>
  );
}
