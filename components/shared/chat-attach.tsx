"use client";

import { useState } from "react";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageUpload } from "@/components/customer/image-upload";
import { MEDIA_FOLDERS } from "@/lib/constants";

/** Photos for a support message, for any side: the button, the tray above the box, and the keys to send. */
export function useChatPhotos(hint = "A photo of the plant or the package helps") {
  const [keys, setKeys] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const n = keys.length;
  return {
    keys,
    clear: () => {
      setKeys([]);
      setOpen(false);
    },
    tray: open && <ImageUpload folder={MEDIA_FOLDERS.SUPPORT} value={keys} onChange={setKeys} max={3} label="Add a photo" hint={hint} />,
    button: (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="relative size-11 shrink-0 rounded-full"
        onClick={() => setOpen((v) => !v)}
        aria-label={n > 0 ? `${n} photo${n === 1 ? "" : "s"} attached, ${open ? "hide" : "show"} them` : "Attach a photo"}
        aria-expanded={open}
      >
        <Paperclip />
        {/* The count stays when the tray is closed, so a photo is never sent or forgotten unseen. */}
        {n > 0 && (
          <span aria-hidden className="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-pn-green-700 text-[10px] font-semibold text-pn-neutral-0 tabular-nums">
            {n}
          </span>
        )}
      </Button>
    ),
  };
}
