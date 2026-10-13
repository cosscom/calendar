import { siteLabel } from "@/lib/site";
import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq compared — FullCalendar, react-big-calendar and Schedule-X";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "We left the losses in.",
    eyebrow: siteLabel("/compare"),
    event: {
      label: "Three honest comparisons",
      detail: "FullCalendar · react-big-calendar · Schedule-X",
      color: "sky",
    },
  });
}
