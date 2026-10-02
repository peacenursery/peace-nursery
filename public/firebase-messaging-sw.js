/* Firebase Cloud Messaging service worker.
 *
 * Must live at the site root under this exact filename — the FCM SDK looks
 * for /firebase-messaging-sw.js by convention and will not find it elsewhere.
 *
 * Service workers cannot read process.env, so the config is inlined here.
 * That is safe: a Firebase web config is public by design and ships to every
 * browser anyway; access control lives in Firestore rules and in the fact
 * that sending requires a service-account key that never leaves the server.
 *
 * Keep these values in step with NEXT_PUBLIC_FIREBASE_* in .env.
 */
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCZEOGyzjd0mAhsDK-C2NUsHQPKI1pKVvI",
  authDomain: "peacenursery-ce5c2.firebaseapp.com",
  projectId: "peacenursery-ce5c2",
  storageBucket: "peacenursery-ce5c2.firebasestorage.app",
  messagingSenderId: "561699319241",
  appId: "1:561699319241:web:3549a75b8e6d7d43fa0c18",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title ?? "Peace Nursery";
  self.registration.showNotification(title, {
    body: payload.notification?.body ?? "",
    icon: "/icon.png",
    data: { link: payload.fcmOptions?.link ?? "/" },
  });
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
