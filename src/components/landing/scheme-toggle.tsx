"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { toggleScheme } from "@kloq/kloq/themes";
import { Button } from "@/components/ui/button";

/* The `dark` class on <html> is the source of truth — the pre-paint restore script sets it before React runs. */
const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");
const serverDark = () => false;

export function SchemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, serverDark);
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={dark ? "Switch to light" : "Switch to dark"}
      aria-pressed={dark}
      onClick={() => toggleScheme()}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
