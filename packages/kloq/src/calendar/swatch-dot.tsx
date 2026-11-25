import type { EventColor } from "../lib/calendar-types";
import { EVENT_COLORS } from "../lib/event-palette";

/** The dot inside a 24px swatch target; `on` draws the selection ring. */
export function SwatchDot({
  color,
  on,
  surface = "card",
}: {
  color: EventColor;
  on?: boolean;
  surface?: "card" | "popover";
}) {
  return (
    <span
      aria-hidden
      className={
        "size-3.5 rounded-full transition-[scale,box-shadow] duration-(--overlay-enter) group-hover/swatch:scale-110 motion-reduce:transition-none" +
        (on
          ? ` ring-2 ring-ring/40 ring-offset-2 ${surface === "card" ? "ring-offset-card" : "ring-offset-popover"}`
          : "")
      }
      style={{ backgroundColor: EVENT_COLORS[color].solid }}
    />
  );
}
