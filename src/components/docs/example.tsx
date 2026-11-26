import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ComponentProps } from "react";
import { highlight } from "fumadocs-core/highlight";
import { exampleBySlug } from "./examples/registry";
import { ExampleFrame } from "./example-frame";
import { ExamplePreview } from "./example-preview";
import { cn } from "@/lib/utils";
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

// fills the pane the frame sizes for it; the code scrolls inside
const FlushPre = ({ className, ...props }: ComponentProps<"pre">) => (
  <CodeBlock {...(props as CodeBlockProps)} flush className={cn(className, "h-full items-stretch")} />
);

const SHARED = "../parts.tsx";
const DEFAULT_FILES = ["index.tsx", "data.ts"];

async function highlighted(slug: string, file: string) {
  const code = await readExampleFile(slug, file);
  if (code === null) return null;
  const node = await highlight(code, {
    lang: file.endsWith(".css") ? "css" : file.endsWith(".tsx") ? "tsx" : "ts",
    themes: THEMES,
    defaultColor: false,
    components: { pre: FlushPre },
  });
  return { name: path.basename(file), code: node, source: code };
}

export async function Example({ name }: { name: string }) {
  const entry = exampleBySlug(name);
  if (!entry) throw new Error(`Unknown example "${name}" — add it to examples/registry.ts`);
  const own = (await Promise.all((entry.files ?? DEFAULT_FILES).map((file) => highlighted(name, file)))).filter(
    (f) => f !== null,
  );
  // the shared bar / nav file is part of the source a reader copies, so it gets a tab wherever it is imported;
  // an example that lists its own files has chosen its tabs
  const shared =
    !entry.files && own.some((f) => f.source.includes('from "../parts"')) ? await highlighted(name, SHARED) : null;
  const files = [...own, ...(shared ? [shared] : [])].map(({ name: file, code }) => ({ name: file, code }));
  return (
    <ExampleFrame slug={name} title={entry.title} uses={entry.uses} preview={<ExamplePreview name={name} />} files={files} />
  );
}
