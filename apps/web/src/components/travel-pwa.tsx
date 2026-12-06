"use client";
import { useEffect } from "react";
/** Reuses the notification worker; never registers a competing root-scope worker. */
export function TravelPwa() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext)
      void navigator.serviceWorker
        .register("/tlc-notifications.js", { scope: "/" })
        .catch(() => {});
  }, []);
  return null;
}
