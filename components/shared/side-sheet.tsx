"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/**
 * The side panel every edit and decision opens in: full width on a phone.
 * Closing it with something typed (`dirty`) asks first, inside the panel.
 */
export function SideSheet({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  dirty = false,
  busy = false,
  children,
}: {
  trigger?: React.ReactElement;
  open: boolean;
  /** Called with false only once closing is certain: reset the form there. */
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  dirty?: boolean;
  /** Saving: it can't be closed. */
  busy?: boolean;
  children: React.ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next && dirty) return setAsking(true);
        setAsking(false);
        onOpenChange(next);
      }}
    >
      {trigger && <SheetTrigger render={trigger} />}
      <SheetContent className="w-full overflow-y-auto bg-pn-ivory data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="p-6 pr-14 pb-0">
          <SheetTitle className="text-xl font-semibold">{title}</SheetTitle>
          {description && <SheetDescription className="text-sm">{description}</SheetDescription>}
        </SheetHeader>
        <div className="flex flex-1 flex-col p-6 pt-2">{children}</div>
        {asking && dirty && (
          <div role="alertdialog" aria-label="Close without saving?" className="sticky bottom-0 border-t border-pn-neutral-300 bg-pn-ivory p-6 shadow-pn-sm">
            <p className="font-semibold">Close without saving?</p>
            <p className="text-sm text-pn-neutral-650">What you typed will be lost.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button size="lg" variant="outline" autoFocus onClick={() => setAsking(false)}>
                Keep editing
              </Button>
              <Button
                size="lg"
                variant="destructive"
                onClick={() => {
                  setAsking(false);
                  onOpenChange(false);
                }}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
