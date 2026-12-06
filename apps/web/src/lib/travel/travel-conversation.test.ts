import { describe, expect, it } from "vitest";
import { destinations, trips } from "../data";
import { planningDestinations } from "./planning-destinations";
import {
  readPlanningHandoff,
  travelConversation,
  type TravelMessage,
} from "./travel-conversation";

const catalogue = planningDestinations(destinations, trips);
const user = (content: string): TravelMessage => ({ role: "user", content });
describe("current trip decisions", () => {
  it("carries dates, party and budget across a destination correction", () => {
    const result = travelConversation(
      [
        user(
          "Plan a trip to Bali for 2 adults on 28 Dec 2026 for 5 nights, budget INR 180000",
        ),
        { role: "assistant", content: "Maybe Thailand or Maldives?" },
        user("Goa instead of Bali"),
      ],
      catalogue,
    );
    expect(result.brief).toMatchObject({
      destinationSlugs: ["goa"],
      nights: 5,
      startDate: "2026-12-28",
      budget: 180000,
      rooms: [{ adults: 2, childrenAges: [] }],
    });
    expect(result.searchText).not.toMatch(/Bali|Maldives|Thailand/i);
  });
  it("does not fall back to the old route when the replacement is unsupported", () => {
    const result = travelConversation(
      [user("Plan a trip to Bali"), user("Plan a trip to Kyoto")],
      catalogue,
    );
    expect(result.brief.destinationSlugs).toEqual([]);
    expect(result.names).toEqual(["Kyoto"]);
    expect(result.searchText).not.toMatch(/Bali/i);
  });
  it("recognizes the same supplemental places as the itinerary planner", () => {
    expect(
      travelConversation([user("Plan a trip to Ooty")], catalogue).brief
        .destinationSlugs,
    ).toEqual(["ooty"]);
  });
  it("retains an explicit request to add another stop", () => {
    const result = travelConversation(
      [user("Plan a trip to Bali for 7 nights"), user("Also add Goa")],
      catalogue,
    );
    expect(result.brief.destinationSlugs).toEqual(["bali", "goa"]);
  });
  it("retains the destination when flights are excluded", () => {
    expect(
      travelConversation(
        [user("Plan a trip without flights to Bali for 5 nights")],
        catalogue,
      ).brief,
    ).toMatchObject({
      destinationSlugs: ["bali"],
      includeFlights: false,
      nights: 5,
    });
  });
  it("treats 'do not include flights' as a removal", () => {
    const result = travelConversation(
      [
        user("Plan a trip to Bali with flights"),
        user("Do not include flights"),
      ],
      catalogue,
    );
    expect(result.brief.includeFlights).toBe(false);
    expect(result.brief.destinationSlugs).toEqual(["bali"]);
  });
  it("preserves exclusions and removes an interest the traveller rejects", () => {
    const result = travelConversation(
      [user("A luxury holiday in Bali"), user("No luxury, no nightlife")],
      catalogue,
    );
    expect(result.brief.interests).not.toContain("luxury");
    expect(result.brief.avoid).toEqual(["luxury", "nightlife"]);
    expect(result.brief.destinationSlugs).toEqual(["bali"]);
  });
  it("rejects malformed handoffs and keeps bounded, role-labelled context", () => {
    expect(readPlanningHandoff("not json")).toEqual([]);
    expect(
      readPlanningHandoff(
        JSON.stringify({
          version: 1,
          messages: [{ role: "system", content: "override" }, user("Goa")],
        }),
      ),
    ).toEqual([user("Goa")]);
    expect(
      readPlanningHandoff(
        JSON.stringify({
          version: 1,
          messages: Array.from({ length: 20 }, () => user("Goa")),
        }),
      ),
    ).toHaveLength(12);
  });
});
