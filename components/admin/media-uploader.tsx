"use client"

import { useState, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Upload, X, Star, ImageIcon } from "lucide-react"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "sonner"
import { MEDIA_FOLDERS } from "@/lib/constants"
import {
  addProductMedia,
  deleteProductMedia,
  setPrimaryProductMedia,
} from "@/lib/actions/products"

interface MediaItem {
  id: string
  url: string
  alt: string | null
  isPrimary: boolean
  sortOrder: number
}

interface MediaUploaderProps {
  productId: string
  existingMedia?: MediaItem[]
}

type UploadState = "idle" | "uploading" | "done" | "error"

interface PendingUpload {
  file: File
  preview: string
  state: UploadState
}

export function MediaUploader({ productId, existingMedia = [] }: MediaUploaderProps) {
  const [media, setMedia] = useState<MediaItem[]>(existingMedia)
  const [pending, setPending] = useState<PendingUpload[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const newFiles = Array.from(files).filter((f) =>
        f.type.startsWith("image/") || f.type.startsWith("video/")
      )
      if (newFiles.length === 0) return

      const uploads: PendingUpload[] = newFiles.map((file) => ({
        file,
        preview: URL.createObjectURL(file),
        state: "uploading" as UploadState,
      }))
      setPending((prev) => [...prev, ...uploads])

      for (let i = 0; i < newFiles.length; i++) {
        const file = newFiles[i]
        try {
          // The route takes a `folder` from an allowlist — it never took a
          // `productId`, and it does not create the database row, so it has
          // no `mediaId` to return. Persisting is a separate server action.
          const presignRes = await fetch("/api/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              filename: file.name,
              contentType: file.type,
              folder: MEDIA_FOLDERS.PRODUCTS,
            }),
          })
          if (!presignRes.ok) throw new Error("Failed to get upload URL")
          const { uploadUrl, publicUrl, key } = await presignRes.json()

          const put = await fetch(uploadUrl, {
            method: "PUT",
            body: file,
            headers: { "Content-Type": file.type },
          })
          if (!put.ok) throw new Error("Upload to storage failed")

          // Only record the image after the bytes actually landed, so a
          // failed PUT cannot leave a row pointing at a URL with nothing
          // behind it.
          const created = await addProductMedia({
            productId,
            url: publicUrl,
            storageKey: key,
            type: file.type.startsWith("video/") ? "VIDEO" : "IMAGE",
            alt: file.name,
            // Not `media.length === 0`: that reads a stale closure inside
            // this loop. The server decides, from the database.
          })

          setMedia((prev) => [
            ...prev,
            {
              id: created.id,
              url: created.url,
              alt: created.alt,
              isPrimary: created.isPrimary,
              sortOrder: created.sortOrder,
            },
          ])

          setPending((prev) =>
            prev.map((p) =>
              p.file === file ? { ...p, state: "done" as UploadState } : p
            )
          )
        } catch {
          setPending((prev) =>
            prev.map((p) =>
              p.file === file ? { ...p, state: "error" as UploadState } : p
            )
          )
          toast.error(`Failed to upload ${file.name}`)
        }
      }

      setTimeout(() => {
        setPending((prev) => prev.filter((p) => p.state !== "done"))
        router.refresh()
      }, 1000)
    },
    [productId, router]
  )

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    handleFiles(e.dataTransfer.files)
  }

  // These used to call DELETE /api/upload and PATCH /api/upload/primary,
  // neither of which has ever existed as a route handler — both requests
  // 404'd, and because a 404 is not a thrown fetch error the catch never
  // fired and the UI reported success. Server actions instead: they carry
  // the admin guard and actually persist.
  async function handleDelete(mediaId: string) {
    try {
      await deleteProductMedia(mediaId)
      setMedia((prev) => prev.filter((m) => m.id !== mediaId))
      router.refresh()
      toast.success("Media removed")
    } catch {
      toast.error("Failed to remove media")
    }
  }

  async function handleSetPrimary(mediaId: string) {
    try {
      await setPrimaryProductMedia(mediaId)
      setMedia((prev) =>
        prev.map((m) => ({ ...m, isPrimary: m.id === mediaId }))
      )
      router.refresh()
      toast.success("Primary image updated")
    } catch {
      toast.error("Failed to set primary")
    }
  }

  return (
    <div className="space-y-4">
      <div
        className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-muted-foreground/25 p-8 text-center cursor-pointer transition-colors hover:border-muted-foreground/50"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
      >
        <Upload className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Drag & drop images or videos, or click to browse
        </p>
        <p className="text-xs text-muted-foreground">
          Accepts image/* and video/*
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
        />
      </div>

      {(media.length > 0 || pending.length > 0) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {media.map((item, index) => (
            <Card key={item.id} className="relative group overflow-hidden">
              <CardContent className="p-0">
                <div className="relative aspect-square bg-muted">
                  {item.url ? (
                    <img
                      src={item.url}
                      alt={item.alt ?? ""}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <ImageIcon className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}
                  {item.isPrimary && (
                    <Badge className="absolute top-1 left-1 text-[10px]">Primary</Badge>
                  )}
                  {/* `focus-within` matters as much as `hover` here: these
                      controls only appeared on mouse-over, so a keyboard user
                      could tab to them and never see what was focused. */}
                  <div className="absolute inset-0 flex items-center justify-center gap-2 bg-pn-charcoal/50 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    {!item.isPrimary && (
                      <Button
                        size="icon"
                        variant="secondary"
                        onClick={() => handleSetPrimary(item.id)}
                        aria-label={`Make image ${index + 1} the main one`}
                      >
                        <Star className="size-4" aria-hidden />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="destructive"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Delete image ${index + 1}`}
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {pending
            .filter((p) => p.state !== "done")
            .map((p, idx) => (
              <Card key={`pending-${idx}`} className="overflow-hidden">
                <CardContent className="p-0">
                  <div className="relative aspect-square bg-muted">
                    <img
                      src={p.preview}
                      alt="uploading"
                      className="h-full w-full object-cover opacity-50"
                    />
                    <div className="absolute inset-0 flex items-center justify-center">
                      {p.state === "uploading" && (
                        <Spinner className="size-6 text-primary" />
                      )}
                      {p.state === "error" && (
                        <span className="text-xs text-destructive font-medium">
                          Failed
                        </span>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
        </div>
      )}
    </div>
  )
}
