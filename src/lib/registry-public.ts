import { abs } from "@/lib/site";

/** Keep the shadcn placeholder literal; URL() would encode its braces. */
export const registryUrlTemplate = () => `${abs("/r/")}{name}.json`;

export const registryConfigJson = () =>
  JSON.stringify({ registries: { "@kloq": registryUrlTemplate() } }, null, 2);

export const registryIndexUrl = () => abs("/r/registry.json");
