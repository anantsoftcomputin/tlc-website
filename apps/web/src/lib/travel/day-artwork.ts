import type { JourneyPlan } from "@tlc/shared";
export type DayArtwork = {
  src: string;
  alt: string;
  label: string;
  attributions?: { displayName: string; uri?: string }[];
};
const bangkokPlaces = [
  {
    pattern: /Grand Palace|Temple of the Emerald Buddha/i,
    src: "/images/bangkok-palace.jpg",
    alt: "Wat Phra Kaew, Grand Palace",
    author: "Preecha.MJ",
    uri: "https://commons.wikimedia.org/wiki/File:0005574_-_Wat_Phra_Kaew_006.jpg",
    license: "CC BY-SA 4.0",
    licenseUri: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    pattern: /SEA LIFE Bangkok|Siam Ocean World/i,
    src: "/images/bangkok-aquarium.jpg",
    alt: "SEA LIFE Bangkok",
    author: "Sirichon",
    uri: "https://commons.wikimedia.org/wiki/File:Inside_the_Sea_Life.jpg",
    license: "CC BY-SA 4.0",
    licenseUri: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    pattern: /Safari World/i,
    src: "/images/bangkok-giraffes.jpg",
    alt: "Giraffes at Safari World",
    author: "XerxesII",
    uri: "https://commons.wikimedia.org/wiki/File:Giraffes-_safari-_bangkok.JPG",
    license: "CC BY-SA 4.0",
    licenseUri: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    pattern: /Yaowarat|Chinatown Bangkok/i,
    src: "/images/bangkok-chinatown.jpg",
    alt: "Yaowarat Road at night",
    author: "Ninara",
    uri: "https://commons.wikimedia.org/wiki/File:Yaowarat_at_night_(32455695783).jpg",
    license: "CC BY 2.0",
    licenseUri: "https://creativecommons.org/licenses/by/2.0/",
  },
];
export function dayArtwork(
  day: JourneyPlan["days"][number],
  destinations: Record<string, string> = {},
): DayArtwork {
  const copy = [
    day.title,
    ...day.activities.filter((a) => a.kind !== "note").map((a) => a.title),
  ].join(" ");
  if (/bangkok/i.test(`${day.destinationSlug} ${copy}`)) {
    const place = bangkokPlaces.find(({ pattern }) => pattern.test(copy));
    if (place)
      return {
        src: place.src,
        alt: place.alt,
        label: place.alt,
        attributions: [
          { displayName: place.author, uri: place.uri },
          { displayName: place.license, uri: place.licenseUri },
        ],
      };
  }
  if (
    day.activities.some(({ kind }) => kind === "departure") &&
    !day.activities.some(({ kind }) => kind === "experience")
  ) {
    return {
      src: "/images/destinations/flight.jpg",
      alt: "Aircraft wing above clouds",
      label: "Travel inspiration",
    };
  }
  if (/bangkok/i.test(`${day.destinationSlug} ${copy}`))
    return {
      src: "/images/bangkok-wat-arun.jpg",
      alt: "Wat Arun on the Chao Phraya River in Bangkok",
      label: /wat arun/i.test(copy) ? "Wat Arun" : "Bangkok inspiration",
    };
  const exact: [RegExp, string, string][] = [
    [/burj al arab/i, "dubai-burj-al-arab.jpg", "Burj Al Arab"],
    [/kiyomizu/i, "japan-kiyomizu.jpg", "Kiyomizu-dera"],
    [/amber fort/i, "rajasthan-amber.jpg", "Amber Fort"],
    [/tanah lot/i, "bali.jpg", "Tanah Lot"],
    [/ulun danu/i, "bali-temple.jpg", "Ulun Danu Beratan"],
  ];
  const match = exact.find(([pattern]) => pattern.test(copy));
  if (match)
    return {
      src: `/images/destinations/${match[1]}`,
      alt: match[2],
      label: match[2],
    };
  const image = destinations[day.destinationSlug];
  if (image)
    return {
      src: image,
      alt: `Destination inspiration for ${day.destinationSlug.replaceAll("-", " ")}`,
      label: "Destination inspiration",
    };
  const regional: [RegExp, string, string][] = [
    [/thailand|phuket|krabi|koh-?/i, "thailand.jpg", "Thailand coast"],
    [/dubai|emirates/i, "dubai.jpg", "Dubai skyline"],
    [/singapore/i, "singapore.jpg", "Singapore"],
    [/bali/i, "bali.jpg", "Bali"],
    [/japan|tokyo|kyoto/i, "japan.jpg", "Japan"],
    [/rajasthan|jaipur/i, "rajasthan.jpg", "Rajasthan"],
    [/kerala/i, "kerala.jpg", "Kerala"],
    [/goa/i, "goa.jpg", "Goa"],
  ];
  const region = regional.find(([pattern]) =>
    pattern.test(day.destinationSlug),
  );
  return region
    ? {
        src: `/images/destinations/${region[1]}`,
        alt: `${region[2]} destination inspiration`,
        label: `${region[2]} inspiration`,
      }
    : {
        src: "/images/destinations/flight.jpg",
        alt: "View from an aircraft window",
        label: "Journey inspiration",
      };
}
