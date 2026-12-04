/* Notifications only: no request interception or customer-data caching. */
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
