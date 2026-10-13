"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { Upload, X } from "lucide-react";
import { ButtonSpinner } from "@/components/ui/loaders";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";

/**
 * Customer-side image picker used by reviews, return requests and chat.
 *
 * Uploads straight to Supabase Storage with a signed PUT, then hands the caller the
 * storage KEYS — not URLs. Customer media is private, so a URL would expire;
 * the key is what gets stored and signed on read.
 *
 * Local object URLs are used for the preview, so the customer sees the image
 * immediately without a signing round-trip for something they just chose.
 */
export function ImageUpload({
  folder,
  value,
  onChange,
  max = 5,
  label = "Add photos",
  hint,
}: {
  folder: string;
  /** Storage keys already attached. */
  value: string[];
  onChange: (keys: string[]) => void;
  max?: number;
  label?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previews, setPreviews] = useState<Record<string, string>>({});

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;

    const room = max - value.length;
    if (room <= 0) {
      toast.error(`You can attach up to ${max} images`);
      return;
    }

    const chosen = Array.from(files).slice(0, room);
    setUploading(true);

    try {
      const uploadedKeys: string[] = [];

      for (const file of chosen) {
        if (file.size > MAX_UPLOAD_BYTES) {
          toast.error(
            `${file.name} is too large (max ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB)`
          );
          continue;
        }

        const presign = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            contentType: file.type,
            folder,
            size: file.size,
          }),
        });

        if (!presign.ok) {
          const { error } = await presign.json().catch(() => ({ error: null }));
          toast.error(error ?? `Could not upload ${file.name}`);
          continue;
        }

        const { uploadUrl, key } = await presign.json();

        const put = await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type },
        });
        // A failed PUT must not leave a key pointing at nothing.
        if (!put.ok) {
          toast.error(`Could not upload ${file.name}`);
          continue;
        }

        uploadedKeys.push(key);
        setPreviews((prev) => ({ ...prev, [key]: URL.createObjectURL(file) }));
      }

      if (uploadedKeys.length > 0) onChange([...value, ...uploadedKeys]);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading || value.length >= max}
          aria-busy={uploading}
          onClick={() => inputRef.current?.click()}
        >
          <ButtonSpinner pending={uploading}>
            <Upload data-icon="inline-start" />
          </ButtonSpinner>
          {uploading ? "Uploading…" : label}
        </Button>
        <span className="text-xs text-muted-foreground">
          {value.length}/{max}
          {hint ? ` · ${hint}` : ""}
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((key) => (
            <div
              key={key}
              className="relative size-20 overflow-hidden rounded-lg border bg-muted"
            >
              {previews[key] ? (
                <Image
                  src={previews[key]}
                  alt="Attached"
                  fill
                  className="object-cover"
                  unoptimized
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  Attached
                </div>
              )}
              <button
                type="button"
                onClick={() => onChange(value.filter((k) => k !== key))}
                className="absolute top-0.5 right-0.5 rounded-full bg-background/90 p-0.5"
                aria-label="Remove image"
              >
                <X className="size-3" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
