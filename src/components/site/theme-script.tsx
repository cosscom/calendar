"use client";

/** Blocking inline script: executable in the server HTML, inert when React creates it on the client. */
export function ThemeScript({ code }: { code: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: code }}
    />
  );
}
