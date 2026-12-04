import { getSessionUser } from "@/lib/auth/session";
import { planningExposureIds } from "@/lib/ai/planning-neural";
import { NextResponse } from "next/server";
import { journeyVacationMismatch } from "@tlc/shared";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import {
  consumePublicRateLimit as consumeRateLimit,
  checkPublicRequest,
} from "@/lib/security/public-request";
import { inquirySchema } from "@/lib/validation/inquiry";
import { FirestoreInquiryRepository } from "@/repositories/firebase/firestore-inquiry-repository";
import { resolveVacationShortlist } from "@/repositories/firebase/vacation-repository";
import { resolveJourney } from "@/repositories/firebase/journey-repository";

const repository = new FirestoreInquiryRepository();

export async function POST(request: Request) {
  const denied = await checkPublicRequest(request);
  if (denied) return denied;
  const forwardedFor = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  const clientKey = forwardedFor || "unknown";
  const rateLimit = await consumeRateLimit(clientKey);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } },
    );
  }

  try {
    const body: unknown = await request.json();
    const result = inquirySchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          error: "Please check the highlighted information.",
          issues: result.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    if (
      (result.data.journeySelection ||
        new URL(request.url).pathname === "/api/concierge/plan/quote") &&
      !(await getSessionUser())
    ) {
      return NextResponse.json(
        {
          error:
            "Please log in or create an account before requesting your itinerary quote.",
          code: "login-required",
        },
        { status: 401 },
      );
    }

    if (!isFirebaseAdminConfigured) {
      return NextResponse.json(
        {
          error:
            "Online enquiries are being configured. Please contact TLC by WhatsApp or phone.",
        },
        { status: 503 },
      );
    }

    const attribution = Object.fromEntries(
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]
        .map((key) => [key, request.headers.get(`x-${key.replace("_", "-")}`)])
        .filter((entry): entry is [string, string] => Boolean(entry[1])),
    );

    let journey;
    if (result.data.journeySelection) {
      if (!result.data.intelligence?.permissions.serviceContact)
        return NextResponse.json(
          { error: "Please agree to a response about this trip." },
          { status: 400 },
        );
      try {
        journey = await resolveJourney(request, result.data.journeySelection);
      } catch {
        return NextResponse.json(
          {
            error:
              "Please reload your saved itinerary before requesting a quote.",
          },
          { status: 400 },
        );
      }
    }
    let vacation;
    if (result.data.vacationSelection) {
      try {
        vacation = await resolveVacationShortlist(
          result.data.vacationSelection,
        );
      } catch {
        return NextResponse.json(
          {
            error:
              "Your selected options are unavailable or the search expired. Please find options again.",
          },
          { status: 400 },
        );
      }
    }
    if (journey && vacation) {
      const mismatch = journeyVacationMismatch(
        journey.plan.brief,
        vacation.shortlist.brief,
      );
      if (mismatch)
        return NextResponse.json({ error: mismatch }, { status: 400 });
    }
    const vacations = [];
    for (const saved of journey?.shortlists || []) {
      try {
        const resolved = await resolveVacationShortlist({
          searchId: saved.searchId,
          optionIds: saved.options.map((option) => option.id),
        });
        const mismatch = journeyVacationMismatch(
          journey!.plan.brief,
          resolved.shortlist.brief,
        );
        if (mismatch) throw new Error(mismatch);
        vacations.push(resolved);
      } catch {
        return NextResponse.json(
          {
            error:
              "A saved shortlist needs refreshing. Open Stays & flights and search again, or remove that shortlist before requesting a quote.",
          },
          { status: 400 },
        );
      }
    }
    if (vacation) {
      const index = vacations.findIndex(
        (item) =>
          item.shortlist.brief.destinationSlug ===
          vacation!.shortlist.brief.destinationSlug,
      );
      if (index >= 0) vacations[index] = vacation;
      else vacations.push(vacation);
    }
    if (journey) journey.shortlists = vacations.map((item) => item.shortlist);
    const exposureIds =
      journey && result.data.journeySelection
        ? await planningExposureIds(
            result.data.journeySelection.sessionId,
            journey.plan.brief.destinationSlugs,
          ).catch(() => [])
        : [];
    const inquiry = await repository.create(result.data, {
      vacation: vacations[0],
      vacations,
      journey,
      planningExposureIds: exposureIds,
      idempotencyKey:
        request.headers.get("Idempotency-Key")?.slice(0, 128) || undefined,
      userAgent: request.headers.get("user-agent") || undefined,
      attribution,
    });

    return NextResponse.json(
      {
        ok: true,
        inquiryId: inquiry.id,
        message: "Your request is now with the TLC planning desk.",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error(
      "Inquiry submission failed",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json(
      {
        error:
          "We couldn't save your request. Please try WhatsApp or call TLC.",
      },
      { status: 500 },
    );
  }
}
