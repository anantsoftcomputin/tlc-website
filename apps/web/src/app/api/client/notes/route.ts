import { consumePublicRateLimit } from "@/lib/security/public-request";
import { NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/security/request-origin";
import { getAdminFirestore } from "@/lib/firebase/admin";
import {
  notebookUser,
  notebookCollection,
  readTravelNotes,
} from "@/lib/notes/server";
import { travelNoteSchema } from "@/lib/notes/schema";
const privateHeaders = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const user = await notebookUser();
  // The public notebook can operate entirely on-device for guests.
  if (!user && new URL(request.url).searchParams.get("mode") === "device")
    return new Response(null, { status: 204, headers: privateHeaders });
  if (!user)
    return NextResponse.json(
      { error: "Sign in to sync your travel notebook." },
      { status: 401, headers: privateHeaders },
    );
  return NextResponse.json(
    { uid: user.uid, notes: await readTravelNotes(user) },
    { headers: privateHeaders },
  );
}
async function mutate(request: Request, remove: boolean) {
  if (!hasTrustedOrigin(request))
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const user = await notebookUser();
  if (!user)
    return NextResponse.json(
      { error: "Sign in to sync your travel notebook." },
      { status: 401 },
    );
  const limit = await consumePublicRateLimit(
    `travel-notes:${user.uid}`,
    90,
    60000,
  );
  if (!limit.allowed)
    return NextResponse.json(
      {
        error:
          "Your device copy is safe. Please wait a moment before syncing again.",
      },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  const schema = remove
    ? travelNoteSchema.pick({ id: true, revision: true })
    : travelNoteSchema.omit({ updatedAt: true });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Check your note. Notes can contain up to 4,000 characters." },
      { status: 400 },
    );
  const input = parsed.data;
  const ref = notebookCollection(user).doc(input.id);
  const meta = getAdminFirestore()
    .collection("users")
    .doc(user.uid)
    .collection("travelNotebook")
    .doc("state");
  try {
    const note = await getAdminFirestore().runTransaction(async (tx) => {
      const [prior, state] = await Promise.all([tx.get(ref), tx.get(meta)]);
      if (prior.exists && prior.data()?.orgId !== user.orgId)
        throw new Error("FORBIDDEN");
      if (Number(prior.data()?.revision || 0) !== input.revision)
        throw new Error("CONFLICT");
      const count = Number(state.data()?.count || 0);
      if (remove) {
        if (prior.exists) {
          tx.delete(ref);
          tx.set(meta, { count: Math.max(0, count - 1) });
        }
        return null;
      }
      if (!prior.exists && count >= 100) throw new Error("LIMIT");
      const next = travelNoteSchema.parse({
        ...input,
        revision: input.revision + 1,
        updatedAt: new Date().toISOString(),
      });
      tx.set(ref, { ...next, orgId: user.orgId });
      if (!prior.exists) tx.set(meta, { count: count + 1 });
      return next;
    });
    return NextResponse.json({ note }, { headers: privateHeaders });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const status =
      code === "CONFLICT"
        ? 409
        : code === "FORBIDDEN"
          ? 403
          : code === "LIMIT"
            ? 422
            : 503;
    const current = status === 409 ? (await ref.get()).data() : undefined;
    const parsedCurrent =
      current && current.orgId === user.orgId
        ? travelNoteSchema.safeParse(
            Object.fromEntries(
              Object.entries(current).filter(([key]) => key !== "orgId"),
            ),
          )
        : null;
    return NextResponse.json(
      {
        ...(status === 409
          ? {
              conflict: true,
              note: parsedCurrent?.success ? parsedCurrent.data : null,
            }
          : {}),
        error:
          status === 409
            ? "This note changed on another device. Choose which copy to keep."
            : status === 422
              ? "Your notebook holds 100 notes. Remove an old note to add another."
              : "Your device copy is safe. Account sync is unavailable; try again.",
      },
      { status },
    );
  }
}
export const PUT = (request: Request) => mutate(request, false);
export const DELETE = (request: Request) => mutate(request, true);
