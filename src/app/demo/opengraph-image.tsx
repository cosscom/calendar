import { siteLabel } from "@/lib/site";
import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq live demo — drag something, it's real";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "Drag something. It's live.",
    eyebrow: siteLabel("/demo"),
    event: {
      label: "The live demo",
      detail: "no account · nothing leaves your browser",
      color: "violet",
    },
  });
}
