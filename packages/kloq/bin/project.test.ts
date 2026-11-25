import { describe, expect, it } from "vitest";
import { DEFAULT_STYLES_FROM, locateStyles, parseJsonc, resolveAlias } from "./project.mjs";

const componentsJson = (css: string, components = "@/components") =>
  JSON.stringify({ tailwind: { css }, aliases: { components } });
const tsconfig = (paths: Record<string, string[]>, baseUrl?: string) =>
  JSON.stringify({ compilerOptions: { ...(baseUrl ? { baseUrl } : {}), paths } });
const nothing = () => false;

describe("parseJsonc", () => {
  it("reads a tsconfig with comments and trailing commas", () => {
    const text = `{
      // a comment
      "compilerOptions": {
        /* another */ "paths": { "@/*": ["./src/*"], },
        "types": ["vite/client"], // trailing
      },
    }`;
    expect(parseJsonc(text)).toEqual({
      compilerOptions: { paths: { "@/*": ["./src/*"] }, types: ["vite/client"] },
    });
  });

  it("leaves comment markers inside strings alone", () => {
    expect(parseJsonc(`{ "url": "https://example.com/*not a comment*/" }`)).toEqual({
      url: "https://example.com/*not a comment*/",
    });
  });

  it("answers null for what is not JSON", () => {
    expect(parseJsonc("{ nope")).toBeNull();
  });
});

describe("resolveAlias", () => {
  it("follows a wildcard path", () => {
    expect(resolveAlias("@/components", JSON.parse(tsconfig({ "@/*": ["./src/*"] })))).toBe("src/components");
    expect(resolveAlias("@/components", JSON.parse(tsconfig({ "@/*": ["./*"] })))).toBe("components");
    expect(resolveAlias("~/components", JSON.parse(tsconfig({ "~/*": ["app/*"] })))).toBe("app/components");
  });

  it("applies baseUrl and exact entries", () => {
    expect(resolveAlias("@/components", JSON.parse(tsconfig({ "@/*": ["*"] }, "src")))).toBe("src/components");
    expect(resolveAlias("@ui", JSON.parse(tsconfig({ "@ui": ["./lib/ui"] })))).toBe("lib/ui");
  });

  it("answers null when no path matches", () => {
    expect(resolveAlias("@/components", JSON.parse(tsconfig({ "#/*": ["./src/*"] })))).toBeNull();
    expect(resolveAlias("@/components", {})).toBeNull();
    expect(resolveAlias("@/components", null)).toBeNull();
  });
});

describe("locateStyles", () => {
  it("finds a Vite project's stylesheet beside its components", () => {
    expect(
      locateStyles({
        componentsJson: componentsJson("src/index.css"),
        // the root tsconfig only has references; the alias is in the app's
        tsconfigs: [JSON.stringify({ files: [], references: [] }), tsconfig({ "@/*": ["./src/*"] }), null],
        exists: nothing,
      }),
    ).toEqual({ css: "src/index.css", from: "./components/kloq", exact: true });
  });

  it("finds a Next.js project's, with and without src/", () => {
    expect(
      locateStyles({ componentsJson: componentsJson("src/app/globals.css"), tsconfigs: [tsconfig({ "@/*": ["./src/*"] })], exists: nothing }),
    ).toEqual({ css: "src/app/globals.css", from: "../components/kloq", exact: true });
    expect(
      locateStyles({ componentsJson: componentsJson("app/globals.css"), tsconfigs: [tsconfig({ "@/*": ["./*"] })], exists: nothing }),
    ).toEqual({ css: "app/globals.css", from: "../components/kloq", exact: true });
  });

  it("goes by where the files landed when there is no alias to follow", () => {
    expect(
      locateStyles({
        componentsJson: componentsJson("styles/app.css"),
        tsconfigs: [null],
        exists: (path) => path === "components/kloq/styles/kloq.css",
      }),
    ).toEqual({ css: "styles/app.css", from: "../components/kloq", exact: true });
  });

  it("falls back to the default layout, and says so, when the project cannot be read", () => {
    expect(locateStyles({ componentsJson: null, tsconfigs: [], exists: nothing })).toEqual({
      css: null,
      from: DEFAULT_STYLES_FROM,
      exact: false,
    });
    expect(locateStyles({ componentsJson: componentsJson("styles/app.css"), tsconfigs: [null], exists: nothing })).toEqual({
      css: "styles/app.css",
      from: DEFAULT_STYLES_FROM,
      exact: false,
    });
  });
});
