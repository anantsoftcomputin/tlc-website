import type {
  AssistantResponseEnvelope,
  ExperienceCard,
  JourneyBrief,
} from "@tlc/shared";

export type ConciergeCard = ExperienceCard & {
  href: string;
  planningPrompt?: string;
};
export type ConciergeResponse = Omit<AssistantResponseEnvelope, "cards"> & {
  cards: ConciergeCard[];
  persona: { name: string; tagline: string };
  tripContext?: Partial<JourneyBrief>;
};
export type DisplayMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  cards?: ConciergeCard[];
  preferenceUpdates?: ConciergeResponse["preferenceUpdates"];
};
