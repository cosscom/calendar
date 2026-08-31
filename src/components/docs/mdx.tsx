import { cloneElement, isValidElement, type ComponentProps, type ReactElement } from "react";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { CodeBlock, type CodeBlockProps } from "./ui/code-block";
import { Code } from "./ui/inline-code";
import { Callout } from "./ui/callout";
import { Card, Cards } from "./ui/card";
import { Step, Steps } from "./ui/steps";
import { Tab, Tabs } from "./ui/tabs";
import { TypeTable } from "./ui/type-table";
import { Table } from "./ui/table";
import { Heading } from "./ui/heading";
import { ConstraintsDemo } from "./constraints-demo";
import { QuickAddInputDemo } from "./quick-add-input-demo";
import { DocDemo } from "./doc-demo";
import { Playground } from "./playground";
import { PropsReference } from "./props-reference";
import { Example } from "./example";
import { ExampleGallery } from "./example-gallery";
import { DocsHome } from "./home/docs-home";

/** shiki's `<code>` inside a fenced block also passes through the `code` map; mark it so it isn't drawn as an inline chip */
function Pre({ children, ...props }: ComponentProps<"pre">) {
  const code =
    isValidElement(children) && children.type === Code
      ? cloneElement(children as ReactElement<{ block?: boolean }>, { block: true })
      : children;
  return <CodeBlock {...(props as CodeBlockProps)}>{code}</CodeBlock>;
}

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    pre: Pre,
    code: Code,
    kbd: (props: ComponentProps<"kbd">) => <Kbd {...props} className={cn("docs-kbd", props.className)} />,
    h1: (props: ComponentProps<"h1">) => <Heading as="h1" {...props} />,
    h2: (props: ComponentProps<"h2">) => <Heading as="h2" {...props} />,
    h3: (props: ComponentProps<"h3">) => <Heading as="h3" {...props} />,
    h4: (props: ComponentProps<"h4">) => <Heading as="h4" {...props} />,
    h5: (props: ComponentProps<"h5">) => <Heading as="h5" {...props} />,
    h6: (props: ComponentProps<"h6">) => <Heading as="h6" {...props} />,
    table: Table,
    Callout,
    Cards,
    Card,
    TypeTable,
    Tabs,
    Tab,
    Steps,
    Step,
    ConstraintsDemo,
    QuickAddInputDemo,
    DocDemo,
    Playground,
    PropsReference,
    Example,
    ExampleGallery,
    DocsHome,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
