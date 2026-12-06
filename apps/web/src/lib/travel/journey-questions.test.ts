import { describe, expect, it } from "vitest";
import { destinations, trips } from "../data";
import { planningDestinations } from "./planning-destinations";
import { buildJourney } from "./journey-planner";
import { answerJourneyQuestion } from "./journey-questions";

const plan = buildJourney(
  {
    destinationSlugs: ["bali"],
    nights: 5,
    budget: 180000,
    includeFlights: true,
  },
  planningDestinations(destinations, trips),
);
plan.days[2].activities.push({
  id: "private",
  kind: "note",
  title: "PRIVATE-NOTE",
  description: "Private details",
});
describe("questions about the saved draft", () => {
  it("explains a day without leaking private notes or changing the plan", () => {
    const before = JSON.stringify(plan);
    const answer = answerJourneyQuestion("What is planned for day 3?", plan);
    expect(answer).toContain("Day 3");
    expect(answer).not.toContain("PRIVATE-NOTE");
    expect(JSON.stringify(plan)).toBe(before);
  });
  it("distinguishes a budget from a quoted price", () => {
    expect(answerJourneyQuestion("What is the cost?", plan)).toMatch(
      /requested budget, not a quoted price/,
    );
  });
  it("answers route and duration questions", () => {
    expect(
      answerJourneyQuestion("How many nights are we staying?", plan),
    ).toContain("6 days and 5 nights");
  });
  it.each([
    "Make day 3 more relaxed",
    "What if we add Goa?",
    "Can you add one night?",
  ])("leaves amendments to the planner: %s", (message) => {
    expect(answerJourneyQuestion(message, plan)).toBeNull();
  });
});
