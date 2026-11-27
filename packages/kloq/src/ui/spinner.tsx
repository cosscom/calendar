"use client";

import { Loader2Icon } from "lucide-react";
import type React from "react";
import { useKloqSettings } from "../calendar/settings-context";
import { cn } from "../lib/utils";

export function Spinner({
  className,
  ...props
}: React.ComponentProps<typeof Loader2Icon>): React.ReactElement {
  const { t } = useKloqSettings();
  return (
    <Loader2Icon
      aria-label={t("ui_loading")}
      className={cn("animate-spin", className)}
      role="status"
      {...props}
    />
  );
}
