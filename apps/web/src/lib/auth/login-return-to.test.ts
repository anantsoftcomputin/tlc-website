import { describe, expect, it } from "vitest";
import { loginReturnTo } from "./login-return-to";

describe("login return destination", () => {
  it("returns to the itinerary quote and preserves the trip", () => {
    expect(loginReturnTo("/plan-my-trip?plan=trip_123-abc&view=quote")).toBe(
      "/plan-my-trip?plan=trip_123-abc&view=quote",
    );
    expect(loginReturnTo("/plan-my-trip?view=quote")).toBe(
      "/plan-my-trip?view=quote",
    );
  });
  it("returns to personal trip planning after sign-in", () => {
    expect(loginReturnTo("/plan-my-trip?view=itinerary")).toBe(
      "/plan-my-trip?view=itinerary",
    );
    expect(loginReturnTo("/plan-my-trip?plan=trip_123&view=itinerary")).toBe(
      "/plan-my-trip?plan=trip_123&view=itinerary",
    );
    expect(loginReturnTo("/plan-my-trip")).toBe("/plan-my-trip");
    expect(loginReturnTo("/client/messages")).toBe("/client/messages");
  });
  it("preserves supported account connection handoffs", () => {
    for (const service of ["travel", "whatsapp"]) {
      const path = `/connect-${service}?token=${"a".repeat(64)}`;
      expect(loginReturnTo(path)).toBe(path);
    }
  });
  it("rejects external destinations and unsupported parameters", () => {
    for (const path of [
      undefined,
      "https://example.com",
      "//example.com",
      "/admin",
      "/plan-my-trip?plan=x&view=quote&next=//example.com",
      "/plan-my-trip?plan=../admin&view=quote",
    ]) {
      expect(loginReturnTo(path)).toBeUndefined();
    }
  });
});
