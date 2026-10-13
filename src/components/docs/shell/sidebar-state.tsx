"use client";

import { createContext, use, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "fumadocs-core/framework";
import { useOnChange } from "fumadocs-core/utils/use-on-change";
import type { useSidebar } from "fumadocs-ui/components/sidebar/base";
import type { SidebarProviderProps } from "fumadocs-ui/layouts/docs/slots/sidebar";
import { Button, type ButtonProps } from "@/components/ui/button";

type SidebarState = ReturnType<typeof useSidebar>;

const SidebarStateContext = createContext<SidebarState | null>(null);

/**
 * The layout's sidebar state. Whether the page tree is the inline column or the drawer is decided
 * in CSS (`md`), never by a media query read on mount: a context value that changes while the page
 * is still hydrating throws away every server-rendered Suspense boundary under it.
 */
export function DocsSidebarProvider({ defaultOpenLevel = 0, prefetch, children }: SidebarProviderProps) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const closeOnRedirect = useRef(true);
  const pathname = usePathname();
  useOnChange(pathname, () => {
    if (closeOnRedirect.current) setOpen(false);
    closeOnRedirect.current = true;
  });
  useEffect(() => {
    const desktop = window.matchMedia("(width >= 48rem)");
    const close = () => desktop.matches && setOpen(false);
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);
  const value = useMemo<SidebarState>(
    () => ({ open, setOpen, collapsed, setCollapsed, closeOnRedirect, defaultOpenLevel, prefetch, mode: "full" }),
    [open, collapsed, defaultOpenLevel, prefetch],
  );
  return <SidebarStateContext value={value}>{children}</SidebarStateContext>;
}

export function useDocsSidebar(): SidebarState {
  const state = use(SidebarStateContext);
  if (!state) throw new Error("useDocsSidebar must be used inside <DocsShell>");
  return state;
}

/** Opens the page-tree drawer; the top bar shows it below `md` only. */
export function DocsSidebarTrigger({ children, ...props }: ButtonProps) {
  const { open, setOpen } = useDocsSidebar();
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label="Open navigation"
      aria-expanded={open}
      aria-controls="nd-sidebar-mobile"
      onClick={() => setOpen(true)}
      {...props}
    >
      {children}
    </Button>
  );
}
