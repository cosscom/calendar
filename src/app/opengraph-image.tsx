import { siteLabel } from "@/lib/site";
import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq — a calendar obsessed with micro-perfection";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "A calendar obsessed with micro-perfection.",
    eyebrow: siteLabel("/"),
    event: {
      label: "Try kloq",
      detail: "4:04 PM — 4:34 PM · accepted by you",
      color: "emerald",
    },
  });
}
