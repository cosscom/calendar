import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { THEME_RESTORE_SCRIPT } from "kloq/themes";
import { SITE_URL } from "@/lib/site";
import { sourceCta } from "@/flags";

const interHeading = Inter({subsets:['latin'],variable:'--font-heading'});

const inter = Inter({subsets:['latin'],variable:'--font-sans'});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const TITLE = "kloq — a React calendar obsessed with micro-perfection";
const DESCRIPTION = (tail: string) =>
  `Hand-tuned drag physics, a design mode that annotates its own craft, and a command palette that reaches everything. One React component, ${tail}.`;

export async function generateMetadata(): Promise<Metadata> {
  const description = DESCRIPTION((await sourceCta()).siteDescription);
  return {
  // www, not the apex: the apex 308s here, and a redirecting canonical or OG URL
  // is a wasted hop for every crawler and unfurler that follows it
  metadataBase: new URL(SITE_URL),
  // brand last: "kloq" is worth nothing in a title until people search for it,
  // and the first words are the ones that get weighted and shown
  title: { default: TITLE, template: "%s · kloq" },
  description,
  applicationName: "kloq",
  // pages set their own `alternates.canonical` and `openGraph.url` — inheriting
  // either here would point every page at the same URL
  openGraph: {
    type: "website",
    siteName: "kloq",
    locale: "en_US",
    title: TITLE,
    description,
  },
  twitter: { card: "summary_large_image", title: TITLE, description },
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // the restore script below adds `dark` to this className before
      // hydration — expected divergence, not a bug
      suppressHydrationWarning
      className={cn("h-full", "antialiased", geistSans.variable, geistMono.variable, "font-sans", inter.variable, interHeading.variable)}
    >
      <head>
        {/*
          Pre-paint theme restore — no flash of the default theme.

          It lives in <head>, not <body>: it has to run before the first
          paint, and React 19 warns about <script> rendered inside a
          component tree (those never execute on a client render). In <head>
          it is a blocking inline script in the SSR HTML, which is exactly
          what a theme restore needs to be.
        */}
        <script dangerouslySetInnerHTML={{ __html: THEME_RESTORE_SCRIPT }} />
      </head>
      <body data-kloq-root className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
