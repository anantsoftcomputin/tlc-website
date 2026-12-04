import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { vacationBriefSchema } from "@tlc/shared";
import { findGoogleHotelOptions } from "./google-hotels";

// Reads live Google data only; no Firebase or supplier writes and no raw result artifacts.
describe.skipIf(process.env.PLANNING_VERIFY_LIVE !== "1")(
  "worldwide Google hotel discovery",
  () => {
    it("finds hotels and attributed photo references for Tokyo without a catalogue", async () => {
      const brief = vacationBriefSchema.parse({
        destinationSlug: "x-tokyo",
        destinationName: "Tokyo",
        destinationCountry: "Japan",
        checkIn: "2027-02-10",
        checkOut: "2027-02-14",
        rooms: [{ adults: 2, childrenAges: [] }],
      });
      const result = await findGoogleHotelOptions(brief, "Tokyo, Japan", {
        ratesKey: "",
      });
      expect(result.options.length).toBeGreaterThan(2);
      expect(
        result.options.every(
          (option) =>
            option.source === "google_places" &&
            option.googlePlaceId &&
            option.title,
        ),
      ).toBe(true);
      expect(
        result.options.every(
          (option) =>
            option.availability === "on_request" &&
            !option.comparisonRate &&
            !option.starRating,
        ),
      ).toBe(true);
      expect(
        result.options.some((option) =>
          option.image?.includes("/api/hotels/photo?name="),
        ),
      ).toBe(true);
    }, 30000);
  },
);
