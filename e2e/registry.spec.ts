import { expect, test } from "@playwright/test";

test("the source registry is public and ships the MIT license", async ({ request }) => {
  const indexResponse = await request.get("/r/registry.json");
  expect(indexResponse.status()).toBe(200);
  const index = (await indexResponse.json()) as { items: { name: string }[] };
  expect(index.items.some((item) => item.name === "kloq")).toBe(true);

  const itemResponse = await request.get("/r/kloq.json");
  expect(itemResponse.status()).toBe(200);
  const item = (await itemResponse.json()) as { files: { path: string; content: string }[] };
  const license = item.files.find((file) => file.path === "components/kloq/LICENSE");
  expect(license?.content).toContain("MIT License");
  expect(license?.content).not.toContain("paid");
});

test("retired waitlist and purchase routes are unavailable", async ({ request }) => {
  for (const path of ["/waitlist", "/pricing", "/api/waitlist", "/api/checkout", "/registry/token"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
  }
});
