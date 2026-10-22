import type { Metadata } from "next";
import { ZeroCalendar } from "@/demo/zero-calendar";
import { abs, canonical } from "@/lib/site";

const TITLE = "Live demo on Zero — a synced React calendar";
const DESCRIPTION =
  "The full kloq calendar backed by Zero, Rocicorp's sync engine: reads off a local replica, writes pushed to Postgres, every tab live.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: false },
  alternates: canonical("/demo/zero"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/demo/zero") },
};

/** Needs `npm run zero` (zero-cache) and Postgres — see ZERO.md. */
export default function ZeroDemoPage() {
  return <ZeroCalendar />;
}
