"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { registerPushToken, unregisterPushToken } from "@/lib/actions/push";
import { isFirebaseConfigured } from "@/lib/firebase";

/**
 * Opt in to push notifications for order updates.
 *
 * Deliberately behind a button rather than prompting on load: browsers
 * penalise sites that ask for notification permission unprompted, and a
 * customer who has not yet ordered anything has no reason to say yes.
 *
 * Requires a VAPID key (Firebase Console → Cloud Messaging → Web Push
 * certificates). Without it the control hides itself rather than showing a
 * button that cannot work.
 */
/** Capability is fixed for the lifetime of the page, so there is nothing to
 *  subscribe to — the store never changes. */
function subscribeToNothing() {
  return () => {};
}

function getSupportSnapshot(): boolean {
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    isFirebaseConfigured() &&
    Boolean(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY)
  );
}

export function PushOptIn({ initiallySubscribed }: { initiallySubscribed: boolean }) {
  const [subscribed, setSubscribed] = useState(initiallySubscribed);
  const [pending, startTransition] = useTransition();

  // Browser capability is read through useSyncExternalStore rather than an
  // effect: it cannot change at runtime, and setting it from an effect would
  // force a second render on every mount. The server snapshot is false
  // because there is no navigator during SSR.
  const supported = useSyncExternalStore(
    subscribeToNothing,
    getSupportSnapshot,
    () => false
  );

  if (!supported) return null;

  async function enable() {
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error("Notifications are blocked in your browser settings");
        return;
      }

      const registration = await navigator.serviceWorker.register(
        "/firebase-messaging-sw.js"
      );

      const { getMessaging, getToken } = await import("firebase/messaging");
      const { getFirebaseApp } = await import("@/lib/firebase");
      const app = getFirebaseApp();
      if (!app) {
        toast.error("Notifications are not configured");
        return;
      }

      const token = await getToken(getMessaging(app), {
        vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
        serviceWorkerRegistration: registration,
      });

      if (!token) {
        toast.error("Could not enable notifications");
        return;
      }

      startTransition(async () => {
        const result = await registerPushToken(token, navigator.userAgent);
        if (result.ok) {
          setSubscribed(true);
          toast.success("You'll get order updates here");
        } else {
          toast.error("Could not save your notification settings");
        }
      });
    } catch (error) {
      console.warn("[push] enable failed", error);
      toast.error("Could not enable notifications");
    }
  }

  async function disable() {
    try {
      const { getMessaging, getToken, deleteToken } = await import("firebase/messaging");
      const { getFirebaseApp } = await import("@/lib/firebase");
      const app = getFirebaseApp();
      if (!app) return;

      const messaging = getMessaging(app);
      const token = await getToken(messaging, {
        vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
      }).catch(() => null);

      startTransition(async () => {
        if (token) {
          await unregisterPushToken(token);
          await deleteToken(messaging).catch(() => {});
        }
        setSubscribed(false);
        toast.success("Push notifications turned off");
      });
    } catch {
      toast.error("Could not turn off notifications");
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => (subscribed ? disable() : enable())}
    >
      {subscribed ? (
        <BellOff data-icon="inline-start" />
      ) : (
        <Bell data-icon="inline-start" />
      )}
      {subscribed ? "Turn off push notifications" : "Enable push notifications"}
    </Button>
  );
}
