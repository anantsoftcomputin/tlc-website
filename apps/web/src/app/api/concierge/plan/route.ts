import { runCompanion } from "@/repositories/firebase/trip-companion";
import { discoveryUpdate, discoveryReply } from "@/lib/ai/holiday-discovery";
import { taraNotebookContext } from "@/lib/notes/server";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  companionCommand,
  holidayDiscoverySchema,
  journeyBriefSchema,
  journeyPlanSchema,
  vacationSelectionSchema,
  journeyVacationMismatch,
} from "@tlc/shared";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import {
  checkPublicRequest,
  consumePublicRateLimit,
} from "@/lib/security/public-request";
import { conversationSession } from "@/lib/security/conversation-session";
import { getPublicContent } from "@/lib/public-content";
import { planJourney, rebuildJourney } from "@/lib/ai/journey-engine";
import {
  journeyAlternatives,
  journeyChanges,
} from "@/lib/travel/journey-experience";
import { resolveVacationShortlist } from "@/repositories/firebase/vacation-repository";
import { personalClientContext } from "@/lib/personalization/client-context";
import { neuralPlanningSuggestions } from "@/lib/ai/planning-neural";
import {
  completeJourneyDesign,
  assertJourneyDesignUnchanged,
} from "@/lib/travel/journey-design";
import { loadTransferRoadTravel } from "@/lib/travel/journey-transfers";
import { JourneyInputError } from "@/lib/travel/journey-dates";
import {
  experienceCatalogue,
  preserveJourneyNotes,
} from "@/lib/travel/journey-planner";
import { onRequestDestinations } from "@/lib/travel/journey-planner";
import { planningDestinations } from "@/lib/travel/planning-destinations";
import { answerJourneyQuestion } from "@/lib/travel/journey-questions";
import { tripContextSchema } from "@/lib/validation/trip-context";
import {
  loadDestinationPlaces,
  placesConfigured,
  resolveDestination,
} from "@/lib/travel/destination-places";
import { assertJourneyGrounded } from "@/lib/travel/journey-planner";
import {
  JourneyAccessError,
  JourneyConflict,
  listJourneys,
  readJourney,
  previousJourney,
  replayedJourney,
  saveJourney,
  shareJourney,
  appendJourneyConversation,
} from "@/repositories/firebase/journey-repository";

export const maxDuration = 60;
const schema = z.object({
  sessionId: z.string().uuid(),
  planId: z.string().uuid().optional(),
  revision: z.number().int().min(0).default(0),
  requestId: z.string().uuid(),
  action: z.enum([
    "generate",
    "save",
    "replan",
    "share",
    "unshare",
    "choose",
    "shortlist",
    "feedback",
    "discovery",
    "companion",
    "undo",
    "replace",
  ]),
  activityId: z.string().max(320).optional(),
  alternativeId: z.enum(["relaxed", "balanced", "active"]).optional(),
  vacationSelection: vacationSelectionSchema.optional(),
  clearStop: z.string().max(120).optional(),
  feedback: z.enum(["helpful", "needs_work"]).optional(),
  message: z.string().trim().min(1).max(2000).optional(),
  plan: journeyPlanSchema.optional(),
  /** Replan only: the edited trip details. The saved days no longer fit it, so no plan is sent. */
  brief: journeyBriefSchema.optional(),
  conversation: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .max(12)
    .optional(),
  tripContext: tripContextSchema.optional(),
  holidayDiscovery: holidayDiscoverySchema.optional(),
  command: companionCommand.optional(),
  companionRevision: z.number().int().nonnegative().default(0),
  offset: z.number().int().min(0).max(200).default(0),
});
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sessionId = z
      .string()
      .uuid()
      .parse(url.searchParams.get("sessionId"));
    await conversationSession(request, sessionId);
    const id = url.searchParams.get("id");
    return NextResponse.json(
      id
        ? { record: await readJourney(z.string().uuid().parse(id), sessionId) }
        : { records: await listJourneys(sessionId) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Your saved trip could not be opened." },
      { status: 404 },
    );
  }
}
export async function POST(request: Request) {
  const denied = await checkPublicRequest(request);
  if (denied) return denied;
  if (!isFirebaseAdminConfigured)
    return NextResponse.json(
      {
        error:
          "Saved trip planning is being configured. You can still browse TLC’s trips or send a travel brief.",
      },
      { status: 503 },
    );
  try {
    const input = schema.parse(await request.json());
    const session = await conversationSession(request, input.sessionId);
    if (input.action === "generate" && session.status !== "bot")
      return NextResponse.json(
        {
          error:
            "A TLC expert is helping with this conversation. Continue with them in Tara, or start a new planning session once they resume the assistant.",
        },
        { status: 409 },
      );
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    if (
      !(await consumePublicRateLimit(`journey:${input.sessionId}`, 40, 600000))
        .allowed ||
      !(await consumePublicRateLimit(`journey-ip:${ip}`, 80, 600000)).allowed
    )
      return NextResponse.json(
        { error: "Please wait a moment before making more changes." },
        { status: 429 },
      );
    if (input.action === "companion") {
      if (
        process.env.TLC_EXPERIENCE_CATALOGUE !== "true" ||
        !input.planId ||
        !input.command
      )
        throw new JourneyInputError("Trip Companion unavailable.");
      return NextResponse.json(
        await runCompanion({
          ...input,
          command: input.command,
          planId: input.planId,
          org: session.orgId,
        }),
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (input.action === "share" || input.action === "unshare") {
      if (!input.planId) throw new Error("Save the trip first.");
      return NextResponse.json({
        token: await shareJourney(
          input.planId,
          input.sessionId,
          input.revision,
          input.action === "unshare",
        ),
      });
    }
    const current = input.planId
      ? await readJourney(input.planId, input.sessionId)
      : undefined;
    if (current && current.revision !== input.revision) {
      const replayed = await replayedJourney(
        current.id,
        input.sessionId,
        input.requestId,
      );
      if (replayed)
        return NextResponse.json(
          { record: replayed, changes: [] },
          { headers: { "Cache-Control": "no-store" } },
        );
      throw new JourneyConflict(
        "This trip changed in another tab. Reload it before editing.",
      );
    }
    if (current && input.action === "generate" && input.message) {
      const answer = answerJourneyQuestion(input.message, current.plan);
      if (answer) {
        const record = await appendJourneyConversation({
          id: current.id,
          sessionId: input.sessionId,
          revision: current.revision,
          requestId: input.requestId,
          message: input.message,
          answer,
        });
        return NextResponse.json(
          {
            record,
            message: answer,
            question: "",
            suggestions: [],
            changes: [],
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    }
    const content = await getPublicContent();
    if (
      input.action === "discovery" &&
      (!current ||
        session.status !== "bot" ||
        process.env.TLC_EXPERIENCE_CATALOGUE !== "true")
    )
      throw new JourneyInputError("Holiday summary unavailable.");
    let privateDiscovery = current?.holidayDiscovery;
    let plan = input.action === "discovery" ? current?.plan : input.plan;
    let message = "Your changes are saved.";
    let question = "";
    let usedModel = false;
    let suggestions: unknown[] = [];
    let journeys: unknown[] = [];
    let alternatives = current?.alternatives || [];
    let shortlists = current?.shortlists || [];
    let provenance = current?.provenance;
    let catalogue = planningDestinations(content.destinations, content.trips);
    // Stops outside the published collection are vouched for by the saved revision only.
    catalogue = [
      ...catalogue,
      ...onRequestDestinations(current?.plan.brief, catalogue),
    ];
    const personal =
      input.action === "generate" ? await personalClientContext() : null;
    if (input.action === "generate") {
      if (!input.message)
        throw new Error("Tell Tara what you would like to plan.");
      const result = await planJourney(
        input.message,
        catalogue,
        current?.plan,
        {
          hotels: content.hotels,
          explorationNotes: await taraNotebookContext(),
          loadTransfer: loadTransferRoadTravel,
          conversation: current ? undefined : input.conversation,
          tripContext: current ? undefined : input.tripContext,
          ...(placesConfigured()
            ? {
                loadPlaces: loadDestinationPlaces,
                resolvePlace: resolveDestination,
              }
            : {}),
          ...(personal ? { customerContext: personal.context } : {}),
        },
      );
      if (result.destinations) catalogue = result.destinations;
      plan = result.plan;
      message = result.message;
      question = result.question;
      usedModel = result.usedModel;
      suggestions = result.suggestions;
      journeys = result.journeys;
      if (result.plan) {
        alternatives = journeyAlternatives(result.plan, catalogue);
        provenance = {
          ...(result.plan === current?.plan && current?.provenance
            ? current.provenance
            : result.generation!),
          confirmedFields: [
            ...new Set([
              ...(current?.provenance?.confirmedFields || []),
              ...(result.providedFields || []),
            ]),
          ],
          needsChildAges: Boolean(
            result.needsChildAges ||
            (!result.providedFields?.includes("rooms") &&
              current?.provenance?.needsChildAges),
          ),
          places: new Set(
            result.plan.days.flatMap((day) =>
              day.activities
                .filter((activity) => /:p:/.test(activity.sourceId || ""))
                .map((activity) => activity.sourceId),
            ),
          ).size,
          generatedAt: new Date().toISOString(),
        };
      } else if (result.suggestions.length) {
        const ranked = await neuralPlanningSuggestions(
          result.suggestions,
          input.sessionId,
        );
        suggestions = ranked.suggestions;
        return NextResponse.json(
          {
            message,
            question,
            usedModel,
            suggestions,
            recommendation: ranked.recommendation,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    }
    if (input.action === "replan") {
      // Trip details changed the route, length or pace: rebuild the days on the server.
      if (!input.brief || !current) throw new Error("Save the trip first.");
      const rebuilt = await rebuildJourney(
        input.brief,
        catalogue,
        current.plan,
        {
          hotels: content.hotels,
          loadTransfer: loadTransferRoadTravel,
          ...(placesConfigured() ? { loadPlaces: loadDestinationPlaces } : {}),
        },
      );
      plan = completeJourneyDesign(
        rebuilt.plan,
        rebuilt.destinations,
        content.hotels,
      );
      catalogue = rebuilt.destinations;
      message = "Your itinerary has been reshaped to match.";
      alternatives = journeyAlternatives(plan, catalogue);
      provenance = {
        ...rebuilt.generation,
        provider: rebuilt.generation?.provider || "catalogue",
        confirmedFields: Object.keys(input.brief),
        needsChildAges: false,
        places: plan.days
          .flatMap((day) => day.activities)
          .filter((activity) => /:p:/.test(activity.sourceId || "")).length,
        generatedAt: new Date().toISOString(),
      };
    }
    if (
      ["choose", "shortlist", "feedback", "undo", "replace"].includes(
        input.action,
      )
    ) {
      if (!current) throw new JourneyAccessError("Open your saved trip first.");
      plan = current.plan;
      if (input.action === "replace") {
        const day = plan.days.find((item) =>
          item.activities.some(
            (activity) =>
              activity.id === input.activityId &&
              activity.kind === "experience",
          ),
        );
        if (!day)
          throw new JourneyInputError(
            "Choose a sightseeing activity to replace.",
          );
        const destination = catalogue.find(
          (item) => item.slug === day.destinationSlug,
        );
        if (destination && placesConfigured()) {
          const places = await loadDestinationPlaces(destination, [
            ...plan.brief.mustVisit,
            ...plan.brief.themes,
            ...plan.brief.interests,
          ]);
          catalogue = catalogue.map((item) =>
            item.slug === destination.slug ? { ...item, places } : item,
          );
        }
        const used = new Set(
          plan.days.flatMap((item) =>
            item.activities.map((activity) => activity.sourceId),
          ),
        );
        const choices = experienceCatalogue(catalogue).filter(
          (item) =>
            item.destinationSlug === day.destinationSlug && !used.has(item.id),
        );
        const replacement = choices[0];
        if (!replacement)
          throw new JourneyInputError(
            "There are no other sourced suggestions for this stop right now. Add your idea as a note for TLC.",
          );
        plan = {
          ...plan,
          days: plan.days.map((item) => ({
            ...item,
            ...(item.activities.some(
              (activity) => activity.id === input.activityId,
            )
              ? { overview: undefined }
              : {}),
            activities: item.activities.map((activity) =>
              activity.id === input.activityId
                ? {
                    ...activity,
                    title: replacement.title,
                    description: replacement.description,
                    sourceId: replacement.id,
                    planningNote: undefined,
                    timeOfDay: "flexible" as const,
                  }
                : activity,
            ),
          })),
        };
        alternatives = journeyAlternatives(plan, catalogue);
        message = `Replaced that visit with ${replacement.title}. Other days stay as you arranged them.`;
      }
      if (input.action === "choose") {
        const choice = alternatives.find(
          (item) => item.id === input.alternativeId,
        );
        if (!choice)
          throw new JourneyConflict("Generate itinerary options again.");
        const reshaped = await rebuildJourney(
          choice.plan.brief,
          catalogue,
          current.plan,
          {
            hotels: content.hotels,
            loadTransfer: loadTransferRoadTravel,
            ...(placesConfigured()
              ? { loadPlaces: loadDestinationPlaces }
              : {}),
          },
        );
        plan = reshaped.plan;
        catalogue = reshaped.destinations;
        alternatives = journeyAlternatives(plan, catalogue);
        provenance = {
          ...current.provenance,
          ...reshaped.generation,
          provider: reshaped.generation?.provider || "catalogue",
          places: plan.days
            .flatMap((day) => day.activities)
            .filter((activity) => /:p:/.test(activity.sourceId || "")).length,
          confirmedFields: [
            ...new Set([
              ...(current.provenance?.confirmedFields || []),
              "pace",
            ]),
          ],
          generatedAt: new Date().toISOString(),
        };
        message = `Selected “${choice.label}”. Your dates, party and budget are preserved.`;
      }
      if (input.action === "shortlist") {
        if (input.clearStop)
          shortlists = shortlists.filter(
            (item) => item.brief.destinationSlug !== input.clearStop,
          );
        else {
          if (!input.vacationSelection)
            throw new Error("Choose options first.");
          const resolved = await resolveVacationShortlist(
            input.vacationSelection,
          );
          const mismatch = journeyVacationMismatch(
            plan.brief,
            resolved.shortlist.brief,
          );
          if (mismatch) throw new JourneyInputError(mismatch);
          if (
            resolved.shortlist.options.some(
              (option) => option.kind === "flight",
            )
          ) {
            plan = { ...plan, brief: { ...plan.brief, includeFlights: true } };
            alternatives = alternatives.map((item) => ({
              ...item,
              plan: {
                ...item.plan,
                brief: { ...item.plan.brief, includeFlights: true },
              },
            }));
          }
          shortlists = [
            ...shortlists.filter(
              (item) =>
                item.brief.destinationSlug !==
                resolved.shortlist.brief.destinationSlug,
            ),
            resolved.shortlist,
          ];
        }
        message =
          "Your shortlist is saved with this trip and will be included in your quote request.";
      }
      if (input.action === "feedback") {
        if (!input.feedback) throw new Error("Choose feedback first.");
        message = "Thank you. Your feedback has been saved with this plan.";
      }
      if (input.action === "undo") {
        const previous = await previousJourney(
          current.id,
          input.sessionId,
          current.revision,
        );
        plan = previous.plan;
        alternatives = previous.alternatives || [];
        shortlists = previous.shortlists || [];
        provenance = previous.provenance;
        message = "Restored the previous saved version.";
      }
    }
    if (!plan)
      return NextResponse.json({ message, question, usedModel, suggestions });
    if (input.action === "save" && !current)
      throw new JourneyInputError("Open a saved itinerary before editing it.");
    if (input.action === "save" && current) {
      assertJourneyDesignUnchanged(plan, current.plan);
      // Manual notes follow every style. A changed brief invalidates old alternatives.
      alternatives =
        JSON.stringify(current.plan.brief) !== JSON.stringify(plan.brief)
          ? []
          : (current.alternatives || []).map((item) => ({
              ...item,
              plan:
                item.id === plan!.brief.pace
                  ? plan!
                  : preserveJourneyNotes(plan, {
                      ...item.plan,
                      days: item.plan.days.map((day) => ({
                        ...day,
                        activities: day.activities.filter(
                          (activity) => activity.kind !== "note",
                        ),
                      })),
                    }),
            }));
    }
    // Places are only trusted as the server wrote them: in this reply or the saved revision.
    assertJourneyGrounded(
      plan,
      catalogue,
      current
        ? {
            ...current.plan,
            days: [
              ...current.plan.days,
              ...(current.alternatives || []).flatMap((item) => item.plan.days),
            ],
          }
        : undefined,
    );
    const messages = [
      ...(current?.messages || input.conversation || []),
      ...(input.message
        ? [{ role: "user" as const, content: input.message }]
        : []),
      ...(["generate", "replan", "choose", "undo", "replace"].includes(
        input.action,
      )
        ? [{ role: "assistant" as const, content: message }]
        : []),
    ];
    if (
      process.env.TLC_EXPERIENCE_CATALOGUE === "true" &&
      (input.action === "generate" || input.action === "discovery")
    ) {
      const context = {
        destinationSlugs: plan.brief.destinationSlugs,
        ...(plan.brief.startDate ? { startDate: plan.brief.startDate } : {}),
      };
      const updated = discoveryUpdate(
        privateDiscovery,
        input.message ?? "holiday budget",
        context,
        input.holidayDiscovery,
      );
      if (updated) {
        privateDiscovery = updated;
        question = discoveryReply(updated);
      }
    }
    const record = await saveJourney({
      holidayDiscovery: privateDiscovery,
      id: input.planId || input.requestId || randomUUID(),
      sessionId: input.sessionId,
      revision: input.revision,
      requestId: input.requestId,
      plan,
      messages,
      alternatives,
      shortlists,
      provenance,
      feedback: input.feedback,
      event: input.action,
      ...(personal
        ? {
            personalCustomer: {
              id: personal.customerId,
              uid: personal.user.uid,
            },
          }
        : {}),
    });
    const changes = journeyChanges(current?.plan, record.plan);
    if (
      (current?.shortlists?.length || 0) > (record.shortlists?.length || 0) &&
      !["shortlist", "undo"].includes(input.action)
    )
      changes.push(
        "Stays for changed dates or travellers were removed; search again for matching options",
      );
    return NextResponse.json(
      { record, message, question, usedModel, suggestions, journeys, changes },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof JourneyConflict ||
          error instanceof JourneyAccessError ||
          error instanceof JourneyInputError
            ? error.message
            : "We couldn’t save that change. Check your trip details and try again.",
      },
      {
        status:
          error instanceof JourneyConflict
            ? 409
            : error instanceof JourneyAccessError
              ? 404
              : 400,
      },
    );
  }
}
