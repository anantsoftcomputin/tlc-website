import type { Metadata } from "next";
import Link from "next/link";
import { SearchConsole } from "@/components/search-console";
import { TripFilters } from "@/components/trip-filters";
import { TripCard } from "@/components/trip-card";
import { getPublicTrips } from "@/lib/public-content";
import {
  searchTrips,
  tripDurations,
  type TripSearch,
} from "@/lib/travel/trip-search";
export const metadata: Metadata = {
  title: "Tours & holiday packages",
  description:
    "Compare flexible TLC journeys across India and the world, then personalise the route, stays and pace.",
};
export default async function TripsPage({
  searchParams,
}: {
  searchParams: Promise<TripSearch>;
}) {
  const raw = await searchParams;
  const params = Object.fromEntries(
    Object.entries(raw).filter(
      ([key, value]) =>
        ["q", "destination", "style", "duration", "sort"].includes(key) &&
        typeof value === "string",
    ),
  ) as TripSearch;
  const trips = await getPublicTrips();
  const styles = [...new Set(trips.flatMap((trip) => trip.styles))].sort();
  const list = searchTrips(trips, params);
  const refinements = Object.entries(params).filter(
    ([key, value]) => key !== "q" && value,
  );
  return (
    <div className="market-listing-page">
      <section className="market-search-band">
        <div>
          <span>Explore TLC journeys</span>
          <h1>Find your next tour</h1>
          <SearchConsole
            key={JSON.stringify(params)}
            compact
            initial={params}
            styles={styles}
          />
        </div>
      </section>
      <div className="market-breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <b>Tours</b>
      </div>
      <section className="market-results-layout">
        <TripFilters
          params={params}
          destinations={[
            ...new Set(trips.map((trip) => trip.destination)),
          ].sort()}
          styles={styles}
        />
        <div className="market-results">
          <header>
            <div role="status">
              <h2>
                {list.length} {list.length === 1 ? "tour" : "tours"} found
              </h2>
              <p>
                {params.q
                  ? `Matching “${params.q}”`
                  : "Flexible itineraries you can make your own"}
              </p>
            </div>
          </header>
          {refinements.length > 0 && (
            <nav className="result-refinements" aria-label="Applied filters">
              {refinements.map(([key, value]) => {
                const next = new URLSearchParams(
                  Object.entries(params).filter(
                    ([name, val]) => name !== key && val,
                  ),
                );
                const label =
                  key === "duration"
                    ? (tripDurations.find((item) => item.value === value)
                        ?.label ?? value)
                    : key === "sort"
                      ? value === "duration"
                        ? "Shortest first"
                        : "Destination order"
                      : value;
                return (
                  <Link
                    key={key}
                    href={next.size ? `/trips?${next}` : "/trips"}
                    aria-label={`Remove ${label}`}
                  >
                    {label} <span aria-hidden="true">×</span>
                  </Link>
                );
              })}
            </nav>
          )}
          {list.length ? (
            <div className="market-results-list">
              {list.map((trip) => (
                <TripCard key={trip.id} trip={trip} horizontal />
              ))}
            </div>
          ) : (
            <div className="market-no-results">
              <h2>No exact matches yet</h2>
              <p>
                Try broader filters or ask TLC to build this trip from scratch.
              </p>
              <Link href="/trips">Clear filters</Link>
              <Link className="button button-gold" href="/plan-my-trip">
                Plan a custom trip
              </Link>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
