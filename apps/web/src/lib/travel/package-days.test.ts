import { describe, expect, it } from "vitest";
import { packageDays } from "./package-days";
describe("published package day cards", () => {
  it("keeps the original text and day numbers, tracks explicit places, and recognises the departure", () => {
    const trip = {
      slug: "family-thailand",
      destination: "Thailand",
      destinationSlug: "thailand",
      image: "/images/destinations/thailand.jpg",
      route: ["Bangkok", "Krabi"],
      itinerary: [
        {
          day: 1,
          title: "Arrive in Bangkok",
          description: "Arrive and settle into your hotel.",
        },
        {
          day: 2,
          title: "A family day",
          description: "Explore the city. Take your time.",
        },
        {
          day: 3,
          title: "Fly to Krabi",
          description: "Transfer to Krabi for a slower pace.",
        },
        {
          day: 4,
          title: "Departure",
          description: "Leave Krabi with a little time for breakfast.",
        },
      ],
    };
    const before = JSON.stringify(trip),
      result = packageDays(trip);
    expect(result.days.map((day) => day.destinationSlug)).toEqual([
      "bangkok",
      "bangkok",
      "krabi",
      "krabi",
    ]);
    expect(result.days.map((day) => day.activities[0].kind)).toEqual([
      "arrival",
      "experience",
      "transfer",
      "departure",
    ]);
    expect(result.days[1].activities[0].description).toBe(
      trip.itinerary[1].description,
    );
    expect(result.days[1].activities[0].title).toBe("Explore the city.");
    expect(result.destinationImages.krabi).toBe(trip.image);
    expect(JSON.stringify(trip)).toBe(before);
  });
});
