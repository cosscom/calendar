import { siteLabel } from "@/lib/site";
import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";
import { toolBySlug } from "@/lib/tools";

const tool = toolBySlug("spring-easing")!;

export const alt = tool.name;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: tool.name,
    eyebrow: siteLabel(`/tools/${tool.slug}`),
    event: { label: "Free tool", detail: tool.detail, color: tool.color },
  });
}
