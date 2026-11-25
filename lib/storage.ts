import "server-only";
import { AwsClient } from "aws4fetch";
import { STAFF_MEDIA_FOLDERS } from "@/lib/constants";

/**
 * Files in Cloudflare R2 (S3 API, signed with aws4fetch). Two buckets, split
 * by a key's first path segment:
 *
 *  - catalogue folders (STAFF_MEDIA_FOLDERS) → R2_PUBLIC_BUCKET, public through
 *    R2_PUBLIC_URL (a custom domain or r2.dev). Product, category, collection
 *    and banner media: CDN-cached, crawlable, usable in Product JSON-LD.
 *  - everything else (review photos, return evidence, chat attachments) →
 *    R2_PRIVATE_BUCKET, readable only through a short-lived signed GET
 *    (lib/actions/media.ts).
 *
 * The browser PUTs straight to R2 with a signed URL. Content-Type and
 * Content-Length are inside the signature, so the upload must be exactly the
 * allowlisted type and the declared (capped) size; R2 refuses anything else.
 * That is what stops a signed URL planting text/html on the public bucket.
 *
 * S3_ENDPOINT overrides the R2 endpoint (local dev and CI run an
 * S3-compatible server; see docs/DEPLOYMENT.md).
 */
const UPLOAD_TTL_S = 2 * 3600;

/** The only types ever stored, with the extension their keys get. */
export const EXT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export const isPublicKey = (key: string) => STAFF_MEDIA_FOLDERS.includes(key.split("/")[0]);

function config() {
  const endpoint =
    process.env.S3_ENDPOINT || (process.env.R2_ACCOUNT_ID && `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) throw new Error("File storage is not set up (R2_* missing)");
  return {
    endpoint: endpoint.replace(/\/$/, ""),
    client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: process.env.S3_REGION || "auto" }),
  };
}

const bucketFor = (key: string) =>
  isPublicKey(key) ? process.env.R2_PUBLIC_BUCKET ?? "peacenursery" : process.env.R2_PRIVATE_BUCKET ?? "peacenursery-private";

/** Path-style object URL: works on R2 and every S3-compatible server. */
const objectUrl = (endpoint: string, key: string) =>
  `${endpoint}/${bucketFor(key)}/${key.split("/").map(encodeURIComponent).join("/")}`;

async function presign(method: "GET" | "PUT", key: string, ttlS: number, headers: Record<string, string> = {}) {
  const { endpoint, client } = config();
  const url = new URL(objectUrl(endpoint, key));
  url.searchParams.set("X-Amz-Expires", String(ttlS));
  const signed = await client.sign(url.toString(), { method, headers, aws: { signQuery: true, allHeaders: true } });
  return signed.url;
}

/** A URL the browser PUTs the file to, with exactly this type and size. Valid 2 hours. */
export function getUploadUrl(key: string, contentType: string, size: number): Promise<string> {
  return presign("PUT", key, UPLOAD_TTL_S, { "content-type": contentType, "content-length": String(size) });
}

export function getPublicUrl(key: string): string {
  const base = process.env.R2_PUBLIC_URL;
  if (!base) throw new Error("R2_PUBLIC_URL is not set");
  return `${base.replace(/\/$/, "")}/${key}`;
}

export async function deleteObject(key: string): Promise<void> {
  const { endpoint, client } = config();
  const res = await client.fetch(objectUrl(endpoint, key), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Could not delete ${key}: HTTP ${res.status}`);
}

/** Short-lived read URL for a private object. */
export function getObjectUrl(key: string, expiresIn = 3600): Promise<string> {
  return presign("GET", key, expiresIn);
}

export function generateStorageKey(folder: string, filename: string): string {
  // Defence in depth: callers allowlist `folder` against MEDIA_FOLDERS
  // (app/api/upload/route.ts) before this runs, but strip anything
  // path-traversal-shaped here too.
  const sanitizedFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!sanitizedFolder) {
    throw new Error("Invalid folder");
  }
  const sanitized = filename.replace(/[^a-zA-Z0-9.-]/g, "_").replace(/\.{2,}/g, ".");
  return `${sanitizedFolder}/${Date.now()}-${sanitized}`;
}
