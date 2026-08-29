import type { Metadata } from "next";
import { DemoCalendar } from "@/demo/demo-calendar";
import { parseStress } from "@/demo/stress";

export const metadata: Metadata = {
  title: "kloq — live demo",
  description:
    "The full kloq calendar, backed by localStorage. Drag things around; nothing leaves your browser.",
};

/**
 * `?events=50000` seeds a stress store; add `&paged=1` to serve it through
 * onRangeChange a page at a time, `&pad=14` to widen each fetch by N days.
 */
export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <DemoCalendar stress={parseStress(await searchParams)} />;
}
