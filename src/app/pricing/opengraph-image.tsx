import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";
import { PRICE } from "@/components/landing/tiers";

export const alt = "kloq pricing — free on npm, or license the source";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "Free on npm. Or license the source.",
    eyebrow: "kloq.dev/pricing",
    event: {
      label: "Source license",
      detail: `${PRICE.currency}${PRICE.amount} ${PRICE.cadence} · ${PRICE.scope} · the whole calendar in your repo`,
      color: "amber",
    },
  });
}
