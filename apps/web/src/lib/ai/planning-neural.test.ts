import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({
  personal: null as unknown,
  records: {} as Record<string, Record<string, Record<string, unknown>>>,
  writes: [] as unknown[],
}));
vi.mock("@/lib/personalization/client-context", () => ({
  personalClientContext: async () => state.personal,
}));
vi.mock("@/lib/firebase/admin", () => {
  const snapshot = (collection: string, id: string) => ({
    id,
    exists: Boolean(state.records[collection]?.[id]),
    data: () => state.records[collection]?.[id],
    ref: { collection, id },
  });
  return {
    getAdminFirestore: () => ({
      collection: (collection: string) => {
        const conditions: [string, unknown][] = [];
        const query = {
          where: (field: string, _op: string, value: unknown) => {
            conditions.push([field, value]);
            return query;
          },
          limit: () => query,
          get: async () => ({
            docs: Object.keys(state.records[collection] || {})
              .filter((id) =>
                conditions.every(
                  ([field, value]) =>
                    state.records[collection][id][field] === value,
                ),
              )
              .map((id) => snapshot(collection, id)),
          }),
          doc: (id: string) => ({
            collection,
            id,
            get: async () => snapshot(collection, id),
          }),
        };
        return query;
      },
      runTransaction: async (fn: (tx: unknown) => unknown) =>
        fn({
          get: async (ref: { collection: string; id: string }) =>
            snapshot(ref.collection, ref.id),
          create: (ref: unknown, data: unknown) => {
            state.writes.push({ ref, data });
          },
        }),
    }),
  };
});
import { neuralPlanningSuggestions } from "./planning-neural";
const suggestions = [
  { slug: "dubai", name: "Dubai", reason: "Fits family travel" },
  { slug: "bali", name: "Bali", reason: "Fits beaches" },
];
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
  state.personal = {
    customerId: "client",
    user: { orgId: "tlc-vacations", uid: "verified" },
  };
  state.writes = [];
  state.records = {
    models: {
      active: {
        orgId: "tlc-vacations",
        status: "active",
        kind: "two-tower-multitask",
        activationEligible: true,
        datasetVersion: "event-time-v2",
        version: "neural-1",
        storagePath: "models/tlc-vacations/neural-1/model.json",
      },
    },
    customers: {
      client: {
        orgId: "tlc-vacations",
        communicationPreferences: { personalization: true },
        modelTrainingAllowed: true,
        featureStore: {
          version: "history-v2",
          values: Array(120).fill(0),
          generatedAt: "2026-11-26T09:00:00Z",
        },
        profile: { avgSpend: 100000 },
      },
    },
    propensity: {
      a: {
        orgId: "tlc-vacations",
        customerId: "client",
        offerId: "a",
        modelVersion: "neural-1",
        computedAt: "2026-11-26T11:00:00Z",
        score: 20,
      },
      b: {
        orgId: "tlc-vacations",
        customerId: "client",
        offerId: "b",
        modelVersion: "neural-1",
        computedAt: "2026-11-26T11:00:00Z",
        score: 90,
      },
    },
    offers: Object.fromEntries(
      ["dubai", "bali"].map((slug, i) => [
        i ? "b" : "a",
        {
          orgId: "tlc-vacations",
          title: `${slug} family holiday`,
          destinations: [slug],
          priceBand: "mid",
          type: "package",
          status: "active",
          validity: { start: "2026-11-01", end: "2027-01-01" },
          inventory: {
            mode: "allocation",
            available: 5,
            source: "contracted",
            fetchedAt: "2026-11-26T10:00:00Z",
          },
        },
      ]),
    ),
  };
});
afterEach(() => vi.useRealTimers());
describe("planning neural integration", () => {
  it("reorders only supplied destinations using the active neural version and captures exact event-time vectors", async () => {
    const result = await neuralPlanningSuggestions(suggestions, "session");
    expect(result.recommendation).toEqual({
      method: "neural",
      model: "neural-1",
    });
    expect(result.suggestions.map((item) => item.slug)).toEqual([
      "bali",
      "dubai",
    ]);
    expect(result.suggestions[0].reason).toContain("bali family holiday");
    expect(state.writes).toHaveLength(2);
    const snapshot = (
      state.writes[0] as {
        data: { trainingSnapshot: { customer: number[]; offer: number[] } };
      }
    ).data.trainingSnapshot;
    expect(snapshot.customer).toHaveLength(120);
    expect(snapshot.offer).toHaveLength(48);
    expect(JSON.stringify(state.writes)).not.toMatch(/passport|phone|rawChat/);
  });
  it("collects consented cold-start exposures without activating an unapproved model", async () => {
    state.records.models.active.activationEligible = false;
    const result = await neuralPlanningSuggestions(suggestions, "session");
    expect(result.recommendation.method).toBe("rules");
    expect(result.suggestions.map((item) => item.slug)).toEqual([
      "dubai",
      "bali",
    ]);
    expect(state.writes).toHaveLength(2);
  });
  it("does not infer identity from a browser or collect non-consented training data", async () => {
    state.records.customers.client.modelTrainingAllowed = false;
    expect(
      (await neuralPlanningSuggestions(suggestions, "session")).recommendation
        .method,
    ).toBe("neural");
    expect(state.writes).toHaveLength(0);
    state.personal = null;
    expect(await neuralPlanningSuggestions(suggestions, "session")).toEqual({
      suggestions,
      recommendation: { method: "rules" },
    });
  });
  it("keeps constraint order when scores are stale, for the wrong version, or incomplete", async () => {
    state.records.propensity.b.modelVersion = "retired";
    expect(
      (await neuralPlanningSuggestions(suggestions, "session")).recommendation
        .method,
    ).toBe("rules");
    state.records.propensity.b.modelVersion = "neural-1";
    state.records.propensity.b.computedAt = "2026-11-20T00:00:00Z";
    expect(
      (await neuralPlanningSuggestions(suggestions, "session")).suggestions.map(
        (item) => item.slug,
      ),
    ).toEqual(["dubai", "bali"]);
  });
});
