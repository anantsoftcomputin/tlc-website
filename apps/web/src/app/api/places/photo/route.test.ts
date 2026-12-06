import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  key: vi.fn(() => "test-key"),
  limit: vi.fn(async () => ({ allowed: true, retryAfter: 0 })),
}));
vi.mock("@tlc/integrations", () => ({ googlePlacesKey: mocks.key }));
vi.mock("@/lib/security/public-request", () => ({
  consumePublicRateLimit: mocks.limit,
}));
import { GET } from "./route";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            photoUri: "https://lh3.googleusercontent.com/photo",
          }),
          { status: 200 },
        ),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());
describe("transient place photos", () => {
  it("keeps itinerary-image traffic separate from existing hotel-image quotas", async () => {
    const params = "?name=places/test-place/photos/test-photo";
    expect(
      (await GET(new Request(`https://tlc.test/api/places/photo${params}`)))
        .status,
    ).toBe(302);
    expect(mocks.limit).toHaveBeenLastCalledWith(
      "journey-photo:unknown",
      120,
      600000,
    );
    await GET(new Request(`https://tlc.test/api/hotels/photo${params}`));
    expect(mocks.limit).toHaveBeenLastCalledWith(
      "hotel-photo:unknown",
      60,
      600000,
    );
  });
  it("rejects arbitrary sources and prevents redirecting to an unrelated host", async () => {
    expect(
      (
        await GET(
          new Request(
            "https://tlc.test/api/places/photo?name=https://evil.test",
          ),
        )
      ).status,
    ).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ photoUri: "https://evil.test/photo" }), {
        status: 200,
      }),
    );
    expect(
      (
        await GET(
          new Request(
            "https://tlc.test/api/places/photo?name=places/test/photos/photo",
          ),
        )
      ).status,
    ).toBe(404);
  });
  it("keeps photo redirects private and uncached", async () => {
    const response = await GET(
      new Request(
        "https://tlc.test/api/places/photo?name=places/test/photos/photo",
      ),
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
