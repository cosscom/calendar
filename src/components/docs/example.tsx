import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ComponentProps } from "react";
import { highlight } from "fumadocs-core/highlight";
import { exampleBySlug } from "./examples/registry";
import { ExampleFrame } from "./example-frame";
import { ExamplePreview } from "./example-preview";
import { CodeBlock, type CodeBlockProps } from "./ui/code-block";

const ROOT = path.join(process.cwd(), "src/components/docs/examples");
const THEMES = { light: "github-light", dark: "github-dark" };

async function readExampleFile(slug: string, file: string) {
  try {
    return await readFile(path.join(ROOT, slug, file), "utf8");
  } catch {
    return null;
  }
}

const FlushPre = (props: ComponentProps<"pre">) => <CodeBlock {...(props as CodeBlockProps)} flush />;

export async function Example({ name }: { name: string }) {
  const entry = exampleBySlug(name);
  if (!entry) throw new Error(`Unknown example "${name}" — add it to examples/registry.ts`);
  const files = (
    await Promise.all(
      ["index.tsx", "data.ts"].map(async (file) => {
        const code = await readExampleFile(name, file);
        if (code === null) return null;
        const node = await highlight(code, {
          lang: file.endsWith(".tsx") ? "tsx" : "ts",
          themes: THEMES,
          defaultColor: false,
          components: { pre: FlushPre },
        });
        return { name: file, code: node };
      }),
    )
  ).filter((f) => f !== null);
  return (
    <ExampleFrame slug={name} title={entry.title} uses={entry.uses} preview={<ExamplePreview name={name} />} files={files} />
  );
}
