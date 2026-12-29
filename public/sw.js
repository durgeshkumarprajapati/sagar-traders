// Sagar Traders service worker: push notifications, an offline page, and nothing cleverer.
// Pages are never cached, so rates and orders are always live.
const CACHE = "sagar-v2";
const OFFLINE = ["/offline.html", "/icons/icon-192.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(OFFLINE)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
  else if (new URL(e.request.url).pathname === "/icons/icon-192.png") e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* show the default text */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || "Sagar Traders", {
      body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", tag: d.tag, renotify: !!d.tag,
      data: { url: d.url || "/" }, vibrate: [200, 100, 200],
    }),
    self.clients.matchAll({ type: "window" }).then((cs) => cs.forEach((c) => c.postMessage("refresh"))),
  ]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (cs) => {
    for (const c of cs) if ("navigate" in c) { try { await c.navigate(url); return c.focus(); } catch { /* open a new window instead */ } }
    return self.clients.openWindow(url);
  }));
});
