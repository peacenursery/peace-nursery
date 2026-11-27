"use client";

import { createContext, useContext, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const CloseDialog = createContext<(() => void) | null>(null);

/**
 * Inside an ActionDialog: closes it. A form calls this after it saved, so the
 * same form works on a page (null, nothing to close) and in a dialog.
 */
export const useCloseDialog = () => useContext(CloseDialog);

/**
 * A button that opens a form in a dialog, so the form never squeezes into a
 * table row or pushes the list down. The form itself can come from a server
 * page as `children`.
 */
export function ActionDialog({
  label,
  icon,
  title,
  description,
  children,
  variant = "outline",
  size = "sm",
  wide,
  triggerClassName,
}: {
  label: React.ReactNode;
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  /** For forms with side-by-side fields. */
  wide?: boolean;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant={variant} size={size} className={triggerClassName}>
            {icon}
            {label}
          </Button>
        }
      />
      <DialogContent className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto", wide && "sm:max-w-2xl")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <CloseDialog.Provider value={() => setOpen(false)}>{children}</CloseDialog.Provider>
      </DialogContent>
    </Dialog>
  );
}
