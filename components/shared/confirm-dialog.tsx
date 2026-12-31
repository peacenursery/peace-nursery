"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { errorText } from "@/lib/user-error";

/**
 * One decision, asked once: what will happen, and a button that names it. If
 * it fails, the reason shows here and nothing is lost.
 */
export function ConfirmDialog({
  trigger,
  title,
  children,
  confirm,
  cancel = "Cancel",
  destructive,
  onConfirm,
  open: shown,
  onOpenChange,
}: {
  /** Left out when a menu opens it: give `open` and `onOpenChange` instead. */
  trigger?: React.ReactElement;
  title: string;
  /** What happens if they go ahead. */
  children: React.ReactNode;
  /** Names the action: "Remove Ravi", not "Yes". */
  confirm: string;
  cancel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<unknown>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = shown ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setError(null);
        setOpen(next);
      }}
    >
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription render={<div />}>{children}</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" size="lg" disabled={pending} onClick={() => setOpen(false)}>
            {cancel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            size="lg"
            disabled={pending}
            aria-busy={pending}
            onClick={() => {
              setError(null);
              startTransition(async () => {
                try {
                  await onConfirm();
                  setOpen(false);
                } catch (e) {
                  setError(errorText(e, "That didn't work. Try again."));
                }
              });
            }}
          >
            <ButtonSpinner pending={pending} />
            {confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
