import { expect, it } from "vitest";
import { tripContextSchema } from "./trip-context";

it("does not invent defaults for unconfirmed trip fields", () => {
  expect(tripContextSchema.parse({})).toEqual({});
  expect(tripContextSchema.parse({ destinationSlugs: ["bali"] })).toEqual({
    destinationSlugs: ["bali"],
  });
});
it("rejects invalid rooming and unbounded route context", () => {
  expect(
    tripContextSchema.safeParse({ rooms: [{ adults: 0, childrenAges: [99] }] })
      .success,
  ).toBe(false);
  expect(
    tripContextSchema.safeParse({ destinationSlugs: Array(8).fill("bali") })
      .success,
  ).toBe(false);
});
