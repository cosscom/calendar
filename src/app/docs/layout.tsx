import type { Metadata } from "next";
import { source } from "@/lib/source";
import { DocsShell } from "@/components/docs/shell/docs-shell";
import { EARLY_SEARCH_SCRIPT } from "@/components/docs/shell/early-search-script";
import "./docs.css";

/**
 * Docs pages carry their own title template: a bare page title ("Theming") says
 * nothing to a searcher who has never heard of kloq, and the root's "· kloq"
 * suffix says only slightly more.
 */
export const metadata: Metadata = {
  title: { template: "%s — kloq React calendar", default: "kloq React calendar docs" },
};

// the search provider lives in DocsShell, scoped to /docs so ⌘K never reaches the demo or landing page
export default function Layout({ children }: LayoutProps<"/docs">) {
  return (
    <>
      {/* wrapped in a div, not a <script> element: React logs an error for script elements it
          renders on the client, while the HTML parser still runs this one on a full load */}
      <div hidden dangerouslySetInnerHTML={{ __html: `<script>${EARLY_SEARCH_SCRIPT}</script>` }} />
      <DocsShell tree={source.getPageTree()}>{children}</DocsShell>
    </>
  );
}
