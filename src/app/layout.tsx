import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { THEME_RESTORE_SCRIPT } from "kloq/themes";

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

export const metadata: Metadata = {
  metadataBase: new URL("https://kloq.dev"),
  title: "kloq — a calendar obsessed with micro-perfection",
  description:
    "Hand-tuned drag physics, a design mode that annotates its own craft, and a command palette that reaches everything. One React component, installed as source you own.",
  applicationName: "kloq",
};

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
