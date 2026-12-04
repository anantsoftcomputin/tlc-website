"use client";
import { signOut } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { useRouter } from "next/navigation";
export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        // Stop this device's push binding before its authenticated session ends.
        try {
          const registration =
            "serviceWorker" in navigator
              ? await navigator.serviceWorker.getRegistration("/")
              : undefined;
          const subscription =
            await registration?.pushManager.getSubscription();
          if (subscription) {
            await fetch("/api/notifications/push", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ endpoint: subscription.endpoint }),
            });
            await subscription.unsubscribe();
          }
        } catch {
          /* Signing out remains available if device cleanup fails. */
        }
        await fetch("/api/auth/session", { method: "DELETE" });
        await signOut(getFirebaseAuth());
        window.dispatchEvent(new Event("tlc-session-ended"));
        router.replace("/login");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
