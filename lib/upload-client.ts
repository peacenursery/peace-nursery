import { MAX_UPLOAD_BYTES } from "@/lib/constants";

/**
 * Browser side of an upload: ask /api/upload for a signed URL, then PUT the
 * bytes straight to storage. Throws an Error with a message fit for a toast.
 *
 * `publicUrl` is null for customer folders, which only ever get a key (read
 * back through a short-lived signed URL — see app/api/upload/route.ts).
 */
export async function uploadFile(
  file: File,
  folder: string
): Promise<{ key: string; publicUrl: string | null }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`${file.name} is too large (max ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB)`);
  }
  const presign = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: file.name, contentType: file.type, folder, size: file.size }),
  });
  if (!presign.ok) {
    const body = (await presign.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Could not upload ${file.name}`);
  }
  const { uploadUrl, key, publicUrl } = (await presign.json()) as {
    uploadUrl: string;
    key: string;
    publicUrl: string | null;
  };
  const put = await fetch(uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
  // Callers record the key only after this, so a failed PUT can't leave a
  // row pointing at nothing.
  if (!put.ok) throw new Error(`Could not upload ${file.name}`);
  return { key, publicUrl };
}
