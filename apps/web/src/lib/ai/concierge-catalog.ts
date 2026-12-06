import type { ExperienceCard, JourneyBrief } from "@tlc/shared";
import type { ToolEvidence } from "@tlc/ai-chat";
import { getPublicContent } from "@/lib/public-content";
import { rankWithTlcModel } from "./tlc-ranking";
import { planningDestinations } from "../travel/planning-destinations";
import {
  travelConversation,
  type TravelMessage,
} from "../travel/travel-conversation";
import {
  extractConciergeConstraints,
  matchesRequestedStyles,
} from "@/lib/ai/concierge-constraints";

export type ConciergeCard = ExperienceCard & {
  href: string;
  planningPrompt?: string;
};

const stopWords = new Set([
  "about",
  "and",
  "can",
  "for",
  "from",
  "help",
  "holiday",
  "i",
  "in",
  "is",
  "me",
  "my",
  "of",
  "please",
  "the",
  "to",
  "trip",
  "want",
  "we",
  "with",
  "you",
]);

function tokens(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !stopWords.has(token));
}

function score(queryTokens: string[], text: string) {
  const searchable = text.toLowerCase();
  return queryTokens.reduce(
    (total, token) => total + (searchable.includes(token) ? 2 : 0),
    0,
  );
}

export async function searchConciergeCatalog(
  request: string | TravelMessage[],
  sessionId: string,
  preferences: string[] = [],
  tripContext?: Partial<JourneyBrief>,
) {
  const preferenceTokens = tokens(preferences.join(" "));
  const content = await getPublicContent();
  const conversation = travelConversation(
    typeof request === "string"
      ? [{ role: "user", content: request }]
      : request,
    planningDestinations(content.destinations, content.trips),
    tripContext,
  );
  const query = conversation.searchText;
  const queryTokens = tokens(query);
  const now = new Date().toISOString();
  const resultId = `catalog-${sessionId.slice(0, 18)}`;
  const normalizedQuery = query.toLowerCase();
  const destinationIndex = new Map(
    content.destinations.map((destination) => [destination.slug, destination]),
  );
  const constraints = extractConciergeConstraints(
    query,
    content.destinations.map(({ slug, name, region }) => ({
      slug,
      name,
      region,
    })),
  );
  for (const destination of content.destinations) {
    if (
      conversation.brief.avoid?.some((value) =>
        [destination.name, destination.slug].some(
          (name) => name.toLowerCase() === value.toLowerCase(),
        ),
      )
    )
      constraints.excludedDestinationSlugs.push(destination.slug);
  }
  // A named place outside the public catalogue must never fall through to unrelated cards.
  if (conversation.named)
    constraints.destinationSlugs = conversation.brief.destinationSlugs?.length
      ? conversation.brief.destinationSlugs
      : ["__requested_place__"];
  const blockedDestinationNames = content.destinations
    .filter(
      (destination) =>
        (constraints.region && destination.region !== constraints.region) ||
        constraints.excludedDestinationSlugs.includes(destination.slug) ||
        (constraints.destinationSlugs.length > 0 &&
          !constraints.destinationSlugs.includes(destination.slug)),
    )
    .map((destination) => destination.name);
  const candidates: Array<{ score: number; card: ConciergeCard }> = [];

  for (const destination of content.destinations) {
    if (constraints.excludedDestinationSlugs.includes(destination.slug))
      continue;
    if (constraints.region && destination.region !== constraints.region)
      continue;
    if (
      constraints.destinationSlugs.length &&
      !constraints.destinationSlugs.includes(destination.slug)
    )
      continue;
    if (
      !constraints.destinationSlugs.length &&
      !matchesRequestedStyles(constraints, destination.styles)
    )
      continue;
    const haystack = [
      destination.name,
      destination.country,
      destination.region,
      destination.tagline,
      destination.description,
      destination.bestTime,
      ...destination.styles,
    ].join(" ");
    candidates.push({
      score:
        score(queryTokens, haystack) +
        score(preferenceTokens, haystack) * 0.5 +
        (normalizedQuery.includes(destination.name.toLowerCase()) ? 20 : 0),
      card: {
        kind: "destination",
        entityId: destination.id,
        title: destination.name,
        subtitle: destination.tagline,
        image: {
          url: destination.image,
          alt: destination.imageAlt,
          source: "cms",
          sourceId: destination.id,
          fetchedAt: now,
        },
        highlights: [destination.bestTime, destination.idealDuration],
        availability: "on_request",
        source: "TLC destination CMS",
        sourceResultId: resultId,
        fetchedAt: now,
        href: `/destinations/${destination.slug}`,
        planningPrompt: `Plan a trip to ${destination.name}`,
      },
    });
  }

  for (const trip of content.trips) {
    if (constraints.excludedDestinationSlugs.includes(trip.destinationSlug))
      continue;
    const tripDestination = destinationIndex.get(trip.destinationSlug);
    if (
      constraints.region &&
      (!tripDestination || tripDestination.region !== constraints.region)
    )
      continue;
    if (
      constraints.destinationSlugs.length &&
      !constraints.destinationSlugs.includes(trip.destinationSlug)
    )
      continue;
    if (
      !matchesRequestedStyles(constraints, [...trip.styles, ...trip.idealFor])
    )
      continue;
    const haystack = [
      trip.title,
      trip.destination,
      trip.summary,
      ...trip.route,
      ...trip.styles,
      ...trip.idealFor,
    ].join(" ");
    candidates.push({
      score:
        score(queryTokens, haystack) +
        score(preferenceTokens, haystack) * 0.5 +
        (normalizedQuery.includes(trip.destination.toLowerCase()) ? 12 : 0) +
        (queryTokens.includes(String(trip.days)) ? 2 : 0),
      card: {
        kind: "package",
        entityId: trip.id,
        title: trip.title,
        subtitle: trip.summary,
        image: {
          url: trip.image,
          alt: trip.imageAlt,
          source: "cms",
          sourceId: trip.id,
          fetchedAt: now,
        },
        highlights: [
          `${trip.nights} nights · ${trip.days} days`,
          trip.route.join(" → "),
        ],
        availability: "on_request",
        source: "TLC itinerary CMS",
        sourceResultId: resultId,
        fetchedAt: now,
        href: `/trips/${trip.slug}`,
        planningPrompt: `Plan a trip to ${trip.destination} for ${trip.nights} nights`,
      },
    });
  }

  for (const hotel of content.hotels) {
    if (constraints.excludedDestinationSlugs.includes(hotel.destinationSlug))
      continue;
    const hotelDestination = destinationIndex.get(hotel.destinationSlug);
    if (
      constraints.region &&
      (!hotelDestination || hotelDestination.region !== constraints.region)
    )
      continue;
    if (
      constraints.destinationSlugs.length &&
      !constraints.destinationSlugs.includes(hotel.destinationSlug)
    )
      continue;
    if (
      !constraints.destinationSlugs.length &&
      !matchesRequestedStyles(constraints, [
        ...hotel.styleSlugs,
        ...hotel.amenities,
      ])
    )
      continue;
    const haystack = [
      hotel.name,
      hotel.location,
      hotel.destinationSlug,
      hotel.summary,
      hotel.priceBand,
      ...hotel.amenities,
      ...hotel.styleSlugs,
    ].join(" ");
    candidates.push({
      score:
        score(queryTokens, haystack) +
        score(preferenceTokens, haystack) * 0.5 +
        (normalizedQuery.includes(hotel.destinationSlug.toLowerCase())
          ? 10
          : 0),
      card: {
        kind: "hotel",
        entityId: hotel.id,
        title: hotel.name,
        subtitle: hotel.location,
        image: {
          url: hotel.image,
          alt: hotel.imageAlt,
          source: "cms",
          sourceId: hotel.id,
          fetchedAt: now,
        },
        highlights: [
          `${hotel.starRating}-star`,
          `${hotel.priceBand} stay`,
          ...hotel.amenities.slice(0, 2),
        ],
        availability: "on_request",
        source: "TLC hotel CMS",
        sourceResultId: resultId,
        fetchedAt: now,
        href: `/hotels/${hotel.slug}`,
      },
    });
  }

  const ranked = candidates.sort((left, right) => right.score - left.score);
  const positive = ranked.filter((candidate) => candidate.score > 0);
  const eligible = (
    positive.length
      ? positive
      : ranked.filter((item) => item.card.kind !== "hotel")
  )
    .slice(0, 20)
    .map((candidate) => candidate.card);
  // A kind prefix prevents destination/hotel IDs with the same value colliding.
  const modelRanking = await rankWithTlcModel(
    query,
    eligible.map((card) => ({
      id: `${card.kind}:${card.entityId}`,
      title: card.title,
      facts: [card.subtitle || "", ...card.highlights],
    })),
  );
  const selected = [...eligible]
    .sort(
      (a, b) =>
        modelRanking.ids.indexOf(`${a.kind}:${a.entityId}`) -
        modelRanking.ids.indexOf(`${b.kind}:${b.entityId}`),
    )
    .slice(0, 6);
  const evidence: ToolEvidence = {
    id: resultId,
    source: "TLC published CMS",
    fetchedAt: now,
    entityIds: selected.map((card) => card.entityId),
    prices: [],
  };
  return { cards: selected, evidence, blockedDestinationNames, conversation };
}
