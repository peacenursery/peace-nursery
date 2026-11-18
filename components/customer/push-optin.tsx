"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  registerPushSubscription,
  unregisterPushSubscription,
} from "@/lib/actions/push";

/**
 * Opt in to push notifications for order updates.
 *
 * Deliberately behind a button rather than prompting on load: browsers
 * penalise sites that ask for notification permission unprompted, and a
 * customer who has not yet ordered anything has no reason to say yes.
 *
 * Standard Push API, no SDK: the service worker at /sw.js shows what arrives,
 * and the subscription is stored server-side (lib/push.ts sends). Without a
 * VAPID public key the control hides itself rather than showing a button that
 * cannot work.
 */
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** Capability is fixed for the lifetime of the page, so there is nothing to
 *  subscribe to — the store never changes. */
function subscribeToNothing() {
  return () => {};
}

function getSupportSnapshot(): boolean {
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    Boolean(VAPID_PUBLIC_KEY)
  );
}

/** VAPID keys are base64url; PushManager wants the raw bytes. */
function vapidKeyBytes(key: string): Uint8Array<ArrayBuffer> {
  const base64 = (key + "=".repeat((4 - (key.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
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

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKeyBytes(VAPID_PUBLIC_KEY!),
        }));

      startTransition(async () => {
        const result = await registerPushSubscription(
          subscription.toJSON(),
          navigator.userAgent
        );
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
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription = await registration?.pushManager.getSubscription();

      startTransition(async () => {
        if (subscription) {
          await unregisterPushSubscription(subscription.endpoint);
          await subscription.unsubscribe().catch(() => {});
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
      size="lg"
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
