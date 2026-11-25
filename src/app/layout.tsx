import type { Metadata } from "next";
import { Archivo, Geist, Geist_Mono, Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { THEME_RESTORE_SCRIPT } from "@kloq/kloq/themes";
import { SITE_URL } from "@/lib/site";
import { ThemeScript } from "@/components/site/theme-script";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

/* only the "geist" calendar theme uses it, so it loads on demand */
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], preload: false });

const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

/* only the skins of the "Swap the components" example use these, so they load on demand */
const almanac = Source_Serif_4({ variable: "--font-almanac", subsets: ["latin"], preload: false });
const poster = Archivo({ variable: "--font-poster", subsets: ["latin"], preload: false });

const TITLE = "kloq — a React calendar obsessed with micro-perfection";
const DESCRIPTION =
  "Hand-tuned drag physics, a design mode that annotates its own craft, and a command palette that reaches everything. One React component.";

/* static on purpose: reading the flag here would make every route render per request */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s · kloq" },
  description: DESCRIPTION,
  applicationName: "kloq",
  openGraph: {
    type: "website",
    siteName: "kloq",
    locale: "en_US",
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full font-sans antialiased [--font-heading:var(--font-sans)]",
        inter.variable,
        geistSans.variable,
        geistMono.variable,
        almanac.variable,
        poster.variable,
      )}
    >
      <head>
        <ThemeScript code={THEME_RESTORE_SCRIPT} />
      </head>
      <body data-kloq-root className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
