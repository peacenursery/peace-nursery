"use server";

import { auth } from "@/lib/auth";
import { getObjectUrl } from "@/lib/storage";
import {
  CUSTOMER_MEDIA_FOLDERS,
  SIGNED_READ_TTL_SECONDS,
} from "@/lib/constants";

/**
 * Presigned read URLs for customer-uploaded media.
 *
 * Review photos, damage-claim evidence and chat attachments are stored as
 * storage KEYS rather than URLs — a URL would expire and be dead the moment
 * it was written to the database. They are signed on demand instead, so a
 * link stops working shortly after it is handed out.
 *
 * Requires a session: these are not public objects. Note this deliberately
 * does not check WHO is asking beyond that. A review photo is shown on a
 * public product page to every signed-in visitor, and a damage photo is
 * shown to the customer and to staff. Tightening further would mean
 * threading the viewing context through every call site; the short TTL plus
 * an unguessable key is the proportionate control today.
 */
export async function getSignedMediaUrl(key: string): Promise<string | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  // Only sign keys inside customer media folders. Without this the action
  // becomes a general-purpose signer for anything in the bucket.
  const folder = key.split("/")[0];
  if (!folder || !CUSTOMER_MEDIA_FOLDERS.includes(folder)) return null;

  try {
    return await getObjectUrl(key, SIGNED_READ_TTL_SECONDS);
  } catch (error) {
    console.warn("[media] failed to sign", key, error);
    return null;
  }
}

/** Batch variant so a gallery costs one round trip rather than one per image. */
export async function getSignedMediaUrls(
  keys: string[]
): Promise<Record<string, string>> {
  const session = await auth();
  if (!session?.user?.id) return {};

  const entries = await Promise.all(
    keys.map(async (key) => {
      const url = await getSignedMediaUrl(key);
      return url ? ([key, url] as const) : null;
    })
  );

  return Object.fromEntries(entries.filter((e): e is readonly [string, string] => e !== null));
}
