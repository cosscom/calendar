"use client";

import { useEffect, useState } from "react";
import { Kloq } from "@kloq/kloq";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Bar } from "../parts";
import { almanac } from "./almanac";
import type { Skin } from "./contract";
import { skinEvents } from "./data";
import { poster } from "./poster";
import { transit } from "./transit";
import "./skins.css";

// module-level: each skin's `components` object keeps its identity between renders
const SKINS: Skin[] = [poster, almanac, transit];
const STOCK = "stock";
const FONT_VARIABLES = ["--font-poster", "--font-almanac", "--font-geist-sans"];

export default function SwapComponentsExample() {
  const [events] = useState(() => skinEvents(new Date()));
  const [skinId, setSkinId] = useState(poster.id);
  const skin = SKINS.find((s) => s.id === skinId);

  // a face is fetched the first time something is drawn in it; ask for all three now, so a skin
  // never appears in a fallback face and then changes under the reader
  useEffect(() => {
    const page = getComputedStyle(document.documentElement);
    for (const variable of FONT_VARIABLES) {
      const family = page.getPropertyValue(variable).trim();
      // a face that will not load is not this example's problem: the skin falls back by itself
      if (family) document.fonts.load(`1em ${family}`).catch(() => {});
    }
  }, []);

  return (
    <div className="@container flex flex-col">
      <Bar>
        <SegmentedControl size="sm" aria-label="Skin" value={skinId} onValueChange={(next) => setSkinId(String(next))}>
          {SKINS.map((s) => (
            <SegmentedControlItem key={s.id} value={s.id}>
              {s.label}
            </SegmentedControlItem>
          ))}
          <SegmentedControlItem value={STOCK}>Stock</SegmentedControlItem>
        </SegmentedControl>
      </Bar>

      <div className="h-136">
        {/* same events, same engine: a skin is a theme block of its own and four components */}
        <Kloq
          view={3}
          theme={skin?.id}
          scheme={skin?.scheme}
          hour12={skin?.hour12}
          components={skin?.components}
          defaultEvents={events}
          workingHours={false}
          persistence={false}
          designMode={false}
          storage={false}
        />
      </div>
    </div>
  );
}
