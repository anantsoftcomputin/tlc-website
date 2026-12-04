import { NextResponse } from "next/server";
import { googlePlacesKey } from "@tlc/integrations";
import { consumePublicRateLimit } from "@/lib/security/public-request";
export async function GET(request: Request) {
  const key = googlePlacesKey();
  const placeId = new URL(request.url).searchParams.get("placeId") || "";
  if (!key || !/^[A-Za-z0-9_-]{1,150}$/.test(placeId)) return new Response(null, { status: 404 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = await consumePublicRateLimit(`hotel-photo:${ip}`, 60, 600000);
  if (!limit.allowed) return new Response(null, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  try {
    const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, { headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "photos" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!response.ok) return new Response(null, { status: 404 });
    const data = await response.json() as { photos?: { name?: string; authorAttributions?: unknown[] }[] };
    // The hotel card displays this photo's author attribution returned by the search.
    const name = data.photos?.[0]?.name;
    if (!name || !/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)) return new Response(null, { status: 404 });
    const media = await fetch(`https://places.googleapis.com/v1/${name}/media?maxWidthPx=800&skipHttpRedirect=true`, { headers: { "X-Goog-Api-Key": key }, cache: "no-store", signal: AbortSignal.timeout(6000) });
    const photo = await media.json() as { photoUri?: string };
    const url = new URL(photo.photoUri || "");
    if (!media.ok || url.protocol !== "https:" || !url.hostname.endsWith(".googleusercontent.com")) return new Response(null, { status: 404 });
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  } catch { return new Response(null, { status: 404 }); }
}
