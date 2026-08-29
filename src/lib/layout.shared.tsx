import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { KloqWordmark } from "@/components/kloq-wordmark";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <KloqWordmark className="h-4.5" />,
      url: "/",
    },
    // the sidebar already lists Installation; a second link would be a second active entry
    links: [{ text: "Demo", url: "/demo" }],
    githubUrl: "https://github.com/sean-brydon/chrono",
    // kloq owns light/dark (see THEME_RESTORE_SCRIPT); the docs follow it
    themeSwitch: { enabled: false },
  };
}
