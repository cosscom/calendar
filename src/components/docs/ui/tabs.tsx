"use client";

import { createContext, use, useEffect, useId, useMemo, type ReactNode } from "react";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "@/lib/utils";

export function UnderlineTabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return <TabsPrimitive.Root className={cn("flex flex-col", className)} {...props} />;
}

export function UnderlineTabList({ className, children, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List className={cn("relative flex items-stretch gap-0.5", className)} {...props}>
      {children}
      <TabsPrimitive.Indicator className="absolute bottom-0 left-0 h-px w-(--active-tab-width) translate-x-(--active-tab-left) translate-y-px bg-foreground transition-[width,translate] duration-200 ease-out" />
    </TabsPrimitive.List>
  );
}

export function UnderlineTab({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        "inline-flex cursor-pointer items-center whitespace-nowrap rounded-md px-2 py-2 font-mono text-xs text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-active:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function UnderlinePanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return <TabsPrimitive.Panel className={cn("outline-none", className)} {...props} />;
}

const Ctx = createContext<{ items?: string[]; collection: string[] } | null>(null);
const slug = (v: string) => v.toLowerCase().replace(/\s/g, "-");

function useCollectionIndex(collection?: string[]) {
  const key = useId();
  useEffect(
    () => () => {
      const i = collection?.indexOf(key) ?? -1;
      if (i !== -1) collection!.splice(i, 1);
    },
    [key, collection],
  );
  if (!collection) return 0;
  if (!collection.includes(key)) collection.push(key);
  return collection.indexOf(key);
}

export function Tabs({
  items,
  defaultIndex = 0,
  label,
  defaultValue,
  className,
  children,
  ...props
}: Omit<TabsPrimitive.Root.Props, "defaultValue"> & {
  items?: string[];
  defaultIndex?: number;
  label?: ReactNode;
  defaultValue?: string;
}) {
  const collection = useMemo<string[]>(() => [], []);
  const ctx = useMemo(() => ({ items, collection }), [items, collection]);
  return (
    <UnderlineTabs
      defaultValue={defaultValue ?? (items ? slug(items[defaultIndex] ?? items[0]) : undefined)}
      className={cn("my-6 overflow-hidden rounded-xl border bg-card shadow-xs", className)}
      {...props}
    >
      {items && (
        <UnderlineTabList className="border-b px-2">
          {label && <span className="self-center px-2 font-mono text-xs text-muted-foreground">{label}</span>}
          {items.map((item) => (
            <UnderlineTab key={item} value={slug(item)}>
              {item}
            </UnderlineTab>
          ))}
        </UnderlineTabList>
      )}
      <Ctx value={ctx}>{children}</Ctx>
    </UnderlineTabs>
  );
}

export function Tab({ value, className, ...props }: Omit<TabsPrimitive.Panel.Props, "value"> & { value?: string }) {
  const ctx = use(Ctx);
  const index = useCollectionIndex(ctx?.collection);
  const resolved = value ?? ctx?.items?.[index];
  if (!resolved) throw new Error("<Tab> needs a `value`, or a parent <Tabs items={[…]}>");
  return (
    <UnderlinePanel
      keepMounted
      value={slug(resolved)}
      className={cn("docs-tab-panel docs-prose-body p-4 text-[15px] leading-[1.65]", className)}
      {...props}
    />
  );
}
