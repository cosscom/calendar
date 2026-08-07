import { describe, expect, it } from "vitest";

import {
  FREE_MAX_CONNECTIONS,
  PRO_MAX_CONNECTIONS,
  type Plan,
  entitlementsFor,
} from "./entitlements";

const PAID: Plan[] = ["monthly", "annual", "lifetime"];

describe("entitlementsFor", () => {
  it("free gets one connection and no contacts", () => {
    expect(entitlementsFor("free", null)).toEqual({
      maxConnections: FREE_MAX_CONNECTIONS,
      contacts: false,
    });
  });

  it.each(PAID)("%s gets the pro cap and contacts", (plan) => {
    expect(entitlementsFor(plan, null)).toEqual({
      maxConnections: PRO_MAX_CONNECTIONS,
      contacts: true,
    });
  });

  it("a floor above the free cap wins for free", () => {
    expect(entitlementsFor("free", 3).maxConnections).toBe(3);
  });

  it("a floor below the free cap changes nothing", () => {
    expect(entitlementsFor("free", 0).maxConnections).toBe(
      FREE_MAX_CONNECTIONS,
    );
    expect(entitlementsFor("free", 1).maxConnections).toBe(
      FREE_MAX_CONNECTIONS,
    );
  });

  it.each(PAID)("a floor below the pro cap changes nothing for %s", (plan) => {
    expect(entitlementsFor(plan, 3).maxConnections).toBe(PRO_MAX_CONNECTIONS);
  });

  it.each(PAID)("a floor above the pro cap wins for %s", (plan) => {
    expect(entitlementsFor(plan, 12).maxConnections).toBe(12);
  });

  it("the floor never grants contacts", () => {
    expect(entitlementsFor("free", 12).contacts).toBe(false);
  });

  it("null and zero floors are equivalent", () => {
    expect(entitlementsFor("free", null)).toEqual(entitlementsFor("free", 0));
    expect(entitlementsFor("monthly", null)).toEqual(
      entitlementsFor("monthly", 0),
    );
  });
});
