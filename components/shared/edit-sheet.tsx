"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { SideSheet } from "@/components/shared/side-sheet";
import { errorText } from "@/lib/user-error";

/**
 * A SideSheet holding one form. If saving fails the reason shows above the
 * button and the panel stays open; if it works the panel closes and the page
 * behind it refreshes. The fields and their state belong to the caller.
 */
export function EditSheet({
  trigger,
  title,
  description,
  dirty,
  reset,
  save,
  label,
  destructive,
  disabled,
  children,
}: {
  trigger: React.ReactElement;
  title: React.ReactNode;
  description?: React.ReactNode;
  dirty: boolean;
  /** Puts the fields back to what's saved: runs each time the panel opens. */
  reset: () => void;
  /** Returns the message to show. Throw a UserError to refuse. */
  save: () => Promise<string>;
  /** Names the action: "Save fees", "Add 10 to stock". */
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <SideSheet
      trigger={trigger}
      title={title}
      description={description}
      open={open}
      dirty={dirty}
      busy={pending}
      onOpenChange={(next) => {
        if (next) reset();
        setError(null);
        setOpen(next);
      }}
    >
      <form
        className="flex flex-1 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          // React sends a submit inside a portal on to the form around it.
          e.stopPropagation();
          setError(null);
          startTransition(async () => {
            try {
              toast.success(await save());
              setOpen(false);
              router.refresh();
            } catch (e) {
              setError(errorText(e, "That didn't save. Try again."));
            }
          });
        }}
      >
        {children}
        <div className="mt-auto space-y-3 pt-2">
          {error && (
            <p role="alert" className="rounded-xl bg-pn-danger-tint px-4 py-3 text-sm font-medium text-pn-danger-ink">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" variant={destructive ? "destructive" : "default"} className="h-12 w-full" disabled={pending || disabled} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            {label}
          </Button>
        </div>
      </form>
    </SideSheet>
  );
}
