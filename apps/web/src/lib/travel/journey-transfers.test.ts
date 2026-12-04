import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@tlc/integrations", () => ({ googlePlacesKey: () => "test-key" }));
import { loadTransferRoadTravel } from "./journey-transfers";
afterEach(() => vi.unstubAllGlobals());
describe("road transfer checks", () => {
  it("uses a live route duration to distinguish a long travel day", async () => {
    const http = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ routes: [{ duration: "30600s" }] })),
      );
    vi.stubGlobal("fetch", http);
    expect(
      await loadTransferRoadTravel(
        { name: "Test A", country: "India" },
        { name: "Test B", country: "India" },
      ),
    ).toBe("long");
    const [, request] = http.mock.calls[0];
    expect(request.headers["X-Goog-FieldMask"]).toBe("routes.duration");
    expect(JSON.parse(request.body).travelMode).toBe("DRIVE");
  });
  it("does not invent a journey duration after an API denial", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response("API not enabled", { status: 403 })),
    );
    expect(
      await loadTransferRoadTravel(
        { name: "Test C", country: "India" },
        { name: "Test D", country: "India" },
      ),
    ).toBe("unknown");
  });
  it("does not assume a road transfer between different countries", async () => {
    const http = vi.fn();
    vi.stubGlobal("fetch", http);
    expect(
      await loadTransferRoadTravel(
        { name: "Singapore", country: "Singapore" },
        { name: "Bali", country: "Indonesia" },
      ),
    ).toBe("unknown");
    expect(http).not.toHaveBeenCalled();
  });
});
