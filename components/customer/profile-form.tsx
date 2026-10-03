"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateUserProfile } from "@/lib/actions/users";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Name and phone, editable by the person they belong to.
 *
 * `updateUserProfile` existed and had no caller, so the account page could
 * display a phone number it gave you no way to enter — and the only phone the
 * business held was whatever you typed into a delivery address.
 *
 * Email is deliberately read-only: it comes from Google and is the account's
 * identity, so editing it here would be a lie about what happens next.
 */
export function ProfileForm({
  name,
  phone,
  email,
}: {
  name: string | null;
  phone: string | null;
  email: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draftName, setDraftName] = useState(name ?? "");
  const [draftPhone, setDraftPhone] = useState(phone ?? "");
  const [error, setError] = useState<string | null>(null);

  const dirty = draftName !== (name ?? "") || draftPhone !== (phone ?? "");

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedName = draftName.trim();
    if (!trimmedName) {
      setError("We need something to call you.");
      return;
    }
    // Ten digits, matching the address form. Kept loose on purpose: a
    // stricter rule here would reject valid numbers we do not know about.
    if (draftPhone && !/^[0-9]{10}$/.test(draftPhone)) {
      setError("A phone number is 10 digits.");
      return;
    }

    startTransition(async () => {
      try {
        await updateUserProfile({
          name: trimmedName,
          phone: draftPhone || undefined,
        });
        router.refresh();
        toast.success("Saved");
      } catch {
        setError("That did not save. Try again.");
      }
    });
  }

  return (
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="pn-profile-name">Name</Label>
        <Input
          id="pn-profile-name"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          autoComplete="name"
        />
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
        />
        <p className="text-xs text-muted-foreground">
          Used if we need to reach you about an order.
        </p>
      </div>

      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="pn-profile-email">Email</Label>
        <Input
          id="pn-profile-email"
          value={email ?? ""}
          readOnly
          disabled
          aria-describedby="pn-profile-email-hint"
        />
        <p id="pn-profile-email-hint" className="text-xs text-muted-foreground">
          This comes from your Google account and cannot be changed here.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {error}
        </p>
      )}

      <div className="sm:col-span-2">
        <Button
          type="submit"
          size="lg"
          disabled={pending || !dirty}
          aria-busy={pending}
        >
          <ButtonSpinner pending={pending} />
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
