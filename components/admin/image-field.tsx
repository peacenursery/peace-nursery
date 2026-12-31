"use client"

import { useRef, useState } from "react"
import { Upload } from "lucide-react"
import { toast } from "sonner"
import { uploadFile } from "@/lib/upload-client"
import { MEDIA_FOLDERS } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { errorText } from "@/lib/user-error"

/** A photo for the storefront: upload one or paste a link, with a preview. */
export function ImageField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  async function upload(file: File) {
    setUploading(true)
    try {
      const { publicUrl } = await uploadFile(file, MEDIA_FOLDERS.BANNERS)
      if (!publicUrl) throw new Error("Upload failed")
      onChange(publicUrl)
    } catch (error) {
      toast.error(errorText(error, "Upload failed"))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-2">
      <Label className="block leading-normal">
        <span className="block pb-2">{label}</span>
        <div className="flex gap-2">
          {value && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="size-8 shrink-0 rounded object-cover ring-1 ring-border" />
          )}
          <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://… or upload" />
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={uploading}
            onClick={() => input.current?.click()}
            aria-label={`Upload ${label}`}
          >
            {uploading ? <Spinner /> : <Upload className="size-4" />}
          </Button>
        </div>
      </Label>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) upload(file)
          e.target.value = ""
        }}
      />
    </div>
  )
}
