import { NextResponse } from "next/server";
import { googlePlacesKey } from "@tlc/integrations";
import { consumePublicRateLimit } from "@/lib/security/public-request";
export async function GET(request: Request) {
  const key = googlePlacesKey();
  const url = new URL(request.url);
  const name = url.searchParams.get("name") || "";
  if (
    !key ||
    name.length > 2000 ||
    !/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)
  )
    return new Response(null, { status: 404 });
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const journeyPhoto = url.pathname === "/api/places/photo";
  const limit = await consumePublicRateLimit(
    `${journeyPhoto ? "journey-photo" : "hotel-photo"}:${ip}`,
    journeyPhoto ? 120 : 60,
    600000,
  );
  if (!limit.allowed)
    return new Response(null, {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfter) },
    });
  try {
    // Use the exact transient photo reference shown with its attribution on the card.
    const media = await fetch(
      `https://places.googleapis.com/v1/${name}/media?maxWidthPx=800&skipHttpRedirect=true`,
      {
        headers: { "X-Goog-Api-Key": key },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      },
    );
    const photo = (await media.json()) as { photoUri?: string };
    const url = new URL(photo.photoUri || "");
    if (
      !media.ok ||
      url.protocol !== "https:" ||
      !url.hostname.endsWith(".googleusercontent.com")
    )
      return new Response(null, { status: 404 });
    return NextResponse.redirect(url, {
      status: 302,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
