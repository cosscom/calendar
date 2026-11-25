import { expect, test } from "@playwright/test";

test("the source registry is public and ships the MIT license", async ({ request }) => {
  const indexResponse = await request.get("/r/registry.json");
  expect(indexResponse.status()).toBe(200);
  const index = (await indexResponse.json()) as { items: { name: string }[] };
  expect(index.items.some((item) => item.name === "kloq")).toBe(true);

  // `kloq` is every piece wired together; the license ships with the piece they all depend on
  const itemResponse = await request.get("/r/kloq.json");
  expect(itemResponse.status()).toBe(200);
  const item = (await itemResponse.json()) as { registryDependencies: string[] };
  const coreUrl = item.registryDependencies.find((url) => url.endsWith("/r/core.json"));
  expect(coreUrl).toBeDefined();

  const coreResponse = await request.get("/r/core.json");
  expect(coreResponse.status()).toBe(200);
  const core = (await coreResponse.json()) as { files: { path: string; content: string }[] };
  const license = core.files.find((file) => file.path === "components/kloq/LICENSE");
  expect(license?.content).toContain("MIT License");
  expect(license?.content).not.toContain("paid");
});

test("retired waitlist and purchase routes are unavailable", async ({ request }) => {
  for (const path of ["/waitlist", "/pricing", "/api/waitlist", "/api/checkout", "/registry/token"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
  }
});
