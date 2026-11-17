"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/ui/loaders";
import { createOutletTicket } from "@/lib/actions/support";

const TOPICS = ["Payout question", "Listing or product review", "An order needs help", "Rider or delivery issue", "Something else"];

export function NewOutletTicket({ slug }: { slug: string }) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            const id = await createOutletTicket(slug, { subject, message });
            toast.success("Sent. The team usually replies within a few hours.");
            router.push(`/outlet/${slug}/support/${id}`);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not send");
          }
        });
      }}
    >
      <div className="flex flex-wrap gap-2">
        {TOPICS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setSubject(t)}
            className={`rounded-full border px-3 py-1 text-xs ${subject === t ? "border-pn-green-700 bg-pn-sage-100 font-medium" : "border-border"}`}
          >
            {t}
          </button>
        ))}
      </div>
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
      <Button type="submit" disabled={pending || !subject.trim() || !message.trim()}>
        <ButtonSpinner pending={pending} />
        Send to Peace Nursery
      </Button>
    </form>
  );
}
