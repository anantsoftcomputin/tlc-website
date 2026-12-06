import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));
vi.mock("@/lib/firebase/admin", () => ({
  isFirebaseAdminConfigured: false,
  getAdminFirestore: () => ({
    collection: () => ({ doc: (id: string) => ({ id }) }),
    runTransaction: (action: (transaction: unknown) => Promise<unknown>) =>
      action({
        get: async () => ({ data: () => state.data }),
        update: (_ref: unknown, update: Record<string, unknown>) => {
          state.data = { ...state.data, ...update };
        },
      }),
  }),
}));
import { appendJourneyConversation } from "./journey-repository";
import { buildJourney } from "../../lib/travel/journey-planner";
import { planningDestinations } from "../../lib/travel/planning-destinations";
import { destinations, trips } from "../../lib/data";

const input = {
  id: "saved-plan",
  sessionId: "private-session",
  revision: 3,
  requestId: "question-1",
  message: "What is day 3?",
  answer: "A sightseeing day.",
};
beforeEach(() => {
  state.data = {
    id: input.id,
    orgId: "tlc-vacations",
    sessionId: input.sessionId,
    revision: 3,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
    plan: buildJourney(
      { destinationSlugs: ["bali"], nights: 5 },
      planningDestinations(destinations, trips),
    ),
    messages: [],
    shortlists: [],
    alternatives: [],
  };
});
describe("saved-trip conversation", () => {
  it("persists the answer without changing the itinerary revision or duplicating a retry", async () => {
    const planBefore = JSON.stringify(state.data.plan);
    const first = await appendJourneyConversation(input);
    expect(first.revision).toBe(3);
    expect(first.messages).toEqual([
      { role: "user", content: input.message },
      { role: "assistant", content: input.answer },
    ]);
    expect(JSON.stringify(state.data.plan)).toBe(planBefore);
    const retry = await appendJourneyConversation(input);
    expect(retry.messages).toHaveLength(2);
  });
  it("rejects another session and an out-of-date itinerary", async () => {
    await expect(
      appendJourneyConversation({ ...input, sessionId: "someone-else" }),
    ).rejects.toThrow(/unavailable/);
    await expect(
      appendJourneyConversation({ ...input, revision: 2 }),
    ).rejects.toThrow(/another tab/);
    expect(state.data.messages).toEqual([]);
  });
});
