import { notFound } from "next/navigation";
import { requireClientUser } from "@/lib/auth/session";
import {
  bookingPreparation,
  PreparationError,
} from "@/repositories/firebase/booking-preparation";
import { BookingPreparation } from "@/components/dashboard/booking-preparation";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireClientUser();
  try {
    return (
      <BookingPreparation
        initial={await bookingPreparation(user, (await params).id, {
          op: "view",
        })}
      />
    );
  } catch (e) {
    if (e instanceof PreparationError && e.status === 404) notFound();
    throw e;
  }
}
