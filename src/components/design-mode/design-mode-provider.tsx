"use client";

import * as React from "react";
import { craftBus } from "@/lib/craft-bus";
import "./design-mode.css";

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

export function DesignModeProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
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

  // Global ⌥D toggle.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "KeyD" && e.altKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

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
