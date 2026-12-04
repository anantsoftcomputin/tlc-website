const OFFER_FEATURE_COUNT = 48;

/** Shared event-time feature contract for training and planning exposures. */
export function offerFeatures(input: {
  destinations: string[];
  priceBand: string;
  type?: string;
  exclusive?: boolean;
  durationDays?: number;
  month?: number;
}) {
  const values = Array(OFFER_FEATURE_COUNT).fill(0) as number[];
  for (const destination of input.destinations) {
    let hash = 0;
    for (const character of destination.toLowerCase())
      hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    values[hash % 32] = 1;
  }
  const bands = ["budget", "mid", "premium", "luxury"];
  const types = ["package", "flight", "hotel", "cruise", "experience", "other"];
  const band = bands.indexOf(input.priceBand);
  if (band >= 0) values[32 + band] = 1;
  const type = types.indexOf(input.type || "other");
  values[36 + Math.max(0, type)] = 1;
  values[42] = Number(Boolean(input.exclusive));
  values[43] = Math.min(1, Math.max(0, Number(input.durationDays || 0) / 30));
  values[44] = Math.min(1, Math.max(0, Number(input.month || 0) / 12));
  values[45] =
    input.destinations.length /
    Math.max(1, Math.min(10, input.destinations.length));
  values[46] = 1;
  values[47] = 1;
  return values;
}
