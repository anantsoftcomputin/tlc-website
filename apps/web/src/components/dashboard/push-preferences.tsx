"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff, LoaderCircle } from "lucide-react";
export function PushPreferences() {
  const [supported, setSupported] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    setSupported(
      "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window,
    );
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker
        .getRegistration("/")
        .then((reg) => reg?.pushManager.getSubscription())
        .then((subscription) => {
          setEnabled(Boolean(subscription));
          if (subscription)
            void fetch("/api/notifications/push", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(subscription.toJSON()),
            });
        })
        .catch(() => {});
  }, []);
  async function toggle() {
    setBusy(true);
    setNotice("");
    try {
      if (enabled) {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          const response = await fetch("/api/notifications/push", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          });
          if (!response.ok)
            throw new Error("Could not turn notifications off. Please retry.");
          await subscription.unsubscribe();
        }
        setEnabled(false);
        setNotice("Notifications are off for this device.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setNotice(
          "Notifications weren’t enabled. You can still read every update in your TLC inbox. Change your browser’s site settings to allow notifications later.",
        );
        return;
      }
      const settings = await fetch("/api/notifications/push", {
        cache: "no-store",
      });
      if (!settings.ok)
        throw new Error("Sign in again to enable notifications.");
      const { publicKey } = await settings.json();
      const registration = await navigator.serviceWorker.register(
        "/tlc-notifications.js",
        { scope: "/" },
      );
      const ready = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(
        atob(
          publicKey.replace(/-/g, "+").replace(/_/g, "/") +
            "=".repeat((4 - (publicKey.length % 4)) % 4),
        ),
        (character) => character.charCodeAt(0),
      );
      const subscription = await (ready || registration).pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      const response = await fetch("/api/notifications/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!response.ok) {
        await subscription.unsubscribe();
        throw new Error(
          (await response.json()).error || "Could not register this device.",
        );
      }
      setEnabled(true);
      setNotice(
        "This device can now receive updates from your TLC consultant.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Notifications are unavailable on this device.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="push-preferences">
      <div>
        <Bell size={22} />
        <span>
          <b>Stay in the loop</b>
          <p>
            Optional device notifications when your TLC travel expert sends an
            update. Message contents stay in your secure inbox.
          </p>
        </span>
      </div>
      {supported ? (
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void toggle()}
        >
          {busy ? (
            <LoaderCircle className="spin" size={18} />
          ) : enabled ? (
            <BellOff size={18} />
          ) : (
            <Bell size={18} />
          )}
          {enabled ? "Turn off on this device" : "Enable notifications"}
        </button>
      ) : (
        <p>
          Device notifications aren’t supported here. Your TLC inbox still has
          every update.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
