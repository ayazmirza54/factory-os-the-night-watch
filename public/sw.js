// Night Watch service worker: shows gate alerts and opens the Gate screen when tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Night Watch", body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || "Night Watch", {
    body: data.body || "An incident is waiting at the gate",
    tag: data.tag,
    data: { url: data.url || "/gate" },
    icon: "/icon.svg",
    badge: "/icon.svg",
    requireInteraction: true,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/gate";
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if ("focus" in w) { await w.navigate(url); return w.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
