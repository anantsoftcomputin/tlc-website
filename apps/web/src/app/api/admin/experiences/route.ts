import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getAdminUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/roles";
import { getAdminFirestore } from "@/lib/firebase/admin";
import {
  checkPublicRequest,
  consumePublicRateLimit,
} from "@/lib/security/public-request";
import {
  CatalogueError,
  mutateExperience,
} from "@/repositories/firebase/experience-catalogue";

export async function POST(request: Request) {
  if (process.env.TLC_EXPERIENCE_CATALOGUE !== "true")
    return new Response(null, { status: 404 });
  const denied = await checkPublicRequest(request);
  if (denied) return denied;
  const user = await getAdminUser();
  if (!user || !hasPermission(user.role, "content:write"))
    return NextResponse.json(
      { error: "Catalogue editing permission required." },
      { status: user ? 403 : 401 },
    );
  const limit = await consumePublicRateLimit(
    "experience-editor:" + user.uid,
    60,
    60000,
  );
  if (!limit.allowed)
    return NextResponse.json(
      { error: "Please wait before saving again." },
      { status: 429 },
    );
  try {
    await mutateExperience(getAdminFirestore(), user, await request.json());
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CatalogueError)
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    if (error instanceof SyntaxError || error instanceof ZodError)
      return NextResponse.json(
        {
          error:
            error instanceof ZodError
              ? error.issues
                  .map((i) => i.path.join(".") + " " + i.message)
                  .join("\n")
              : "Invalid JSON.",
        },
        { status: 400 },
      );
    throw error;
  }
}
