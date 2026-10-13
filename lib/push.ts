import "server-only";
import webpush from "web-push";
import { prisma } from "@/lib/prisma";

/**
 * Web push via the standard Push API, signed with our own VAPID key pair.
 *
 * No push vendor: the browser's push service (Google, Mozilla, Apple —
 * whichever the customer's browser uses) is addressed directly through the
 * subscription endpoint, and `web-push` encrypts each payload with the
 * subscription's keys. Until the VAPID keys are set this logs what it would
 * have sent, the same driver pattern lib/email.ts uses, so the whole path
 * (permission prompt, subscription storage, trigger wiring) is exercised.
 *
 * Generate keys once with `bunx web-push generate-vapid-keys`. Rotating them
 * invalidates every existing subscription.
 *
 * Never throws. A push is the least important thing happening in any request
 * that triggers one.
 */

let configured: boolean | null = null;

function vapidReady(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return (configured = false);
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT ?? "mailto:support@peacenursery.in",
      publicKey,
      privateKey
    );
    return (configured = true);
  } catch (error) {
    console.warn("[push] invalid VAPID configuration", error);
    return (configured = false);
  }
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; link?: string }
): Promise<void> {
  try {
    const subs = await prisma.pushSubscription.findMany({ where: { userId } });
    if (subs.length === 0) return;

    if (!vapidReady()) {
      console.log(
        `[PUSH:dry-run] ${payload.title} -> ${subs.length} device(s) for ${userId}`
      );
      return;
    }

    const body = JSON.stringify(payload);
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            body,
            { TTL: 60 * 60 * 24 }
          );
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            // The push service's way of saying this subscription is dead.
            // Keeping it would mean retrying an endpoint that never delivers.
            await prisma.pushSubscription
              .delete({ where: { id: sub.id } })
              .catch(() => {});
          } else {
            console.warn("[push] send failed", status, error);
          }
        }
      })
    );
  } catch (error) {
    console.warn("[push] send failed", error);
  }
}
