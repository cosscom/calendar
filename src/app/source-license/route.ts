import { readFileSync } from "node:fs";
import { join } from "node:path";

export const dynamic = "force-static";

const licence = readFileSync(
  join(process.cwd(), "KLOQ-SOURCE-LICENSE.md"),
  "utf8",
);

export function GET() {
  return new Response(licence, {
    headers: {
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
      "Content-Type": "text/markdown; charset=utf-8",
    },
  });
}
