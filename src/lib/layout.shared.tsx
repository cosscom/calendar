import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

// the shell draws its own top bar, and kloq owns light/dark (see THEME_RESTORE_SCRIPT)
export function baseOptions(): BaseLayoutProps {
  return {
    nav: { enabled: false },
    themeSwitch: { enabled: false },
  };
}
