import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq waitlist — kloq is coming soon";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "kloq is coming soon. Get on the calendar.",
    eyebrow: "kloq.dev/waitlist",
    event: { label: "Your copy lands", detail: "on npm or as files in your repo · one email when it's your turn", color: "emerald" },
  });
}
