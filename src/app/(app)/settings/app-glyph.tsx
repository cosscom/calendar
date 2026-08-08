/**
 * Per-app brand glyphs for the directory and installed rows. Inline SVGs —
 * no remote assets, and the tile shape keeps unknown apps presentable.
 */

import { CalendarDays, Rss, Video } from "lucide-react";

import { cn } from "@/lib/utils";

function GoogleG({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.46a5.53 5.53 0 0 1-2.4 3.63v3h3.87c2.27-2.09 3.57-5.17 3.57-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.29a12 12 0 0 0 0 10.76l3.98-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.6 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.1C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}

export function AppGlyph({
  appId,
  className,
}: {
  appId: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background",
        className,
      )}
    >
      {appId === "google" ? (
        <GoogleG className="size-4" />
      ) : appId === "zoom" ? (
        <Video className="size-4 text-[#2D8CFF]" />
      ) : appId === "ics" ? (
        <Rss className="size-4 text-amber-500" />
      ) : (
        <CalendarDays className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}
