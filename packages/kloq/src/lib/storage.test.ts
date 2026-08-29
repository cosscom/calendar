import { afterEach, describe, expect, it } from "vitest";
import {
  configureStorage,
  eventsStorageKey,
  storageEnabled,
  storageKey,
  storagePrefix,
} from "./storage";

afterEach(() => configureStorage(undefined));

describe("configureStorage", () => {
  it("defaults to the kloq prefix, enabled", () => {
    expect(storagePrefix()).toBe("kloq");
    expect(storageKey("theme")).toBe("kloq-theme");
    expect(eventsStorageKey()).toBe("kloq:events:v2");
  });

  it("a string is a prefix", () => {
    configureStorage("acme-u42");
    expect(storageKey("density")).toBe("acme-u42-density");
    expect(eventsStorageKey()).toBe("acme-u42:events:v2");
  });

  it("false disables every key", () => {
    configureStorage(false);
    expect(storageEnabled()).toBe(false);
  });

  it("an object sets both, and undefined restores the defaults", () => {
    configureStorage({ prefix: "x", enabled: false });
    expect(storagePrefix()).toBe("x");
    expect(storageEnabled()).toBe(false);
    configureStorage(undefined);
    expect(storagePrefix()).toBe("kloq");
  });
});
