import "server-only";
import {
  modelConfiguration as configured,
  generateModelResponse as generate,
  type ModelRequest,
} from "@tlc/integrations";

// Conversation generation and the behavioural neural ranker have independent roles.
// An explicit planner override wins; existing OpenAI integration is preferred for itineraries.
function provider() {
  return (
    process.env.TLC_ITINERARY_PROVIDER ||
    (process.env.TLC_AI_PROVIDER === "disabled"
      ? "disabled"
      : process.env.OPENAI_API_KEY
        ? "openai"
        : process.env.TLC_AI_PROVIDER)
  );
}
export function modelConfiguration() {
  return configured({ ...process.env, TLC_AI_PROVIDER: provider() });
}
export function generateModelResponse(input: ModelRequest) {
  return generate(input, { provider: provider() });
}
