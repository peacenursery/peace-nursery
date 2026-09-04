import { prisma } from "@/lib/prisma";

/**
 * Web push via Firebase Cloud Messaging.
 *
 * Sending through FCM's HTTP v1 API requires an OAuth token minted from a
 * service account private key — the browser config alone cannot send. Until
 * FIREBASE_SERVICE_ACCOUNT is set this logs what it would have sent, the same
 * driver pattern lib/email.ts uses, so the whole path (permission prompt,
 * token storage, trigger wiring) is exercised and adding the credential later
 * is the only remaining step.
 *
 * Never throws. A push is the least important thing happening in any request
 * that triggers one.
 */

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id: string;
};

function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.client_email || !parsed.private_key || !parsed.project_id) return null;
    return parsed;
  } catch {
    console.warn("[push] FIREBASE_SERVICE_ACCOUNT is not valid JSON");
    return null;
  }
}

/** Google OAuth token for the FCM scope, cached until shortly before expiry. */
let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string | null> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;

  try {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: "RS256", typ: "JWT" };
    const claim = {
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    };

    const b64 = (obj: unknown) =>
      Buffer.from(JSON.stringify(obj))
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");

    const unsigned = `${b64(header)}.${b64(claim)}`;

    const { createSign } = await import("crypto");
    const signature = createSign("RSA-SHA256")
      .update(unsigned)
      .sign(account.private_key.replace(/\\n/g, "\n"), "base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${unsigned}.${signature}`,
      }),
    });

    if (!res.ok) {
      console.warn("[push] token exchange failed", res.status);
      return null;
    }

    const data = (await res.json()) as { access_token: string; expires_in: number };
    cachedToken = {
      value: data.access_token,
      // Refresh a minute early rather than racing the expiry.
      expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    };
    return cachedToken.value;
  } catch (error) {
    console.warn("[push] could not mint access token", error);
    return null;
  }
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; link?: string }
): Promise<void> {
  try {
    const subs = await prisma.pushSubscription.findMany({ where: { userId } });
    if (subs.length === 0) return;

    const account = serviceAccount();
    if (!account) {
      console.log(
        `[PUSH:dry-run] ${payload.title} -> ${subs.length} device(s) for ${userId}`
      );
      return;
    }

    const token = await accessToken(account);
    if (!token) return;

    await Promise.all(
      subs.map(async (sub) => {
        const res = await fetch(
          `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token: sub.token,
                notification: { title: payload.title, body: payload.body },
                webpush: payload.link
                  ? { fcmOptions: { link: payload.link } }
                  : undefined,
              },
            }),
          }
        );

        if (res.status === 404 || res.status === 403) {
          // FCM reports a dead registration this way. Keeping it would mean
          // retrying a token that can never deliver again.
          await prisma.pushSubscription
            .delete({ where: { id: sub.id } })
            .catch(() => {});
        }
      })
    );
  } catch (error) {
    console.warn("[push] send failed", error);
  }
}
