import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { modelConfiguration, generateModelResponse } from "./journey-model";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("separate itinerary and behavioural models", () => {
  it("uses the existing OpenAI key for itinerary generation while leaving the TLC provider independent", async () => {
    vi.stubEnv("TLC_AI_PROVIDER", "tlc");
    vi.stubEnv("TLC_ITINERARY_PROVIDER", "");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    expect(modelConfiguration()?.provider).toBe("openai");
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            status: "completed",
            output_text: '{"message":"ok"}',
          }),
        ),
      );
    vi.stubGlobal("fetch", http);
    const result = await generateModelResponse({
      name: "journey",
      schema: { type: "object" },
      instructions: "Use sourced places",
      messages: [{ role: "user", content: "Plan a trip" }],
      maxTokens: 100,
    });
    expect(result.provider).toBe("openai");
    expect(http.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    const body = JSON.parse(
      (http.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(body.store).toBe(false);
    expect(body.text.format.type).toBe("json_schema");
  });
  it("honours an explicit provider choice and disabled inference", () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("TLC_ITINERARY_PROVIDER", "disabled");
    expect(modelConfiguration()).toBeNull();
    vi.stubEnv("TLC_ITINERARY_PROVIDER", "");
    vi.stubEnv("TLC_AI_PROVIDER", "disabled");
    expect(modelConfiguration()).toBeNull();
  });
});
