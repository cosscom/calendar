import type { Metadata } from "next";
import { DemoCalendar } from "@/demo/demo-calendar";
import { parseStress } from "@/demo/stress";
import { abs, canonical } from "@/lib/site";

const TITLE = "Live demo — a React calendar you can drag";
const DESCRIPTION =
  "The full kloq calendar, backed by localStorage. Drag to create, move and resize events; press ⌥D for design mode. Nothing leaves your browser.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: canonical("/demo"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/demo") },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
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
