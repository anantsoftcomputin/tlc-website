import { journeyDates } from "../travel/journey-dates";
import {
  discoveryInterests,
  holidayBalance,
  holidayDiscoverySchema,
  type HolidayDiscovery,
  type JourneyBrief,
} from "@tlc/shared";
const number =
  "(?:₹|INR|Rs\\.?)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(lakhs?|lacs?|k|thousand)?";
function amount(m: RegExpMatchArray | null) {
  if (!m) return undefined;
  return (
    Number(m[1].replaceAll(",", "")) *
    (/^(lakh|lac)/i.test(m[2] || "") ? 100000 : m[2] ? 1000 : 1)
  );
}
const currency = (n: number) => "₹" + new Intl.NumberFormat("en-IN").format(n);
const labels = {
  flightPlanned: "(?:planned flight cost|flight allowance)",
  hotelPlanned: "(?:planned hotel cost|hotel allowance)",
  outstanding: "(?:outstanding|still owe)",
  total:
    "(?:total (?:holiday |trip )?budget|overall budget|budget ceiling|my budget)",
  combinedPaid: "(?:already spent|spent|paid in total|combined cost)",
  flightPaid: "(?:flights?|airfare)",
  hotelPaid: "(?:hotels?|accommodation)",
  meals: "(?:meals?|food)",
  transport: "(?:local transport(?:ation)?|transfers?)",
  insurance: "(?:travel insurance|insurance)",
  reserve: "(?:emergency reserve|reserve|buffer)",
};
export function discoveryUpdate(
  previous: HolidayDiscovery | undefined,
  message: string,
  context: Partial<JourneyBrief>,
  edit?: HolidayDiscovery,
) {
  const reset =
    /^(?:start (?:a )?new (?:holiday|trip)|reset (?:my )?holiday budget)[.!]?$/i.test(
      message.trim(),
    );
  if (
    !previous &&
    !edit &&
    !reset &&
    !(
      context.destinationSlugs?.length &&
      /(?:trip|holiday|vacation|itinerary)\b/i.test(message) &&
      /\b(?:adults?|children|solo|couple|nights?|days?)\b/i.test(message)
    ) &&
    !/holiday budget|total budget|already booked|budget planning|family (?:trip|holiday)|with (?:my |our )?(?:family|children)|booked (?:my |our )?(?:flights|hotels)/i.test(
      message,
    )
  )
    return null;
  const d: HolidayDiscovery = { ...(reset ? {} : previous) };
  if (
    !edit &&
    /^(?:what (?:if|would|does|is)|how (?:much|many)|can (?:i|we|you)|would |could |is it )/i.test(
      message.trim(),
    ) &&
    message.trim().endsWith("?")
  )
    return previous ?? null;
  if (!reset) {
    const suppliedDates = journeyDates(message);
    if (suppliedDates.startDate) {
      d.departure = suppliedDates.startDate;
      if (suppliedDates.nights)
        d.returnDate = new Date(
          Date.parse(d.departure) + suppliedDates.nights * 86400000,
        )
          .toISOString()
          .slice(0, 10);
    }
    if (previous && /^(?:skip|skip this|later)[.!]?$/i.test(message.trim())) {
      const question = discoveryReply(previous);
      const key = question.includes("set aside")
        ? "allocations"
        : question.includes("enjoy?")
          ? "interests"
          : undefined;
      if (key) d.skipped = [...new Set([...(d.skipped ?? []), key] as const)];
    }
    if (
      previous &&
      /^(?:no|neither)[.!]?$/i.test(message.trim()) &&
      (!d.flight || !d.hotel)
    ) {
      d.flight = "unbooked";
      d.hotel = "unbooked";
    }
    if (
      previous &&
      /^yes[,!. ]*$/i.test(message.trim()) &&
      !d.flight &&
      !d.hotel
    ) {
      d.flight = "booked";
      d.hotel = "booked";
    }
    const bare = message.trim().match(new RegExp("^" + number + "[.!]?$", "i"));
    if (bare && previous) {
      if (d.total === undefined) d.total = amount(bare);
      else if (!d.combinedPaid && holidayBalance(d).paid === null)
        d.combinedPaid = amount(bare);
    }

    if (
      context.destinationSlugs?.length &&
      (!d.destination ||
        context.destinationSlugs.some((slug) =>
          message.toLowerCase().includes(slug.replaceAll("-", " ")),
        ))
    )
      d.destination = context.destinationSlugs.join(", ");
    if (context.startDate && !d.departure) d.departure = context.startDate;
    // Only trust explicitly supplied party figures; planner defaults are not traveller statements.
    const adults = message.match(/\b(\d+|two|one) adults?\b/i),
      kids = message.match(/\b(\d+|two|one) (?:children|kids?)\b/i);
    const count = (s: string) =>
      s.toLowerCase() === "two" ? 2 : s.toLowerCase() === "one" ? 1 : Number(s);
    if (
      /\b(?:travelling solo|traveling solo|solo (?:trip|holiday)|just me)\b/i.test(
        message,
      )
    ) {
      d.adults = 1;
      d.childCount = 0;
    }
    if (/\b(?:no (?:kids|children)|adults only)\b/i.test(message))
      d.childCount = 0;
    if (adults) d.adults = count(adults[1]);
    if (kids) d.childCount = count(kids[1]);
    const ages = message.match(
      /(?:children(?:'s)? ages?(?: are)?|kids? aged?|children aged?|aged?|ages?)\s*[:=]?\s*(\d{1,2}(?:\s*(?:,|and|&)\s*\d{1,2})*)/i,
    );
    if (ages) {
      d.ages = ages[1].match(/\d+/g)!.map(Number);
      d.childCount = d.ages.length;
    }
    const dates = message.match(/\b20\d\d-\d\d-\d\d\b/g);
    if (dates?.length) {
      d.departure = dates[0];
      if (dates[1]) d.returnDate = dates[1];
    }
    if (
      /(?:yes[, ]+both|both (?:are )?booked|booked (?:our |my )?flights? and (?:hotels?|accommodation))/i.test(
        message,
      )
    ) {
      d.flight = "booked";
      d.hotel = "booked";
    }
    if (/(?:neither|nothing (?:is )?booked)/i.test(message)) {
      d.flight = "unbooked";
      d.hotel = "unbooked";
      delete d.combinedPaid;
      delete d.flightPaid;
      delete d.hotelPaid;
    }
    for (const [k, term] of [
      ["flight", "flights?"],
      ["hotel", "(?:hotels?|accommodation)"],
    ] as const) {
      if (
        new RegExp(
          "(?:haven[’']t|have not|never) booked (?:our |my |the )?" + term,
          "i",
        ).test(message) ||
        new RegExp(term + " (?:are |is )?(?:not booked|unbooked)", "i").test(
          message,
        )
      )
        d[k] = "unbooked";
      else if (
        new RegExp(
          "(?:booked (?:our |my )?" +
            term +
            "|" +
            term +
            " (?:are |is )?(?:already )?booked)",
          "i",
        ).test(message)
      )
        d[k] = "booked";
    }
    if (!/\b(?:USD|THB|EUR|GBP|dollars?|baht)\b|[$€£]/i.test(message)) {
      for (const [k, label] of Object.entries(labels) as [
        keyof typeof labels,
        string,
      ][]) {
        const suffix =
          "\\s*(?:(?:is|was|are|cost|of|around|at|to|paid)\\s+|[:=]\\s*)?";
        const m = message.match(new RegExp(label + suffix + number, "i"));
        const reverse =
          k === "combinedPaid"
            ? null
            : message.match(
                new RegExp(number + "\\s+(?:for|on|towards)\\s+" + label, "i"),
              );
        const n = amount(m ?? reverse);
        if (n !== undefined) {
          if (
            k === "combinedPaid" &&
            /(?:on|for) (?:our |my )?(?:flights?|hotels?)\b/i.test(message) &&
            !/combined|in total/i.test(message)
          )
            continue;
          if (k === "combinedPaid") {
            delete d.flightPaid;
            delete d.hotelPaid;
          }
          d[k] = n;
        }
      }
    }
    if (
      /(?:total|overall|whole.trip) budget|budget for (?:us all|the family)|whole (?:holiday|trip)/i.test(
        message,
      )
    )
      d.scope = "whole-trip";
    if (
      /(?:only (?:for )?(?:experiences|activities)|(?:experiences|activities)[ -]only)/i.test(
        message,
      )
    )
      d.scope = "experiences-only";
    if (/strict|hard (?:limit|maximum)/i.test(message)) d.strict = true;
    else if (/flexible budget/i.test(message)) d.strict = false;
    if (/avoid (?:the )?crowds|less crowded|quiet(?:er)?/i.test(message))
      d.preferQuiet = true;
    if (/rest breaks|balanced pace/i.test(message)) d.restBreaks = true;
    if (/insurance assistance|help with (?:travel )?insurance/i.test(message))
      d.insuranceHelp = true;
    const interests = discoveryInterests.filter(
      (s) =>
        message.toLowerCase().includes(s.toLowerCase()) &&
        !message.toLowerCase().includes("avoid " + s.toLowerCase()),
    );
    if (interests.length) d.interests = interests;
  }
  const state = holidayDiscoverySchema.parse(edit ?? d);
  if (
    state.departure &&
    state.returnDate &&
    state.departure >= state.returnDate
  )
    throw new Error("Return must follow departure.");
  if (
    state.ages &&
    state.childCount !== undefined &&
    state.childCount !== state.ages.length
  )
    delete state.ages;
  if (state.flight === "unbooked") delete state.flightPaid;
  if (state.hotel === "unbooked") delete state.hotelPaid;
  if (
    state.combinedPaid !== undefined &&
    state.flightPaid !== undefined &&
    state.hotelPaid !== undefined
  ) {
    if (edit && state.combinedPaid !== state.flightPaid + state.hotelPaid)
      throw new Error(
        "Choose a combined payment or enter the matching flight and hotel amounts.",
      );
    delete state.combinedPaid;
  }
  return state;
}
export function discoveryReply(d: HolidayDiscovery) {
  const b = holidayBalance(d),
    answers = [];
  if (
    d.departure &&
    d.returnDate &&
    d.departure.slice(0, 4) !== d.returnDate.slice(0, 4) &&
    d.departure.slice(5) <= "12-25" &&
    d.returnDate.slice(5) >= "01-01"
  )
    answers.push("Your dates cover Christmas and New Year.");
  if (d.destination) answers.push("Planning for " + d.destination + ".");
  if (d.total !== undefined)
    answers.push(
      "Your " +
        (d.scope === "experiences-only" ? "experience" : "holiday") +
        " budget is " +
        currency(d.total) +
        ".",
    );
  if (d.scope !== "experiences-only" && b.afterBookings !== null)
    answers.push(
      currency(b.afterBookings) + " remains after reported bookings.",
    );
  if (b.available !== null)
    answers.push(
      b.available >= 0
        ? currency(b.available) + " is available for experiences."
        : "Your allocations exceed the budget by " +
            currency(-b.available) +
            ".",
    );
  if (
    d.childCount &&
    d.ages?.length &&
    b.available !== null &&
    !d.interests?.length
  )
    answers.push(
      "I’ll use the children’s ages to check admission rules and leave time for breaks.",
    );
  const question = !d.destination
    ? "Where would you like to travel?"
    : !d.flight || !d.hotel
      ? "Have you booked your flights and accommodation?"
      : d.total === undefined
        ? "What budget would you like me to work with?"
        : !d.scope
          ? "Does that cover the whole holiday or only experiences?"
          : d.scope === "whole-trip" && b.paid === null
            ? "How much have you already spent on the booked services?"
            : d.scope === "whole-trip" &&
                ((d.flight === "unbooked" && d.flightPlanned === undefined) ||
                  (d.hotel === "unbooked" && d.hotelPlanned === undefined))
              ? "What flight or hotel allowance should we protect for services still to book?"
              : d.scope === "whole-trip" &&
                  b.available === null &&
                  !d.skipped?.includes("allocations")
                ? "How much shall we set aside for meals, local transport, insurance and an emergency reserve?"
                : !d.departure || !d.returnDate
                  ? "What are your departure and return dates?"
                  : !d.adults || d.childCount === undefined
                    ? "How many adults and children will travel?"
                    : d.childCount && !d.ages
                      ? "What are the children’s ages so I can check admission rules?"
                      : !d.interests?.length &&
                          !d.skipped?.includes("interests")
                        ? "Which experiences would your family enjoy?"
                        : "Your trip choices are ready. Continue planning or edit an answer below.";
  return [...answers, question].join(" ");
}

export function discoveryTripContext(
  d: HolidayDiscovery,
  existing: Partial<JourneyBrief>,
) {
  const brief = { ...existing };
  if (
    d.destination &&
    !brief.destinationSlugs?.includes(d.destination.toLowerCase())
  )
    brief.requestedDestinations = [d.destination];
  if (d.departure) brief.startDate = d.departure;
  if (d.departure && d.returnDate) {
    const nights =
      (Date.parse(d.returnDate) - Date.parse(d.departure)) / 86400000;
    if (nights > 0 && nights <= 30) brief.nights = nights;
  }
  if (
    d.adults &&
    d.adults <= 8 &&
    d.childCount !== undefined &&
    (d.ages?.length ?? 0) === d.childCount &&
    d.childCount <= 4
  )
    brief.rooms = [{ adults: d.adults, childrenAges: d.ages ?? [] }];
  if (d.scope === "whole-trip" && d.total) brief.budget = d.total;
  if (d.flight === "booked") brief.includeFlights = false;
  if (d.restBreaks) brief.pace = "relaxed";
  if (d.preferQuiet)
    brief.avoid = [
      ...new Set([...(brief.avoid ?? []), "excessive crowds"]),
    ].slice(0, 8);
  if (d.interests?.length) brief.themes = d.interests.slice(0, 6);
  return brief;
}
