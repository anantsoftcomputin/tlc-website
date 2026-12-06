import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TLC Holidays — Your travel notebook",
    short_name: "TLC Holidays",
    description:
      "Discover holidays, collect ideas, and plan your journey with Tara.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#eaf1ee",
    theme_color: "#d6e1de",
    icons: [
      {
        src: "/icons/travel-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/travel-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/travel-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
