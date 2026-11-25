import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { choices, groupedChoices, plan, withDependencies, type PickerData } from "./plan.mjs";

const data: PickerData = JSON.parse(readFileSync(new URL("./pieces.json", import.meta.url), "utf8"));
const all = choices(data).map((piece) => piece.name);

describe("plan", () => {
  it("installs the bare core when nothing is chosen", () => {
    const p = plan(data, []);
    expect(p.items).toEqual(["core"]);
    expect(p.installed).toEqual(["core"]);
    expect(p.command).toBe("npx shadcn@latest add https://www.kloq.dev/r/core.json");
    expect(p.component).toContain('import { Kloq } from "@/components/kloq/core";');
    expect(p.component).toContain("return <Kloq />;");
    expect(p.component).not.toContain("plugins");
    expect(p.styles).toBe('@import "../components/kloq/styles/kloq.css";');
  });

  it("names only the chosen pieces and mounts their plugins in mount order", () => {
    const p = plan(data, ["event-panel", "month-view"]);
    expect(p.items).toEqual(["month-view", "event-panel"]);
    expect(p.installed).toEqual(["core", "ui", "parts", "month-view", "event-panel"]);
    expect(p.component).toContain("const plugins = [cossParts, monthView, eventPanel];");
    expect(p.component).toContain('import { monthView } from "@/components/kloq/month";');
    expect(p.component).toContain("<Kloq plugins={plugins} />");
  });

  it("leaves out an item another chosen item already brings in", () => {
    const p = plan(data, ["timeline-view", "context-menus"]);
    expect(p.items).toEqual(["timeline-view"]);
    expect(p.component).toContain("contextMenus");
  });

  it("installs a dependency that is a choice of its own without mounting it", () => {
    const p = plan(data, ["timeline-view"]);
    expect(p.installed).toContain("context-menus");
    expect(p.component).toContain("timelineView");
    expect(p.component).not.toContain("contextMenus");
  });

  it("renders the toolbar as a child and adds the themes stylesheet", () => {
    const p = plan(data, ["toolbar", "themes"]);
    expect(p.component).toContain('import { KloqToolbar } from "@/components/kloq/toolbar";');
    expect(p.component).toContain("      <KloqToolbar />");
    expect(p.styles.split("\n")).toEqual([
      '@import "../components/kloq/styles/kloq.css";',
      '@import "../components/kloq/styles/themes.css";',
    ]);
  });

  it("writes the stylesheet paths from wherever the project's CSS is", () => {
    expect(plan(data, [], { stylesFrom: "./components/kloq" }).styles).toBe(
      '@import "./components/kloq/styles/kloq.css";',
    );
  });

  it("addresses an item by its public URL unless told otherwise", () => {
    const pick = ["month-view", "toolbar"];
    expect(plan(data, pick).command).toBe(
      "npx shadcn@latest add https://www.kloq.dev/r/month-view.json https://www.kloq.dev/r/toolbar.json",
    );
    expect(plan(data, pick, { source: "namespace" }).command).toBe(
      "npx shadcn@latest add @kloq/month-view @kloq/toolbar",
    );
    expect(plan(data, pick, { source: "github" }).command).toBe(
      "npx shadcn@latest add cosscom/calendar/month-view cosscom/calendar/toolbar",
    );
  });

  it("collapses every choice into the one all-in-one item", () => {
    const p = plan(data, all, { source: "namespace" });
    expect(p.items).toEqual(["kloq"]);
    expect(p.command).toBe("npx shadcn@latest add @kloq/kloq");
    expect(p.component).toContain('import { Kloq } from "@/components/kloq";');
    expect(p.component).toContain("<Kloq.Toolbar />");
    expect(p.installed).toEqual(data.pieces.map((piece) => piece.name));
  });

  it("ignores names that are not choices, and follows a custom alias", () => {
    const p = plan(data, ["nope", "ui", "year-view"], { alias: "~/ui" });
    expect(p.chosen).toEqual(["year-view"]);
    expect(p.component).toContain('from "~/ui/kloq/year"');
  });
});

describe("the picker data", () => {
  it("offers every choice under exactly one heading", () => {
    const grouped = groupedChoices(data).flatMap(({ pieces }) => pieces.map((piece) => piece.name));
    expect([...grouped].sort()).toEqual([...all].sort());
  });

  it("closes over dependencies in mount order", () => {
    expect(withDependencies(data, ["command"])).toEqual(["core", "themes", "ui", "parts", "command"]);
  });

  it("names an import path and export that really exist, for every piece that has one", async () => {
    for (const piece of data.pieces) {
      if (!piece.entry) continue;
      const file = ["ts", "tsx", "/index.ts", "/index.tsx"]
        .map((end) => new URL(`../src/${piece.entry}${end.startsWith("/") ? end : `.${end}`}`, import.meta.url))
        .find((url) => existsSync(url));
      expect(file, `${piece.name}: no source file for "${piece.entry}"`).toBeDefined();
      const mod: Record<string, unknown> = await import(/* @vite-ignore */ file!.href);
      if (piece.plugin) expect(mod[piece.plugin], `${piece.name}: ${piece.plugin}`).toMatchObject({ name: expect.any(String) });
      if (piece.child) expect(mod[piece.child], `${piece.name}: ${piece.child}`).toBeTypeOf("function");
    }
    // it loads the whole library, which takes a few seconds when the suite runs in parallel
  }, 30_000);
});
