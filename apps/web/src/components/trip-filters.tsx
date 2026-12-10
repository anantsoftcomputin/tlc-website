import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { tripDurations, type TripSearch } from "@/lib/travel/trip-search";
export function TripFilters({
  params,
  destinations,
  styles,
}: {
  params: TripSearch;
  destinations: string[];
  styles: string[];
}) {
  const count = [
    params.destination,
    params.style,
    params.duration,
    params.sort,
  ].filter(Boolean).length;
  const fields = (
    <>
      <form
        action="/trips"
        className="trip-filter-form"
        key={JSON.stringify(params)}
      >
        {params.q && <input type="hidden" name="q" value={params.q} />}
        <label>
          Destination
          <select name="destination" defaultValue={params.destination || ""}>
            <option value="">All destinations</option>
            {destinations.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Travel style
          <select name="style" defaultValue={params.style || ""}>
            <option value="">All styles</option>
            {styles.map((value) => (
              <option key={value} value={value.toLowerCase()}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Duration
          <select name="duration" defaultValue={params.duration || ""}>
            <option value="">Any duration</option>
            {tripDurations.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select name="sort" defaultValue={params.sort || ""}>
            <option value="">Recommended</option>
            <option value="duration">Duration: shortest</option>
            <option value="destination">Destination</option>
          </select>
        </label>
        <button className="button button-gold" type="submit">
          Apply filters
        </button>
        <Link href="/trips">Clear all filters</Link>
      </form>
      <Link href="/plan-my-trip" className="market-filter-help">
        <b>Have dates or a group size in mind?</b>
        <span>Ask TLC to personalise your holiday.</span>
      </Link>
    </>
  );
  return (
    <div className="trip-filter-panel">
      <details className="mobile-tour-filters" key={JSON.stringify(params)}>
        <summary>
          <SlidersHorizontal aria-hidden="true" /> Filter and sort
          {count > 0 && ` (${count})`}
        </summary>
        {fields}
      </details>
      <aside id="tour-filters" className="market-filters">
        <h2>
          <SlidersHorizontal aria-hidden="true" /> Filters
        </h2>
        {fields}
      </aside>
    </div>
  );
}
