import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { allowedPushEndpoint, pushSubscriptionSchema, subscriptionId } from "./web-push";
describe("browser push boundary", () => {
  it("accepts supported browser push services and blocks arbitrary/private endpoints", () => {
    for (const url of ["https://fcm.googleapis.com/fcm/send/opaque", "https://updates.push.services.mozilla.com/wpush/v2/opaque", "https://web.push.apple.com/opaque"]) expect(allowedPushEndpoint(url)).toBe(true);
    for (const url of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://example.com/x", "https://fcm.googleapis.com.evil.test/x", "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com:8080/x"]) expect(allowedPushEndpoint(url)).toBe(false);
  });
  it("requires opaque device encryption keys and uses one binding per device endpoint", () => {
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/opaque", keys: { p256dh: "A".repeat(87), auth: "B".repeat(22) } }).success).toBe(true);
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://example.com", keys: {} }).success).toBe(false);
    expect(subscriptionId("https://fcm.googleapis.com/fcm/send/device")).toHaveLength(64);
  });
});
