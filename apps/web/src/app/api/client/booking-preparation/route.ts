import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import {
  checkPublicRequest,
  consumePublicRateLimit,
} from "@/lib/security/public-request";
import { preparationCommand } from "@/lib/portal/booking-preparation";
import {
  bookingPreparation,
  PreparationError,
} from "@/repositories/firebase/booking-preparation";
const schema = z.object({
  id: z.string().regex(/^[\w-]{1,128}$/),
  revision: z.number().int().nonnegative(),
  requestId: z.uuid(),
  command: preparationCommand,
});
export async function POST(request: Request) {
  const guard = await checkPublicRequest(request);
  if (guard) return guard;
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view this booking." },
      { status: 401 },
    );
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return NextResponse.json(
      { error: "Check the booking details and try again." },
      { status: 400 },
    );
  if (
    !(
      await consumePublicRateLimit(
        "booking-preparation:" + user.uid,
        40,
        600000,
      )
    ).allowed
  )
    return NextResponse.json(
      { error: "Please wait before trying again." },
      { status: 429 },
    );
  try {
    const { id, command, revision, requestId } = input.data;
    return NextResponse.json(
      await bookingPreparation(user, id, command, revision, requestId),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    if (!(e instanceof PreparationError)) throw e;
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
}
