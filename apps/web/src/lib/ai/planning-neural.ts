import "server-only";
import { createHash } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { currentPatternOffer, offerFeatures } from "@tlc/shared";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { personalClientContext } from "@/lib/personalization/client-context";
import type { DestinationSuggestion } from "@/lib/travel/journey-planner";

export function eligiblePlanningModel(
  model: FirebaseFirestore.DocumentData | undefined,
  orgId: string,
) {
  return (
    model?.activationEligible === true &&
    model.datasetVersion === "event-time-v2" &&
    model.kind === "two-tower-multitask" &&
    typeof model.storagePath === "string" &&
    model.storagePath.startsWith("models/" + orgId + "/")
  );
}

/** Reuse scores from the real 120/48 two-tower model, independently of the chat model.
 * Current query constraints choose the destinations first. Neural scores only reorder them.
 * Exposures are captured for consented clients even during rules-based cold start.
 */
export async function neuralPlanningSuggestions(
  suggestions: DestinationSuggestion[],
  sessionId: string,
) {
  const fallback = {
    suggestions,
    recommendation: { method: "rules" as const },
  };
  if (!suggestions.length) return fallback;
  try {
    const personal = await personalClientContext();
    if (!personal) return fallback;
    const db = getAdminFirestore();
    const orgId = personal.user.orgId;
    const [models, scores, customer, offers] = await Promise.all([
      db
        .collection("models")
        .where("orgId", "==", orgId)
        .where("status", "==", "active")
        .limit(1)
        .get(),
      db
        .collection("propensity")
        .where("orgId", "==", orgId)
        .where("customerId", "==", personal.customerId)
        .limit(100)
        .get(),
      db.collection("customers").doc(personal.customerId).get(),
      db
        .collection("offers")
        .where("orgId", "==", orgId)
        .where("status", "==", "active")
        .limit(100)
        .get(),
    ]);
    const data = customer.data();
    if (
      data?.orgId !== orgId ||
      data.communicationPreferences?.personalization !== true
    )
      return fallback;
    const model = models.docs[0]?.data();
    const eligible = eligiblePlanningModel(model, orgId);
    const version = eligible
      ? String(model?.version || models.docs[0].id)
      : "rules-v1";
    const freshness = Math.max(
      Date.now() - 86400000,
      Date.parse(data.featureStore?.generatedAt || "1970-01-01"),
      Date.parse(data.communicationPreferencesConfirmedAt || "1970-01-01"),
      Date.parse(data.lastFeedbackAt || "1970-01-01"),
    );
    const usable = scores.docs
      .map((doc) => doc.data())
      .filter(
        (score) =>
          eligible &&
          score.modelVersion === version &&
          Date.parse(score.computedAt) >= freshness &&
          Number.isFinite(score.score) &&
          score.score >= 0 &&
          score.score <= 100 &&
          Date.parse(score.computedAt) <= Date.now(),
      );
    const matches = suggestions.map((suggestion) => {
      const choices = offers.docs
        .filter(
          (doc) =>
            currentPatternOffer(
              doc.data() as Parameters<typeof currentPatternOffer>[0],
            ) &&
            doc
              .data()
              .destinations.some((destination: string) =>
                [suggestion.slug, suggestion.name.toLowerCase()].includes(
                  destination.toLowerCase(),
                ),
              ),
        )
        .map((doc) => {
          const offer = doc.data();
          const score = usable.find(
            (score) =>
              score.offerId === doc.id &&
              Date.parse(score.computedAt) >=
                Date.parse(offer.updatedAt || "1970-01-01"),
          );
          return { id: doc.id, offer, score };
        })
        .sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1));
      return { suggestion, best: choices[0] };
    });
    // Unscored destinations must not be silently penalised by missing model evidence.
    const neural =
      matches.length > 1 && matches.every((item) => item.best?.score);
    const ordered = neural
      ? [...matches].sort((a, b) => b.best!.score!.score - a.best!.score!.score)
      : matches;
    const displayed = ordered.map(({ suggestion, best }) =>
      best
        ? {
            ...suggestion,
            reason: `${suggestion.reason} · TLC idea: ${String(best.offer.title).slice(0, 120)} (${best.offer.priceBand} style). Dates and full price confirmed by TLC.`,
          }
        : suggestion,
    );
    const values = data.featureStore?.values;
    if (
      data.modelTrainingAllowed === true &&
      data.featureStore?.version === "history-v2" &&
      Array.isArray(values) &&
      values.length === 120 &&
      values.every(Number.isFinite)
    ) {
      const capturedAt = new Date().toISOString();
      // First-display creation is idempotent; do not rewrite event-time features on later visits.
      for (const { suggestion, best } of ordered) {
        if (!best) continue;
        const id = createHash("sha256")
          .update(`${orgId}:${personal.customerId}:${sessionId}:${best.id}`)
          .digest("hex");
        const ref = db.collection("planningExposures").doc(id);
        await db.runTransaction(async (tx) => {
          const [existing, currentCustomer] = await Promise.all([
            tx.get(ref),
            tx.get(customer.ref),
          ]);
          if (
            existing.exists ||
            currentCustomer.data()?.modelTrainingAllowed !== true ||
            currentCustomer.data()?.communicationPreferences
              ?.personalization !== true
          )
            return;
          tx.create(ref, {
            orgId,
            customerId: personal.customerId,
            sessionId,
            destinationSlug: suggestion.slug,
            offerId: best.id,
            modelVersion: neural ? version : "rules-v1",
            exposureKind: "destination-with-offer",
            createdAt: capturedAt,
            trainingSnapshot: {
              version: "event-time-v2",
              customer: values,
              offer: offerFeatures({
                destinations: best.offer.destinations,
                priceBand: best.offer.priceBand,
                type: best.offer.type,
                exclusive: best.offer.exclusive,
              }),
              capturedAt,
              modelTrainingAllowed: true,
              averageSpend: Number(data.profile?.avgSpend || 0),
            },
            deleteAfter: Timestamp.fromMillis(Date.now() + 400 * 86400000),
          });
        });
      }
      // No raw chat, Google content or contact details are included in training snapshots.
    }
    return {
      suggestions: displayed,
      recommendation: neural
        ? { method: "neural" as const, model: version }
        : { method: "rules" as const },
    };
  } catch {
    return fallback;
  }
}

/** Form contact details never prove ownership of a learning profile. */
export async function planningExposureIds(
  sessionId: string,
  destinationSlugs: string[],
) {
  const personal = await personalClientContext();
  if (!personal) return [];
  const db = getAdminFirestore();
  const customer = (
    await db.collection("customers").doc(personal.customerId).get()
  ).data();
  if (
    customer?.orgId !== personal.user.orgId ||
    customer.modelTrainingAllowed !== true
  )
    return [];
  const rows = await db
    .collection("planningExposures")
    .where("orgId", "==", personal.user.orgId)
    .where("sessionId", "==", sessionId)
    .where("customerId", "==", personal.customerId)
    .limit(20)
    .get();
  return rows.docs
    .filter(
      (doc) =>
        doc.data().exposureKind !== "trip-experience" &&
        destinationSlugs.includes(doc.data().destinationSlug) &&
        !doc.data().quoteRequestedAt,
    )
    .map((doc) => doc.id);
}
