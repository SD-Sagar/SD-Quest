// =============================================================================
// SD-QUEST SERVICE WORKER (OFFLINE APP SHELL + MOBILE PUSH NOTIFICATIONS)
// =============================================================================

const CACHE_NAME = "sd-quest-v3";
const OFFLINE_URLS = [
  "/",
  "/favicon.ico",
  "/manifest.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(OFFLINE_URLS);
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      return caches.match("/");
    })
  );
});

// Background Push Handler (Fires even when the mobile PWA is closed)
self.addEventListener("push", (event) => {
  let payload = {
    title: "SD-Quest // System Alert",
    body: "You have an active hunter directive update.",
    url: "/",
    tag: "sd-quest-alert",
    icon: "/icons/icon-192x192.png",
    badge: "/icons/icon-72x72.png",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      renotify: true,
      requireInteraction: true,
      silent: false,
      data: { url: payload.url || "/" },
      vibrate: [120, 60, 120],
    })
  );
});

// Notification Tap Handler — Closes notification and opens/focuses SD-Quest
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    Promise.all([
      self.registration
        .getNotifications()
        .then((list) => list.forEach((n) => n.close()))
        .catch(() => {}),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client && targetUrl) {
              return client.navigate(targetUrl);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      }),
    ])
  );
});
