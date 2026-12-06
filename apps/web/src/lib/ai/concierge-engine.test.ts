import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./journey-model", () => ({
  modelConfiguration: () => undefined,
  generateModelResponse: vi.fn(),
}));
vi.mock("./tlc-model", () => ({
  modelConfiguration: () => undefined,
  generateModelResponse: vi.fn(),
}));
vi.mock("@/lib/firebase/admin", () => ({ isFirebaseAdminConfigured: false }));
vi.mock("@/lib/public-content", async () => {
  const { destinations, trips } = await import("../data");
  return {
    getPublicContent: async () => ({ destinations, trips, hotels: [] }),
  };
});
import { answerConcierge } from "./concierge-engine";
const reply = (
  message: string,
  history: { role: "user" | "assistant"; content: string }[] = [],
) =>
  answerConcierge({
    message,
    history,
    sessionId: "test",
    page: "/",
    refreshInventory: false,
  });
describe("Tara preserves the requested holiday", () => {
  it.each(["Ooty", "Kyoto"])(
    "acknowledges %s without unrelated catalogue recommendations",
    async (destination) => {
      const result = await reply(
        `Plan a trip to ${destination} for 2 adults for 7 nights, budget INR 180000`,
      );
      expect(result.cards).toEqual([]);
      expect(result.message).toContain(destination);
      expect(result.followUpQuestions.join()).not.toMatch(
        /India|how many|budget/i,
      );
    },
  );
  it("uses the latest user route and ignores an assistant's suggestions", async () => {
    const result = await reply("Goa instead of Bali", [
      { role: "user", content: "Plan a trip to Bali" },
      { role: "assistant", content: "Try Maldives, Thailand or Bali" },
    ]);
    expect(result.cards.length).toBeGreaterThan(0);
    expect(result.cards.every((card) => /goa/i.test(card.href))).toBe(true);
  });
  it("provides an explicit planner selection for a published holiday", async () => {
    const result = await reply("Plan a trip to Bali");
    expect(
      result.cards.find((card) => card.kind === "destination")?.planningPrompt,
    ).toBe("Plan a trip to Bali");
  });
  it("retains the trip when early turns have left the transcript window", async () => {
    const result = await answerConcierge({
      message: "Make it more relaxed",
      history: [],
      tripContext: {
        destinationSlugs: ["bali"],
        nights: 5,
        budget: 180000,
        rooms: [{ adults: 2, childrenAges: [] }],
      },
      sessionId: "test",
      page: "/",
      refreshInventory: false,
    });
    expect(result.tripContext).toMatchObject({
      destinationSlugs: ["bali"],
      nights: 5,
      budget: 180000,
      pace: "relaxed",
    });
    expect(result.cards.every((card) => /bali/i.test(card.href))).toBe(true);
  });
});
