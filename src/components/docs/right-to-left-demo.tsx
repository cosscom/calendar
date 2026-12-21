"use client";

import { useState } from "react";
import type { KloqView } from "@kloq/kloq";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Dot, Live, LiveFrame, StatusBar, StatusText } from "./ui/live-frame";
import { LiveKloq } from "./ui/live-kloq";

type Direction = "ltr" | "rtl";

/** The same calendar in a left-to-right and a right-to-left page, switched live. */
export function RightToLeftDemo() {
  const [dir, setDir] = useState<Direction>("rtl");
  const [view, setView] = useState<KloqView>("week");
  const rtl = dir === "rtl";
  return (
    <LiveFrame data-doc-demo data-rtl-demo>
      <StatusBar>
        <StatusText>
          <Live />
          <Dot />
          <span>{rtl ? '<div dir="rtl"> · locale="he-IL"' : "no props"}</span>
        </StatusText>
        <div className="flex items-center py-1">
          <SegmentedControl
            size="sm"
            aria-label="Direction"
            value={dir}
            onValueChange={(next) => setDir(next as Direction)}
          >
            <SegmentedControlItem value="ltr">Left to right</SegmentedControlItem>
            <SegmentedControlItem value="rtl">Right to left</SegmentedControlItem>
          </SegmentedControl>
        </div>
      </StatusBar>
      {/* keyed: the calendar reads its direction when it mounts */}
      <div key={dir} dir={dir} className="h-120 bg-background">
        <LiveKloq
          toolbar
          persistence={false}
          designMode={false}
          view={view}
          onViewChange={setView}
          responsive={{ mediumBreakpoint: 0 }}
          locale={rtl ? "he-IL" : undefined}
        />
      </div>
    </LiveFrame>
  );
}
