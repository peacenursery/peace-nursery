"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCloseDialog } from "@/components/shared/action-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/ui/loaders";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { createOutletTicket } from "@/lib/actions/support";
import { errorText } from "@/lib/user-error";

const TOPICS = ["Payout question", "Listing or product review", "An order needs help", "A delivery or delivery person issue", "Something else"];

export function NewOutletTicket({ slug }: { slug: string }) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            const id = await createOutletTicket(slug, { subject, message });
            toast.success("Sent. The team usually replies within a few hours.");
            close?.();
            router.push(`/outlet/${slug}/support/${id}`);
          } catch (error) {
            toast.error(errorText(error, "Could not send"));
          }
        });
      }}
    >
      {/* A topic fills in the subject; typing your own clears the choice. */}
      <ChoiceGroup
        label="What's it about?"
        value={subject}
        onChange={setSubject}
        options={TOPICS.map((t) => ({ value: t, label: t }))}
      />
      <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" maxLength={200} required />
      <Textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="What do you need help with? Add order numbers if it's about an order."
        aria-label="Message"
        rows={4}
        maxLength={4000}
        required
      />
      <Button type="submit" className="h-11 md:h-8" disabled={pending || !subject.trim() || !message.trim()}>
        <ButtonSpinner pending={pending} />
        Send to Peace Nursery
      </Button>
    </form>
  );
}
