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
  apiKey: "AIzaSyAbaNJijsqAX8rood8ddQJgqYTjsM1AVRA",
  authDomain: "mern-netflix-clone-ba7de.firebaseapp.com",
  projectId: "mern-netflix-clone-ba7de",
  storageBucket: "mern-netflix-clone-ba7de.appspot.com",
  messagingSenderId: "328437739861",
  appId: "1:328437739861:web:430a33a0090be0f190ffdc",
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
