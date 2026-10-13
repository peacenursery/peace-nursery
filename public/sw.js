/* Web Push service worker (standard Push API — see lib/push.ts).
 *
 * The server sends a JSON payload { title, body, link }, encrypted for this
 * subscription; the browser decrypts it before this handler runs.
 */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Peace Nursery", {
      body: data.body || "",
      icon: "/assets/02_app_icon.png",
      badge: "/favicon.png",
      data: { link: data.link || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = event.notification.data?.link ?? "/";

  // Focus an existing tab if one is already open rather than piling up
  // windows every time someone taps a notification.
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      for (const tab of tabs) {
        if (tab.url.includes(link) && "focus" in tab) return tab.focus();
      }
      return clients.openWindow(link);
    })
  );
});
