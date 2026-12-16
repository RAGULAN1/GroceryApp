// Kadai Veedhi app (installed website) - small service worker.
// It does NOT keep old copies of pages (so prices and products are always fresh).
// It only shows a friendly "You are offline" page when there is no internet.
const OFFLINE = "kv-offline-v1";
const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kadai Veedhi - offline</title></head>
<body style="margin:0;font-family:system-ui,sans-serif;background:#F8F5EE;color:#1A2E1A;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center">
<div style="padding:24px"><div style="font-size:56px">🛒</div><h2>You are offline</h2><p>Please check your internet connection and try again.</p>
<p>இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.</p>
<button onclick="location.reload()" style="margin-top:12px;padding:12px 22px;border:0;border-radius:10px;background:#C4622D;color:#fff;font-size:16px;font-weight:700">Try again</button></div></body></html>`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(OFFLINE).then((c) => c.put("/__offline", new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } }))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== OFFLINE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return; // pictures, data, scripts: normal browser handling
  e.respondWith(fetch(e.request).catch(() => caches.match("/__offline")));
});

// Tapping a new-order notification opens (or brings back) the seller dashboard.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/seller";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.includes(url) && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

// Notifications from our push sender (push-worker/) - they arrive even when the app is closed.
self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch (err) {
    m = { title: "Kadai Veedhi", body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(m.title || "Kadai Veedhi", {
      body: m.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: m.tag || "kv",
      renotify: true,
      vibrate: [300, 150, 300, 150, 300],
      data: { url: m.url || "/" },
    }),
  );
});
