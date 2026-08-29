"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { resolveScheme, toggleScheme } from "kloq/themes";
import { Button } from "@/components/ui/button";

export function SchemeToggle() {
  const [scheme, setScheme] = useState<"light" | "dark" | null>(null);
  useEffect(() => setScheme(resolveScheme()), []);
  const dark = scheme === "dark";
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={dark ? "Switch to light" : "Switch to dark"}
      aria-pressed={dark}
      onClick={() => setScheme(toggleScheme())}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
