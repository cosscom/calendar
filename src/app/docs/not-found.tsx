import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { NotFoundContent } from "@/components/site/not-found-content";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main id="nd-page" className="flex flex-col [grid-area:main]">
      <NotFoundContent
        actions={
          <>
            <Button render={<Link href="/docs" />}>Docs home</Button>
            <Button variant="outline" render={<Link href="/docs/quick-start" />}>
              Quick start
            </Button>
          </>
        }
      />
    </main>
  );
}
