import type { PlanningDestination } from "../journey-planner";

// Regression fixture only; production planning resolves destinations dynamically. Sources reviewed 4 December 2026.
// No hotel, ticket, meal, safari or transport is included by these suggestions.
export const rajasthanPlanningGuides: PlanningDestination[] = [
  {
    slug: "jaipur",
    name: "Jaipur",
    parentSlug: "rajasthan",
    country: "India",
    image: "/images/destinations/rajasthan.jpg",
    description: "Palaces, forts and the streets of the Pink City.",
    styles: ["Culture", "Honeymoon"],
    experiences: [
      {
        title: "Amber Fort",
        signature: true,
        note: "Explore the fort's courtyards and palace architecture. Keep time for the approach and walking; choose access arrangements to suit your comfort.",
      },
      {
        title: "City Palace and Jantar Mantar",
        note: "Pair the palace visit with the observatory in the city centre rather than crossing the city between visits.",
      },
      {
        title: "Hawa Mahal photo stop",
        note: "Enjoy the palace façade as a separate photo stop while exploring the old city. An interior visit can be discussed if you want more time here.",
      },
      {
        title: "Nahargarh Fort viewpoint",
        note: "Consider a late-afternoon outing for views over Jaipur. Confirm access hours before planning around sunset, and leave the rest of the evening unhurried.",
      },
      {
        title: "Jal Mahal photo stop",
        note: "Pause for views of the palace from the lakeside; this suggestion does not include entering the palace.",
      },
    ],
    sources: [
      {
        title: "Jaipur sightseeing · Rajasthan Tourism",
        url: "https://www.tourism.rajasthan.gov.in/jaipur.html",
      },
    ],
  },
  {
    slug: "jodhpur",
    name: "Jodhpur",
    parentSlug: "rajasthan",
    country: "India",
    image: "",
    description: "Fort views and old-city discovery in the Blue City.",
    styles: ["Culture", "Honeymoon"],
    experiences: [
      {
        title: "Mehrangarh Fort",
        signature: true,
        note: "Make the fort and its museum the focus of a heritage outing. Leave time to enjoy the views rather than rushing through the galleries.",
      },
      {
        title: "Jaswant Thada",
        note: "Consider the marble memorial alongside a Mehrangarh outing. Allow a quiet pause in its grounds.",
      },
      {
        title: "Toorji ka Jhalra",
        note: "Explore the historic stepwell area as an old-city stop, with time to wander at your own pace.",
      },
      {
        title: "Umaid Bhawan Palace museum",
        note: "Consider the publicly accessible museum as a separate visit; this does not imply access to hotel or private residential areas.",
      },
    ],
    sources: [
      {
        title: "Jodhpur sightseeing · Rajasthan Tourism",
        url: "https://www.tourism.rajasthan.gov.in/jodhpur.html",
      },
    ],
  },
  {
    slug: "udaipur",
    name: "Udaipur",
    parentSlug: "rajasthan",
    country: "India",
    image: "",
    description: "Palace visits and unhurried time around the lakes.",
    styles: ["Culture", "Honeymoon", "Nature"],
    experiences: [
      {
        title: "City Palace, Udaipur",
        note: "Spend an unhurried part of the day exploring the palace complex before continuing to the lake area.",
      },
      {
        title: "Lake Pichola",
        signature: true,
        note: "Enjoy the lake setting and consider a boat outing if you wish. Boat type, operating conditions, departure time and charges need checking; a private boat is not assumed.",
      },
      {
        title: "Saheliyon ki Bari",
        note: "Add a leisurely garden visit to the day, with room to pause rather than treating it as a quick photograph stop.",
      },
      {
        title: "Bagore ki Haveli",
        note: "Consider the lakeside haveli as a cultural stop. If you want to see a performance, ask TLC to check its programme and tickets for your date.",
      },
      {
        title: "Fateh Sagar Lake",
        note: "Leave time by the lake for a gentle walk and an easy evening together.",
      },
    ],
    sources: [
      {
        title: "Udaipur sightseeing · Rajasthan Tourism",
        url: "https://www.tourism.rajasthan.gov.in/udaipur.html",
      },
    ],
  },
  {
    slug: "jaisalmer",
    name: "Jaisalmer",
    parentSlug: "rajasthan",
    country: "India",
    image: "",
    description: "The Golden City's heritage and an optional desert excursion.",
    styles: ["Culture", "Adventure", "Honeymoon"],
    experiences: [
      {
        title: "Jaisalmer Fort",
        signature: true,
        note: "Explore the fort and its lanes on a dedicated heritage outing, allowing time to wander rather than rushing straight through.",
      },
      {
        title: "Patwon ki Haveli",
        note: "Look closely at the carved architecture on an old-city heritage visit.",
      },
      {
        title: "Gadisar Lake",
        note: "Keep some time for the lakeside setting. Any boating depends on local operations and is an optional extra.",
      },
      {
        title: "Sam Sand Dunes",
        signature: true,
        note: "Reserve the afternoon and evening for a desert excursion outside the city. A camel ride, camp dinner or overnight tent stay must be selected and confirmed separately; an excursion alone does not change your hotel night.",
      },
    ],
    sources: [
      {
        title: "Jaisalmer sightseeing · Rajasthan Tourism",
        url: "https://www.tourism.rajasthan.gov.in/jaisalmer.html",
      },
    ],
  },
];
