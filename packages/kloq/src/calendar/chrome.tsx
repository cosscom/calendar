"use client";

/** Chrome — the app bar as composable parts; must render inside `<Kloq>`. */

import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CalendarNav } from "./nav";
import { useKloqSettings } from "./settings-context";
import { useKloq } from "./chrome-context";

export interface KloqToolbarProps {
  /** the bar's contents; omit for the default nav-left / Reset-right layout */
  children?: ReactNode;
  className?: string;
}

/** A bordered app-bar row above the calendar surface. Pure layout. */
export function KloqToolbar({ children, className }: KloqToolbarProps) {
  return (
    <header
      className={cn(
        // `flex-wrap` is the toolbar's only responsiveness: nav and controls stack when narrow
        "@container flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2.5",
        className,
      )}
    >
      {children ?? (
        <>
          <KloqNav />
          <KloqReset />
        </>
      )}
    </header>
  );
}

export function KloqNav({ className }: { className?: string }) {
  const k = useKloq();
  const { locale } = useKloqSettings();
  return (
    <CalendarNav
      className={className}
      view={k.view}
      viewSetting={k.viewSetting}
      onStep={k.step}
      onToday={k.goToday}
      onSwitchView={k.switchView}
      atToday={k.atToday}
      date={k.date}
      onGoToDate={k.goToDate}
      lastStep={k.lastStep}
      collapsed={k.collapsed}
      narrow={k.narrow}
      ready={k.ready}
      locale={locale}
      timeline={k.timeline}
      fits={k.fits}
      hasView={k.hasView}
      keymap={k.keymap}
    />
  );
}

export function KloqReset({ className }: { className?: string }) {
  const k = useKloq();
  const { t } = useKloqSettings();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className={cn("shrink-0 text-muted-foreground", className)}
            onClick={k.reset}
          >
            <RotateCcw />
            {/* phone width: the icon alone, so the title keeps its room */}
            <span
              className={
                k.narrow === true
                  ? "sr-only"
                  : k.narrow === undefined
                    ? "@max-[40rem]:sr-only"
                    : undefined
              }
            >
              {t("nav_reset_label")}
            </span>
          </Button>
        }
      />
      <TooltipPopup>{t("nav_reset_hint")}</TooltipPopup>
    </Tooltip>
  );
}
