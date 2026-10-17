"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { joinWaitlist } from "@/lib/actions/location";

/**
 * "We don't deliver here yet" is a calm state, not an error (Guide §13): say
 * so plainly and let the visitor ask to be told when that changes.
 */
export function WaitlistForm({ pincode }: { pincode: string }) {
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  if (done) {
    return (
      <p className="flex items-center gap-2 text-sm text-pn-green-700">
        <Check className="size-4" aria-hidden />
        Done — we&apos;ll tell you when we start delivering to {pincode}.
      </p>
    );
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await joinWaitlist(pincode, contact);
          if (result.ok) setDone(true);
          else setError(result.error);
        });
      }}
    >
      <label htmlFor={`waitlist-${pincode}`} className="text-sm text-muted-foreground">
        Tell me when you deliver to {pincode}
      </label>
      <div className="flex gap-2">
        <Input
          id={`waitlist-${pincode}`}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="Email or mobile number"
          autoComplete="email"
          required
        />
        <Button type="submit" size="lg" disabled={pending || contact.trim() === ""} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          Notify me
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
