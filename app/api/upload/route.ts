import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { getUploadUrl, getPublicUrl, generateStorageKey } from "@/lib/storage";
import { MEDIA_FOLDERS, ALLOWED_UPLOAD_CONTENT_TYPES } from "@/lib/constants";

const ALLOWED_FOLDERS = new Set<string>(Object.values(MEDIA_FOLDERS));
const ALLOWED_CONTENT_TYPES = new Set<string>(ALLOWED_UPLOAD_CONTENT_TYPES);

export async function POST(request: NextRequest) {
  // requireAdmin() throws (it's built for server actions, which surface a
  // thrown Error as an action error); this is a route handler, so adapt by
  // converting the throw into a 403 response instead of letting it redirect
  // or bubble up as an unhandled 500.
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const { filename, contentType, folder } = body;

  if (!filename || !contentType || !folder) {
    return NextResponse.json(
      { error: "Missing required fields: filename, contentType, folder" },
      { status: 400 }
    );
  }

  if (typeof folder !== "string" || !ALLOWED_FOLDERS.has(folder)) {
    return NextResponse.json({ error: "Invalid folder" }, { status: 400 });
  }

  if (typeof contentType !== "string" || !ALLOWED_CONTENT_TYPES.has(contentType)) {
    // Reject outright — never fall through to issuing a signed URL for a
    // disallowed content type (e.g. text/html, which would be stored XSS
    // once served from the public R2 domain).
    return NextResponse.json({ error: "Invalid content type" }, { status: 400 });
  }

  const key = generateStorageKey(folder, filename);
  const uploadUrl = await getUploadUrl(key, contentType);
  const publicUrl = getPublicUrl(key);

  return NextResponse.json({ uploadUrl, publicUrl, key });
}
