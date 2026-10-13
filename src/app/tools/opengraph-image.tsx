import { siteLabel } from "@/lib/site";
import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "Free calendar and date tools from kloq";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "Three functions, taken out of the calendar.",
    eyebrow: siteLabel("/tools"),
    event: {
      label: "Free tools",
      detail: "RRULE explainer · spring easing · date parser",
      color: "emerald",
    },
  });
}
