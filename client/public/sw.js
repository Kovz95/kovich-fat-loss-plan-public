// Service worker for closed-app alerts (server/push.ts sends them).
//
// It does one job: show the notification the server pushes when a rest ends,
// and bring the app forward when that notification is tapped. It has no fetch
// handler and caches nothing, so it can never serve an out-of-date app.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* not JSON */ }
  // A notification is always shown: iOS withdraws the subscription of an app
  // that receives pushes without showing one.
  event.waitUntil(
    self.registration.showNotification(data.title || "Rest complete", {
      body: data.body || "",
      tag: data.tag || "rest-timer",
      renotify: true,               // ring again for each new rest, not only the first
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      vibrate: [200, 100, 200, 100, 200],
      data: { url: "/#/workout-tracker" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/#/workout-tracker";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of windows) {
      if ("focus" in w) return w.focus();
    }
    return self.clients.openWindow(url);
  })());
});
