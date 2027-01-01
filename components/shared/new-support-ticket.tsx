"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCloseDialog } from "@/components/shared/action-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/ui/loaders";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { ImageUpload } from "@/components/customer/image-upload";
import { createOutletTicket, createRiderTicket } from "@/lib/actions/support";
import { MEDIA_FOLDERS } from "@/lib/constants";
import { SUPPORT_TOPICS } from "@/lib/support";
import { errorText } from "@/lib/user-error";

/**
 * A shop (`slug`) or a delivery person writes to Peace Nursery. From an order
 * or a delivery, `deliveryId` goes along, so nobody has to type its number.
 */
export function NewSupportTicket({ slug, deliveryId }: { slug?: string; deliveryId?: string }) {
  const [topic, setTopic] = useState("");
  const [message, setMessage] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();
  const topics = (slug ? SUPPORT_TOPICS.shop : SUPPORT_TOPICS.rider).filter((t) => !deliveryId || t !== "Payout question");

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!topic) return setError("Choose what it's about first");
        setError(null);
        startTransition(async () => {
          try {
            const text = message.trim();
            // "Something else" says nothing in a list, so their own first words do.
            const subject = topic === "Something else" ? text.split("\n")[0].slice(0, 60) : topic;
            const input = { subject, message: text, images, ...(deliveryId ? { deliveryId } : {}) };
            const id = slug ? await createOutletTicket(slug, input) : await createRiderTicket(input);
            toast.success("Sent. We'll reply here.");
            close?.();
            router.push(slug ? `/outlet/${slug}/support/${id}` : `/rider/help/${id}`);
          } catch (e) {
            setError(errorText(e, "Could not send"));
          }
        });
      }}
    >
      <ChoiceGroup required label="What's it about?" value={topic} onChange={setTopic} options={topics.map((t) => ({ value: t, label: t }))} />
      <div className="space-y-1.5">
        <Label htmlFor="support-message">What happened?</Label>
        <Textarea
          id="support-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={deliveryId ? "We can see the order, just tell us what's wrong" : "Add the order number if it's about one"}
          rows={4}
          maxLength={4000}
          required
        />
      </div>
      <ImageUpload folder={MEDIA_FOLDERS.SUPPORT} value={images} onChange={setImages} max={3} label="Add a photo" hint="optional" />
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending || !message.trim()} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        Send to Peace Nursery
      </Button>
    </form>
  );
}
