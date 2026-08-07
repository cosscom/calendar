"use client";

import { FileText } from "lucide-react";
import { MiniEvent, type MiniEventColor } from "@/components/landing/mini-event";
import { cn } from "@/lib/utils";

/**
 * The onboarding preview: a mini week that reacts to the step on the left.
 * Native events are always there; a mirrored set pops in per selected
 * calendar; the ghost slot shows where new events will land; imported notes
 * flip the frame to a notes card.
 */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

interface Block {
  col: number;
  top: string;
  height: string;
  title: string;
}

const NATIVE: Block[] = [
  { col: 1, top: "12%", height: "16%", title: "Deep work" },
  { col: 2, top: "45%", height: "12%", title: "Lunch with Sam" },
];

const MIRROR_SETS: Block[][] = [
  [
    { col: 0, top: "8%", height: "9%", title: "Standup" },
    { col: 3, top: "30%", height: "14%", title: "Design review" },
  ],
  [
    { col: 4, top: "12%", height: "11%", title: "1:1 with Ryan" },
    { col: 1, top: "62%", height: "12%", title: "Team sync" },
  ],
  [
    { col: 2, top: "70%", height: "11%", title: "Vendor call" },
    { col: 0, top: "40%", height: "12%", title: "Planning" },
  ],
  [
    { col: 3, top: "58%", height: "11%", title: "Office hours" },
    { col: 4, top: "38%", height: "14%", title: "Workshop" },
  ],
];

const GHOST = { col: 3, top: "10%", height: "12%" };

const POP =
  "opacity-0 scale-90 data-visible:opacity-100 data-visible:scale-100 motion-safe:transition-[opacity,scale] motion-safe:duration-400 motion-safe:[transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)]";

const colStyle = (b: { col: number; top: string; height: string }) => ({
  left: `calc(${b.col * 20}% + 3px)`,
  width: "calc(20% - 6px)",
  top: b.top,
  height: b.height,
});

export interface WelcomePreviewProps {
  /** One entry per selected calendar, in selection order. */
  mirroredColors: MiniEventColor[];
  /** Default-calendar step: tint of the "new event" ghost; null hides it. */
  ghostColor: MiniEventColor | null;
  showNow: boolean;
  /** Imported note titles; non-empty flips the frame to the notes card. */
  notes: string[];
  caption: string;
}

export function WelcomePreview({
  mirroredColors,
  ghostColor,
  showNow,
  notes,
  caption,
}: WelcomePreviewProps) {
  const showNotes = notes.length > 0;

  return (
    <div aria-hidden className="flex w-full max-w-md flex-col gap-4">
      <div className="relative overflow-hidden rounded-2xl border bg-card shadow-lg">
        <div className="grid grid-cols-5 border-b">
          {DAYS.map((d, i) => (
            <span
              key={d}
              className={cn(
                "py-2 text-center text-xs font-medium text-muted-foreground",
                i > 0 && "border-l",
              )}
            >
              {d}
            </span>
          ))}
        </div>

        <div className="relative h-80">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={`col-${i}`}
              className="absolute inset-y-0 border-l"
              style={{ left: `${i * 20}%` }}
            />
          ))}
          {["25%", "50%", "75%"].map((top) => (
            <div key={top} className="absolute inset-x-0 border-t" style={{ top }} />
          ))}

          {NATIVE.map((b) => (
            <MiniEvent
              key={b.title}
              color="blue"
              title={b.title}
              className="absolute"
              style={colStyle(b)}
            />
          ))}

          {MIRROR_SETS.map((set, i) =>
            set.map((b) => (
              <MiniEvent
                key={b.title}
                color={mirroredColors[i] ?? "violet"}
                title={b.title}
                data-visible={i < mirroredColors.length ? "" : undefined}
                className={cn("absolute", POP)}
                style={colStyle(b)}
              />
            )),
          )}

          <div
            className={cn("absolute", POP)}
            data-visible={ghostColor ? "" : undefined}
            style={colStyle(GHOST)}
          >
            <div className="absolute inset-0 rounded-md border border-dashed border-muted-foreground/40" />
            {ghostColor && (
              <MiniEvent color={ghostColor} title="New event" className="absolute inset-0" />
            )}
          </div>

          <div
            className={cn(
              "absolute inset-x-0 top-[52%] opacity-0 motion-safe:transition-opacity motion-safe:duration-500 data-visible:opacity-100",
            )}
            data-visible={showNow ? "" : undefined}
          >
            <div className="h-px bg-red-500" />
            <div className="absolute -top-[3px] left-0 size-1.5 rounded-full bg-red-500" />
          </div>

          <div
            className={cn(
              "absolute inset-0 flex flex-col gap-2 bg-card p-5 opacity-0 motion-safe:transition-opacity motion-safe:duration-300",
              showNotes ? "opacity-100" : "pointer-events-none",
            )}
          >
            <p className="text-xs font-medium text-muted-foreground">
              Imported notes
            </p>
            {notes.slice(0, 6).map((title) => (
              <div
                key={title}
                className="flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2"
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate text-sm font-medium">{title}</span>
              </div>
            ))}
            <p className="mt-auto text-sm text-muted-foreground">
              They&apos;ll attach to meetings as your calendar fills in.
            </p>
          </div>
        </div>
      </div>

      <p className="text-center text-sm text-muted-foreground motion-safe:transition-opacity">
        {caption}
      </p>
    </div>
  );
}
