import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { STAFF_MEDIA_FOLDERS } from "@/lib/constants";

/**
 * Supabase Storage, two buckets split by who may see the object:
 *
 *  - `catalogue` (public): product, category, collection and banner media.
 *    Public on purpose — CDN-cacheable, crawlable, usable in Product JSON-LD.
 *  - `customer-media` (private): review photos, return evidence, chat
 *    attachments, avatars. Stored as keys and signed on read
 *    (lib/actions/media.ts).
 *
 * The bucket follows from a key's first path segment, so callers keep passing
 * plain keys like `products/123-fern.jpg`. Both buckets enforce the upload
 * type allowlist and size cap server-side (configured on the buckets), which
 * is what makes handing a signed upload URL to the browser safe: it cannot be
 * used to plant text/html on the public bucket.
 */
const PUBLIC_BUCKET = "catalogue";
const PRIVATE_BUCKET = "customer-media";

function bucketFor(key: string): string {
  return STAFF_MEDIA_FOLDERS.includes(key.split("/")[0]) ? PUBLIC_BUCKET : PRIVATE_BUCKET;
}

function storage(key: string) {
  return createSupabaseAdminClient().storage.from(bucketFor(key));
}

/** A URL the browser can PUT the file to directly. Valid for 2 hours. */
export async function getUploadUrl(key: string): Promise<string> {
  const { data, error } = await storage(key).createSignedUploadUrl(key);
  if (error) throw error;
  return data.signedUrl;
}

export function getPublicUrl(key: string): string {
  return storage(key).getPublicUrl(key).data.publicUrl;
}

export async function deleteObject(key: string): Promise<void> {
  const { error } = await storage(key).remove([key]);
  if (error) throw error;
}

/** Short-lived read URL for a private object. */
export async function getObjectUrl(key: string, expiresIn = 3600): Promise<string> {
  const { data, error } = await storage(key).createSignedUrl(key, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}

export function generateStorageKey(
  folder: string,
  filename: string
): string {
  // Defence in depth: callers are expected to allowlist `folder` against
  // MEDIA_FOLDERS (see app/api/upload/route.ts) before this runs, but strip
  // anything path-traversal-shaped here too so a future caller that forgets
  // that check still can't escape the intended prefix (e.g. "../../etc").
  const sanitizedFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!sanitizedFolder) {
    throw new Error("Invalid folder");
  }
  const timestamp = Date.now();
  const sanitized = filename.replace(/[^a-zA-Z0-9.-]/g, "_");
  return `${sanitizedFolder}/${timestamp}-${sanitized}`;
}
