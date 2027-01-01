"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateUserProfile } from "@/lib/actions/users";
import { SideSheet } from "@/components/shared/side-sheet";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText } from "@/lib/user-error";

/** Name and phone as plain text; Edit opens them in a side panel. */
export function ProfileForm({ name, phone }: { name: string | null; phone: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [draftName, setDraftName] = useState(name ?? "");
  const [draftPhone, setDraftPhone] = useState(phone ?? "");
  const [error, setError] = useState<{ field?: "name" | "phone"; text: string } | null>(null);
  const dirty = draftName !== (name ?? "") || draftPhone !== (phone ?? "");

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedName = draftName.trim();
    if (!trimmedName) return setError({ field: "name", text: "We need something to call you." });
    if (draftPhone && !/^[0-9]{10}$/.test(draftPhone)) return setError({ field: "phone", text: "A phone number is 10 digits." });
    startTransition(async () => {
      try {
        await updateUserProfile({ name: trimmedName, phone: draftPhone || undefined });
        setOpen(false);
        toast.success("Saved");
        router.refresh();
      } catch (e) {
        setError({ text: errorText(e, "That did not save. Try again.") });
      }
    });
  }

  const wrong = (field: "name" | "phone") =>
    error?.field === field && (
      <p id={`pn-profile-${field}-error`} role="alert" className="text-sm text-destructive">
        {error.text}
      </p>
    );

  return (
    <div className="flex items-start justify-between gap-4 rounded-2xl bg-pn-ivory px-4 py-3 ring-1 ring-border">
      <dl className="min-w-0 space-y-3">
        <div>
          <dt className="text-sm text-muted-foreground">Name</dt>
          <dd className="font-medium break-words">{name || "Not added yet"}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Phone, in case we need to reach you about an order</dt>
          <dd className="font-medium">{phone || "Not added yet"}</dd>
        </div>
      </dl>
      <SideSheet
        open={open}
        dirty={dirty}
        busy={pending}
        onOpenChange={(next) => {
          setOpen(next);
          setError(null);
          setDraftName(name ?? "");
          setDraftPhone(phone ?? "");
        }}
        trigger={
          <Button variant="outline" size="lg" className="shrink-0" aria-label="Edit your name and phone">
            Edit
          </Button>
        }
        title="Edit your details"
      >
        <form onSubmit={save} className="flex flex-1 flex-col gap-5 pt-2">
          <div className="space-y-2">
            <Label htmlFor="pn-profile-name">Name</Label>
            <Input
              id="pn-profile-name"
              aria-required="true"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              autoComplete="name"
              aria-invalid={error?.field === "name"}
              aria-describedby={error?.field === "name" ? "pn-profile-name-error" : undefined}
            />
            {wrong("name")}
          </div>
          <div className="space-y-2">
            <Label htmlFor="pn-profile-phone">Phone</Label>
            <Input
              id="pn-profile-phone"
              inputMode="numeric"
              maxLength={10}
              placeholder="10 digits"
              value={draftPhone}
              onChange={(e) => setDraftPhone(e.target.value.replace(/\D/g, ""))}
              autoComplete="tel-national"
              aria-invalid={error?.field === "phone"}
              aria-describedby={error?.field === "phone" ? "pn-profile-phone-error" : undefined}
            />
            {wrong("phone")}
          </div>
          {error && !error.field && (
            <p role="alert" className="text-sm text-destructive">
              {error.text}
            </p>
          )}
          <Button type="submit" size="lg" className="mt-auto h-12" disabled={pending || !dirty} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </form>
      </SideSheet>
    </div>
  );
}
