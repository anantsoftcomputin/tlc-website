import { Readable } from "node:stream";
import { getSessionUser } from "@/lib/auth/session";
import { getAdminStorage } from "@/lib/firebase/admin";
import {
  PreparationError,
  voucherPath,
} from "@/repositories/firebase/booking-preparation";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string; index: string }> },
) {
  const user = await getSessionUser(),
    { id, index } = await params;
  if (!user || !/^\d{1,3}$/.test(index))
    return new Response(null, { status: 404 });
  try {
    const path = await voucherPath(user, id, Number(index));
    if (!path) return new Response(null, { status: 404 });
    const file = getAdminStorage()
      .bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET)
      .file(path);
    if (!(await file.exists())[0]) return new Response(null, { status: 404 });
    return new Response(
      Readable.toWeb(file.createReadStream()) as ReadableStream,
      {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "application/octet-stream",
          "Content-Disposition": "attachment",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch (e) {
    if (e instanceof PreparationError)
      return new Response(null, { status: e.status });
    throw e;
  }
}
