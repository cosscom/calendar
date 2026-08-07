import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq pricing — free, on repeat";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "Free, on repeat.",
    eyebrow: "kloq.dev/pricing",
    event: {
      label: "Renewal — $0.00",
      detail: "repeats monthly · forever",
      color: "emerald",
    },
  });
}
