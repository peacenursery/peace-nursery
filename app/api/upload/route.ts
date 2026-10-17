import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/auth-guard";
import { canUploadOutletMedia } from "@/lib/outlet-guard";
import { getUploadUrl, getPublicUrl, generateStorageKey } from "@/lib/storage";
import {
  ALLOWED_UPLOAD_CONTENT_TYPES,
  STAFF_MEDIA_FOLDERS,
  CUSTOMER_MEDIA_FOLDERS,
  MEDIA_FOLDERS,
  MAX_UPLOAD_BYTES,
} from "@/lib/constants";
import { rateLimit, userKey } from "@/lib/rate-limit";

const ALLOWED_CONTENT_TYPES = new Set<string>(ALLOWED_UPLOAD_CONTENT_TYPES);

/** Uploading is cheap for us and expensive to abuse — cap it per user. */
const UPLOAD_LIMIT = 30;
const UPLOAD_WINDOW_MS = 60_000;

/**
 * Issue a signed Supabase Storage upload URL.
 *
 * Two classes of destination:
 *  - staff folders (catalogue media) require an admin, and return a PUBLIC
 *    url, because those images must be cacheable and readable by crawlers
 *  - customer folders (review photos, damage claims, chat attachments) allow
 *    any signed-in user, and return only the storage KEY. Reads for those go
 *    through a short-lived presigned GET (lib/actions/media.ts), so the caller
 *    never gets a durable public link to someone's damage photo.
 */
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!rateLimit(`upload:${userKey(session.user.id)}`, UPLOAD_LIMIT, UPLOAD_WINDOW_MS)) {
    return NextResponse.json({ error: "Too many uploads" }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Malformed request body" }, { status: 400 });
  }

  const { filename, contentType, folder, size } = body as {
    filename?: string;
    contentType?: string;
    folder?: string;
    size?: number;
  };

  if (!filename || !contentType || !folder) {
    return NextResponse.json(
      { error: "Missing required fields: filename, contentType, folder" },
      { status: 400 }
    );
  }

  const isStaffFolder = STAFF_MEDIA_FOLDERS.includes(folder);
  const isCustomerFolder = CUSTOMER_MEDIA_FOLDERS.includes(folder);
  if (!isStaffFolder && !isCustomerFolder) {
    return NextResponse.json({ error: "Invalid folder" }, { status: 400 });
  }

  if (isStaffFolder) {
    // requireAdmin throws (it is built for server actions); a route handler
    // has to answer with a status rather than let that bubble as a 500.
    try {
      await requireAdmin();
    } catch {
      // Outlet staff photograph their own products and brand their store
      // page, so they may upload to those two catalogue folders — and only
      // those, never categories or collections.
      const outletFolder = folder === MEDIA_FOLDERS.PRODUCTS || folder === MEDIA_FOLDERS.BANNERS;
      if (!outletFolder || !(await canUploadOutletMedia(session.user.id))) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
  }

  if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
    // Never fall through to a signed URL for a disallowed type — text/html
    // on the public bucket is stored XSS. (The buckets refuse it too.)
    return NextResponse.json({ error: "Invalid content type" }, { status: 400 });
  }

  // `typeof size === "number"` skipped the cap entirely for anything that was
  // not a number — and JSON has no Infinity token, so `size: Infinity` arrives
  // as null and slipped straight past. A negative size passed too, since the
  // check only had an upper bound. The cap now applies to every request that
  // declares a size, and a size that is not a usable number is rejected rather
  // than ignored.
  if (size !== undefined) {
    if (typeof size !== "number" || !Number.isFinite(size) || size < 0) {
      return NextResponse.json({ error: "Invalid file size" }, { status: 400 });
    }
    if (size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `File is too large (max ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB)` },
        { status: 400 }
      );
    }
  }

  const key = generateStorageKey(folder, filename);
  const uploadUrl = await getUploadUrl(key);

  return NextResponse.json({
    uploadUrl,
    key,
    // Only catalogue media gets a durable public URL. Customer media is read
    // back through a signed GET so the link cannot be shared indefinitely.
    publicUrl: isStaffFolder ? getPublicUrl(key) : null,
    visibility: isStaffFolder ? "public" : "private",
  });
}
