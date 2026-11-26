import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "packages/kloq/dist/**",
    "screenshots/**",
    "video/**",
    "next-env.d.ts",
  ]),
  // The calendar's pointer engine deliberately writes to refs and DOM nodes
  // during gestures. React Compiler is not enabled for this package; its
  // static mutation/memo checks cannot model that imperative interaction loop.
  {
    files: ["packages/kloq/src/calendar/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      "react-hooks/use-memo": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
  // `const { secret: _drop, ...rest } = value` is how this code omits a field. The name left
  // behind is never read, and that is the point.
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }],
    },
  },
  // Storage is read after hydration so the server and first client render
  // agree. The follow-up state update is intentional in these demo shells.
  {
    files: ["src/demo/demo-calendar.tsx", "src/demo/onboarding.tsx"],
    rules: { "react-hooks/set-state-in-effect": "off" },
  },
]);

export default eslintConfig;
