"use client";

import { useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { MEDIA_FOLDERS } from "@/lib/constants";

/**
 * Upload photos to the public catalogue bucket and keep their URLs.
 *
 * Same two-step as the admin uploader: ask /api/upload for a signed URL, PUT
 * the bytes there, and only then record the public URL — a failed PUT never
 * leaves a link with nothing behind it. The outlet actions accept only URLs
 * in our own bucket, so this is the one way a photo gets in.
 */
export function ImageUploadField({
  value,
  onChange,
  max = 8,
  folder = MEDIA_FOLDERS.PRODUCTS,
  label = "Photos",
}: {
  value: string[];
  onChange: (urls: string[]) => void;
  max?: number;
  folder?: string;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    const added: string[] = [];
    try {
      for (const file of Array.from(files).slice(0, max - value.length)) {
        const presign = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename: file.name, contentType: file.type, folder }),
        });
        if (!presign.ok) {
          const body = (await presign.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "Could not start the upload");
        }
        const { uploadUrl, publicUrl } = (await presign.json()) as {
          uploadUrl: string;
          publicUrl: string | null;
        };
        const put = await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type },
        });
        if (!put.ok || !publicUrl) throw new Error("Upload to storage failed");
        added.push(publicUrl);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      if (added.length > 0) onChange([...value, ...added]);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-3">
        {value.map((url, i) => (
          <div key={url} className="relative size-24 overflow-hidden rounded-lg border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Photo ${i + 1}`} className="size-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(value.filter((u) => u !== url))}
              className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-pn-ivory/90 shadow"
              aria-label={`Remove photo ${i + 1}`}
            >
              <X className="size-4" aria-hidden />
            </button>
            {i === 0 && (
              <span className="absolute bottom-1 left-1 rounded bg-pn-ivory/90 px-1.5 text-[0.6875rem] font-medium">
                Main
              </span>
            )}
          </div>
        ))}
        {value.length < max && (
          <Button type="button" variant="outline" className="size-24 flex-col gap-1" disabled={busy} asChild>
            <label>
              {busy ? <ButtonSpinner pending /> : <ImagePlus aria-hidden />}
              <span className="text-xs">{busy ? "Uploading…" : "Add"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple={max > 1}
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  void upload(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </Button>
        )}
      </div>
    </div>
  );
}
