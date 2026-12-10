/* Notifications and the alpine-themed public offline fallback; no customer-data caching. */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    /* Keep the generic, privacy-safe message. */
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "TLC Holidays", {
      body: data.body || "There’s an update in your secure TLC inbox.",
      icon: "/images/logo.png",
      badge: "/images/logo.png",
      tag: data.tag || "tlc-update",
      data: { url: "/client/messages" },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (windows) => {
        const target = new URL("/client/messages", self.location.origin).href;
        for (const client of windows)
          if (client.url === target && "focus" in client) return client.focus();
        return self.clients.openWindow(
          new URL("/login?next=%2Fclient%2Fmessages", self.location.origin)
            .href,
        );
      }),
  );
});

// Only the neutral offline page is cached. Never cache itineraries, API responses,
// account pages or any customer data. Existing push behaviour stays unchanged.
// Refresh the branded fallback when an existing installation upgrades.
const OFFLINE_CACHE = "tlc-public-offline-v1";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(OFFLINE_CACHE).then(cache => cache.add(new Request("/offline.html", { cache: "reload" }))));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || event.request.mode !== "navigate" || url.origin !== self.location.origin) return;
  // Private routes keep their browser/network error rather than a cached response.
  if (/^\/(api|client|admin|i|login|journey|plan-my-trip)(\/|$)/.test(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match("/offline.html")) || Response.error()));
});
