import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, MapPin, ShieldCheck } from "lucide-react";
import type { ConciergeCard } from "./concierge-types";

export function ConciergeCards({
  cards,
  onPlan,
}: {
  cards: ConciergeCard[];
  onPlan?: (prompt: string) => void;
}) {
  if (!cards.length) return null;
  return (
    <div className="concierge-cards" aria-label="TLC recommendations">
      {cards.map((card) => (
        <article
          className="concierge-recommendation"
          key={`${card.kind}-${card.entityId}`}
        >
          <Link href={card.href}>
            {card.image && (
              <span className="concierge-card-image">
                <Image
                  src={card.image.url}
                  alt={card.image.alt}
                  fill
                  sizes="220px"
                  unoptimized={card.image.url.startsWith("https://")}
                />
              </span>
            )}
            <span className="concierge-card-copy">
              <small>
                <MapPin />{" "}
                {card.kind === "package"
                  ? "Holiday idea"
                  : card.kind === "hotel"
                    ? "Stay idea"
                    : "Destination"}
              </small>
              <b>{card.title}</b>
              <em>{card.highlights.slice(0, 2).join(" · ")}</em>
              <span>
                Explore <ArrowUpRight />
              </span>
            </span>
          </Link>
          {onPlan && card.planningPrompt && (
            <button
              className="concierge-card-plan"
              onClick={() => onPlan(card.planningPrompt!)}
            >
              Plan this trip <ArrowUpRight size={15} />
            </button>
          )}
        </article>
      ))}
      <p>
        <ShieldCheck /> From TLC’s published collection. Availability is checked
        before quoting.
      </p>
    </div>
  );
}
