"use client";

import * as React from "react";
import { craftBus } from "../lib/craft-bus";
import { isTypingEvent, watchKeyboardScope } from "../lib/keyboard-scope";

interface DesignModeContextValue {
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  toggle: () => void;
}

const DesignModeContext = React.createContext<DesignModeContextValue | null>(
  null,
);

export function useDesignMode(): DesignModeContextValue {
  const ctx = React.useContext(DesignModeContext);
  if (!ctx)
    throw new Error("useDesignMode must be used within <DesignModeProvider>");
  return ctx;
}

export interface DesignModeProviderProps {
  children: React.ReactNode;
  /**
   * Root of the subtree design mode annotates. When given, ⌥D only fires while
   * that subtree owns the keyboard — the embeddable case, where the provider
   * sits inside someone else's page and must not bind a global chord.
   */
  scopeRef?: React.RefObject<HTMLElement | null>;
  /**
   * Force ⌥D to be a page-wide chord. Defaults to `true` when no `scopeRef` is
   * given (`<ChronoDesignMode>` wrapping an arbitrary subtree has no element to
   * scope to, and being global is its point) and `false` when one is.
   */
  globalToggle?: boolean;
}

export function DesignModeProvider({
  children,
  scopeRef,
  globalToggle,
}: DesignModeProviderProps): React.ReactElement {
  const [enabled, setEnabledState] = React.useState(false);

  const setEnabled = React.useCallback((on: boolean) => {
    setEnabledState((prev) => {
      if (prev === on) return prev;
      return on;
    });
  }, []);

  const toggle = React.useCallback(() => {
    setEnabledState((prev) => !prev);
  }, []);

  // Mirror state to <html data-design-mode> and the craft bus.
  React.useEffect(() => {
    const root = document.documentElement;
    if (enabled) root.setAttribute("data-design-mode", "true");
    else root.removeAttribute("data-design-mode");
    craftBus.emit({ type: "design-mode", enabled });
  }, [enabled]);

  // ⌥D toggle — scoped to `scopeRef` unless explicitly global.
  const isGlobal = globalToggle ?? !scopeRef;
  React.useEffect(() => {
    const scope = watchKeyboardScope(() => scopeRef?.current ?? null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (!(e.code === "KeyD" && e.altKey && !e.metaKey && !e.ctrlKey)) return;
      // ⌥D used to fire (and preventDefault) while the user was typing an
      // event title — ⌥d is a real character on some layouts.
      if (isTypingEvent(e)) return;
      if (!isGlobal && !scope.owns()) return;
      e.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      scope.dispose();
    };
  }, [toggle, scopeRef, isGlobal]);

  const value = React.useMemo(
    () => ({ enabled, setEnabled, toggle }),
    [enabled, setEnabled, toggle],
  );

  return (
    <DesignModeContext.Provider value={value}>
      {children}
    </DesignModeContext.Provider>
  );
}
