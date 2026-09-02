import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getUploadUrl, getPublicUrl, generateStorageKey } from "@/lib/storage";

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { filename, contentType, folder } = body;

  if (!filename || !contentType || !folder) {
    return NextResponse.json(
      { error: "Missing required fields: filename, contentType, folder" },
      { status: 400 }
    );
  }

  const key = generateStorageKey(folder, filename);
  const uploadUrl = await getUploadUrl(key, contentType);
  const publicUrl = getPublicUrl(key);

  return NextResponse.json({ uploadUrl, publicUrl, key });
}
