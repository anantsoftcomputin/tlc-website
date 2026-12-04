import "server-only";
import { googlePlacesKey } from "@tlc/integrations";

export type TransferCheck = {
  from: string;
  to: string;
  roadTravel: "long" | "moderate" | "unknown";
};
export type TransferLoader = (
  from: { name: string; country: string },
  to: { name: string; country: string },
) => Promise<"long" | "moderate" | "unknown">;
const cache = new Map<
  string,
  { at: number; load: TransferCheck["roadTravel"] }
>();

/** A live road check informs scheduling, not a promise of a flight or a transfer booking.
 * Raw Google durations/distances are neither logged nor persisted in a saved itinerary.
 */
export const loadTransferRoadTravel: TransferLoader = async (from, to) => {
  const key = process.env.GOOGLE_ROUTES_API_KEY || googlePlacesKey();
  if (!key || (from.country && to.country && from.country !== to.country))
    return "unknown";
  const address = (place: typeof from) =>
    [place.name, place.country].filter(Boolean).join(", ");
  const id = `${address(from)}>${address(to)}`;
  const cached = cache.get(id);
  if (
    cached &&
    Date.now() - cached.at < (cached.load === "unknown" ? 60_000 : 1800_000)
  )
    return cached.load;
  let load: TransferCheck["roadTravel"] = "unknown";
  try {
    const response = await fetch(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",
        signal: AbortSignal.timeout(4000),
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask": "routes.duration",
        },
        body: JSON.stringify({
          origin: { address: address(from) },
          destination: { address: address(to) },
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_UNAWARE",
        }),
      },
    );
    if (response.ok) {
      const data = (await response.json()) as {
        routes?: { duration?: string }[];
      };
      const duration = data.routes?.[0]?.duration;
      if (duration && /^\d+(?:\.\d+)?s$/.test(duration)) {
        const seconds = Number(duration.slice(0, -1));
        if (Number.isFinite(seconds) && seconds > 0)
          load = seconds >= 5 * 3600 ? "long" : "moderate";
      }
    }
  } catch {
    /* Missing API access or a failed lookup keeps the transfer unverified. */
  }
  if (cache.size >= 300) cache.clear();
  cache.set(id, { at: Date.now(), load });
  return load;
};
