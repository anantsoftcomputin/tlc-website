import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import {
  journeyPlanSchema,
  publicJourney,
  type JourneyPlan,
  type JourneyRecord,
  type JourneySelection,
  type JourneySnapshot,
  type JourneyAlternative,
  type JourneyProvenance,
  type VacationShortlist,
} from "@tlc/shared";
import { getAdminFirestore } from "@/lib/firebase/admin";
import {
  hydrateHotelOptions,
  persistableHotelOptions,
} from "@/lib/travel/google-hotels";
import {
  persistableJourney,
  hydrateJourneyPlaces,
  googlePlaceId,
} from "@/lib/travel/journey-places";
import {
  compatibleShortlists,
  journeyChanges,
} from "@/lib/travel/journey-experience";
import { conversationSession } from "@/lib/security/conversation-session";

const orgId = process.env.TLC_ORG_ID || "tlc-vacations";
export class JourneyConflict extends Error {}
export class JourneyAccessError extends Error {}
const collection = () => getAdminFirestore().collection("journeyPlans");
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));
function owned(
  data: FirebaseFirestore.DocumentData | undefined,
  sessionId: string,
) {
  if (
    !data ||
    data.orgId !== orgId ||
    data.sessionId !== sessionId ||
    Date.parse(data.expiresAt) <= Date.now()
  )
    throw new JourneyAccessError(
      "This trip is unavailable in this browser session.",
    );
  return data;
}
function project(data: FirebaseFirestore.DocumentData): JourneyRecord {
  return {
    id: data.id,
    revision: data.revision,
    updatedAt: data.updatedAt,
    plan: journeyPlanSchema.parse(data.plan),
    messages: data.messages || [],
    shortlists: data.shortlists || [],
    alternatives: data.alternatives || [],
    ...(data.provenance ? { provenance: data.provenance } : {}),
    ...(data.holidayDiscovery
      ? { holidayDiscovery: data.holidayDiscovery }
      : {}),
    ...(data.feedback ? { feedback: data.feedback } : {}),
    ...(data.shareToken ? { shareToken: data.shareToken } : {}),
  };
}
async function hydrateRecord(record: JourneyRecord) {
  const plans = [
    record.plan,
    ...(record.alternatives || []).map((item) => item.plan),
  ];
  const hydrated = await hydrateJourneyPlaces({
    days: plans.flatMap((plan) => plan.days),
  });
  const privateState =
    process.env.TLC_EXPERIENCE_CATALOGUE === "true"
      ? ((
          await collection()
            .doc(record.id)
            .collection("privateTripCompanions")
            .doc("current")
            .get()
        ).get("state") as JourneyRecord["companionSchedule"])
      : undefined;
  let offset = record.plan.days.length;
  return {
    ...record,
    ...(privateState
      ? {
          companionSchedule: {
            selected: privateState.selected,
            windows: privateState.windows,
          },
        }
      : {}),
    ...(hydrated.dayImages ? { dayImages: hydrated.dayImages } : {}),
    shortlists: await Promise.all(
      (record.shortlists || []).map(async (shortlist) => ({
        ...shortlist,
        options: await hydrateHotelOptions(shortlist.options, shortlist.brief),
      })),
    ),
    plan: { ...record.plan, days: hydrated.days.slice(0, offset) },
    alternatives: (record.alternatives || []).map((item) => {
      const days = hydrated.days.slice(offset, offset + item.plan.days.length);
      offset += item.plan.days.length;
      return { ...item, plan: { ...item.plan, days } };
    }),
  };
}
export async function readJourney(id: string, sessionId: string) {
  return hydrateRecord(
    project(owned((await collection().doc(id).get()).data(), sessionId)),
  );
}
export async function replayedJourney(
  id: string,
  sessionId: string,
  requestId: string,
) {
  const data = owned((await collection().doc(id).get()).data(), sessionId);
  return data.lastRequestId === requestId ? hydrateRecord(project(data)) : null;
}
export async function previousJourney(
  id: string,
  sessionId: string,
  revision: number,
) {
  owned((await collection().doc(id).get()).data(), sessionId);
  const data = (
    await collection()
      .doc(id)
      .collection("revisions")
      .doc(String(revision - 1))
      .get()
  ).data();
  if (!data)
    throw new JourneyConflict("There is no earlier revision to restore.");
  return hydrateRecord(project(owned(data, sessionId)));
}
export async function listJourneys(sessionId: string) {
  const result = await collection()
    .where("sessionId", "==", sessionId)
    .limit(50)
    .get();
  return result.docs
    .filter(
      (doc) =>
        doc.data().orgId === orgId &&
        Date.parse(doc.data().expiresAt) > Date.now(),
    )
    .map((doc) => project(doc.data()))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Conversation-only answers do not create itinerary revisions or invalidate shortlists. */
export async function appendJourneyConversation(input: {
  id: string;
  sessionId: string;
  revision: number;
  requestId: string;
  message: string;
  answer: string;
}) {
  const ref = collection().doc(input.id);
  const record = await getAdminFirestore().runTransaction(
    async (transaction) => {
      const current = owned(
        (await transaction.get(ref)).data(),
        input.sessionId,
      );
      if (current.lastConversationRequestId === input.requestId)
        return project(current);
      if (current.revision !== input.revision)
        throw new JourneyConflict(
          "This trip changed in another tab. Reload it before editing.",
        );
      const update = {
        messages: [
          ...(current.messages || []),
          { role: "user", content: input.message },
          { role: "assistant", content: input.answer },
        ].slice(-24),
        lastConversationRequestId: input.requestId,
        updatedAt: new Date().toISOString(),
      };
      transaction.update(ref, update);
      return project({ ...current, ...update });
    },
  );
  return hydrateRecord(record);
}

export async function saveJourney(input: {
  id: string;
  sessionId: string;
  revision: number;
  requestId: string;
  plan: JourneyPlan;
  messages: JourneyRecord["messages"];
  alternatives?: JourneyAlternative[];
  provenance?: JourneyProvenance;
  shortlists?: VacationShortlist[];
  feedback?: "helpful" | "needs_work";
  holidayDiscovery?: JourneyRecord["holidayDiscovery"];
  event?: string;
  personalCustomer?: { id: string; uid: string };
}) {
  const ref = collection().doc(input.id);
  const saved = await getAdminFirestore().runTransaction(
    async (transaction) => {
      const snapshot = await transaction.get(ref);
      const customerRef = input.personalCustomer
        ? getAdminFirestore()
            .collection("customers")
            .doc(input.personalCustomer.id)
        : undefined;
      const customer = customerRef
        ? await transaction.get(customerRef)
        : undefined;
      const current = snapshot.exists
        ? owned(snapshot.data(), input.sessionId)
        : undefined;
      if (current?.lastRequestId === input.requestId) return project(current);
      if ((current?.revision || 0) !== input.revision)
        throw new JourneyConflict(
          "This trip changed in another tab. Reload it before editing.",
        );
      const expiresAt = new Date(Date.now() + 90 * 86400000).toISOString();
      if (current && process.env.TLC_EXPERIENCE_CATALOGUE === "true") {
        const companion = await transaction.get(
          ref.collection("privateTripCompanions").doc("current"),
        );
        if (companion.exists)
          transaction.update(companion.ref, {
            deleteAfter: Timestamp.fromMillis(Date.parse(expiresAt)),
          });
      }
      const data = json({
        id: input.id,
        orgId,
        sessionId: input.sessionId,
        revision: input.revision + 1,
        holidayDiscovery: input.holidayDiscovery ?? current?.holidayDiscovery,
        plan: persistableJourney(input.plan),
        shortlists: compatibleShortlists(
          input.plan,
          input.shortlists ?? current?.shortlists ?? [],
        ).map((shortlist) => ({
          ...shortlist,
          options: persistableHotelOptions(shortlist.options),
        })),
        alternatives: (input.alternatives ?? current?.alternatives ?? []).map(
          (item: JourneyAlternative) => ({
            ...item,
            plan: persistableJourney(item.plan),
          }),
        ),
        ...(input.provenance || current?.provenance
          ? { provenance: input.provenance || current?.provenance }
          : {}),
        ...(input.feedback || current?.feedback
          ? { feedback: input.feedback || current?.feedback }
          : {}),
        messages: input.messages.slice(-24),
        lastRequestId: input.requestId,
        updatedAt: new Date().toISOString(),
        expiresAt,
        ...(current?.shareToken ? { shareToken: current.shareToken } : {}),
      });
      if (current)
        transaction.set(
          ref.collection("revisions").doc(String(current.revision)),
          {
            ...current,
            deleteAfter: Timestamp.fromMillis(Date.parse(expiresAt)),
          },
        );
      transaction.create(ref.collection("events").doc(input.requestId), {
        orgId,
        sessionId: input.sessionId,
        revision: data.revision,
        type: input.event || "save",
        changes: journeyChanges(current?.plan, input.plan),
        placeIds: [
          ...new Set(
            input.plan.days.flatMap((day) =>
              day.activities
                .map((activity) => googlePlaceId(activity.sourceId))
                .filter(Boolean),
            ),
          ),
        ],
        ...(input.feedback ? { feedback: input.feedback } : {}),
        selectedOptions: data.shortlists.map((item: VacationShortlist) => ({
          searchId: item.searchId,
          optionIds: item.options.map((option) => option.id),
        })),
        createdAt: data.updatedAt,
        deleteAfter: Timestamp.fromMillis(Date.parse(expiresAt)),
      });
      if (
        customerRef &&
        customer?.data()?.orgId === orgId &&
        customer.data()?.communicationPreferences?.personalization === true &&
        input.event === "generate"
      ) {
        transaction.create(
          customerRef.collection("events").doc(`planning-${input.requestId}`),
          {
            id: `planning-${input.requestId}`,
            orgId,
            type: "chatMessage",
            channel: "website",
            ts: data.updatedAt,
            payload: {
              planId: input.id,
              revision: data.revision,
              source: "journey-planner",
            },
            createdAt: data.updatedAt,
            updatedAt: data.updatedAt,
            createdBy: input.personalCustomer!.uid,
            updatedBy: input.personalCustomer!.uid,
            deleteAfter: Timestamp.fromMillis(Date.parse(expiresAt)),
          },
        );
      }
      transaction.set(ref, {
        ...data,
        deleteAfter: Timestamp.fromMillis(Date.parse(expiresAt)),
      });
      return project(data);
    },
  );
  return hydrateRecord(saved);
}
export async function shareJourney(
  id: string,
  sessionId: string,
  revision: number,
  remove = false,
) {
  const ref = collection().doc(id);
  return getAdminFirestore().runTransaction(async (transaction) => {
    const data = owned((await transaction.get(ref)).data(), sessionId);
    if (data.revision !== revision)
      throw new JourneyConflict("Reload the latest trip before sharing.");
    const token = data.shareToken || randomBytes(24).toString("hex");
    const shareRef = getAdminFirestore()
      .collection("journeyShares")
      .doc(createHash("sha256").update(token).digest("hex"));
    if (remove) {
      transaction.delete(shareRef);
      transaction.update(ref, { shareToken: null });
      return null;
    }
    transaction.set(shareRef, {
      orgId,
      planId: id,
      revision,
      view: publicJourney(
        persistableJourney(journeyPlanSchema.parse(data.plan)),
      ),
      expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
      deleteAfter: Timestamp.fromMillis(Date.now() + 30 * 86400000),
    });
    transaction.update(ref, { shareToken: token });
    return token;
  });
}
export async function readSharedJourney(token: string) {
  if (!/^[a-f0-9]{48}$/.test(token)) return null;
  const data = (
    await getAdminFirestore()
      .collection("journeyShares")
      .doc(createHash("sha256").update(token).digest("hex"))
      .get()
  ).data();
  return data?.orgId === orgId && Date.parse(data.expiresAt) > Date.now()
    ? await hydrateJourneyPlaces(data.view as ReturnType<typeof publicJourney>)
    : null;
}
export async function resolveJourney(
  request: Request,
  selection: JourneySelection,
): Promise<JourneySnapshot> {
  await conversationSession(request, selection.sessionId);
  const saved = await readJourney(selection.planId, selection.sessionId);
  if (saved.revision !== selection.revision)
    throw new JourneyConflict(
      "Your itinerary changed. Reload it before requesting a quote.",
    );
  return {
    planId: saved.id,
    revision: saved.revision,
    plan: persistableJourney(saved.plan),
    shortlists: saved.shortlists || [],
  };
}
