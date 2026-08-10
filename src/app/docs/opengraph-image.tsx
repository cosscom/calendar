import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "kloq docs — the component manual";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({
    title: "The component manual.",
    eyebrow: "kloq.dev/docs",
    event: {
      label: "npx shadcn add @kloq/kloq",
      detail: "takes about 30 seconds",
      color: "blue",
    },
  });
}
