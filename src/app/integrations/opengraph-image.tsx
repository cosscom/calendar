import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq integrations — your tools, on the invite list";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "Your tools, on the invite list.",
    eyebrow: "kloq.dev/integrations",
    event: {
      label: "Google · Cal.com · Zoom · Outlook",
      detail: "RSVPs pending · replies land here first",
      color: "amber",
    },
  });
}
