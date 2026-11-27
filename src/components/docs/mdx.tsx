import { cloneElement, isValidElement, type ComponentProps, type ComponentType, type ReactElement } from "react";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { TEXT_LINK } from "@/components/site/text-link";
import { CodeBlock, type CodeBlockProps } from "./ui/code-block";
import { Code } from "./ui/inline-code";
import { Callout } from "./ui/callout";
import { TypeTable } from "./ui/type-table";
import { tableComponents } from "./ui/table";
import { Heading } from "./ui/heading";
import { ConstraintsDemo, QuickAddInputDemo } from "./ui/demos";
import { DocDemo } from "./doc-demo";
import { TranslationsDemo } from "./translations-demo";
import { MessageCount, MessageKeys } from "./message-keys";
import { Playground } from "./playground";
import { PiecePicker } from "./piece-picker";
import { snippetPalette } from "./ui/snippet-palette";
import { PropsReference } from "./props-reference";
import { Example } from "./example";
import { ExampleGallery } from "./example-gallery";
import { DocsHome } from "./home/docs-home";
import { RegistryConfig, RegistryIndexUrl } from "./registry-urls";

/** shiki's `<code>` inside a fenced block also passes through the `code` map; mark it so it isn't drawn as an inline chip */
function Pre({ children, ...props }: ComponentProps<"pre">) {
  const code =
    isValidElement(children) && children.type === Code
      ? cloneElement(children as ReactElement<{ block?: boolean }>, { block: true })
      : children;
  return <CodeBlock {...(props as CodeBlockProps)}>{code}</CodeBlock>;
}

async function PiecePickerEntry() {
  return <PiecePicker palette={await snippetPalette()} />;
}

async function PlaygroundEntry(props: Omit<ComponentProps<typeof Playground>, "palette">) {
  return <Playground {...props} palette={await snippetPalette()} />;
}

export function getMDXComponents({ a = defaultMdxComponents.a, ...components }: MDXComponents = {}) {
  const Anchor = a as ComponentType<ComponentProps<"a">>;
  return {
    ...defaultMdxComponents,
    /* `not-prose` on the element keeps the typography plugin's link rule off it; the recipe is the site's */
    a: (props: ComponentProps<"a">) => <Anchor {...props} className={cn("not-prose", TEXT_LINK, props.className)} />,
    ...tableComponents,
    pre: Pre,
    code: Code,
    h1: (props: ComponentProps<"h1">) => <Heading as="h1" {...props} />,
    h2: (props: ComponentProps<"h2">) => <Heading as="h2" {...props} />,
    h3: (props: ComponentProps<"h3">) => <Heading as="h3" {...props} />,
    h4: (props: ComponentProps<"h4">) => <Heading as="h4" {...props} />,
    h5: (props: ComponentProps<"h5">) => <Heading as="h5" {...props} />,
    h6: (props: ComponentProps<"h6">) => <Heading as="h6" {...props} />,
    /* `not-prose` on the element itself keeps the typography plugin's kbd rule off the primitive */
    Kbd: (props: ComponentProps<typeof Kbd>) => <Kbd {...props} className={cn("not-prose", props.className)} />,
    Callout,
    TypeTable,
    ConstraintsDemo,
    QuickAddInputDemo,
    DocDemo,
    TranslationsDemo,
    MessageKeys,
    MessageCount,
    Playground: PlaygroundEntry,
    PiecePicker: PiecePickerEntry,
    PropsReference,
    Example,
    ExampleGallery,
    DocsHome,
    RegistryConfig,
    RegistryIndexUrl,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
