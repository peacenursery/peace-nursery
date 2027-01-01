"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createReturnRequest } from "@/lib/actions/returns";
import { ImageUpload } from "@/components/customer/image-upload";
import { COMPLAINT_REASONS, MEDIA_FOLDERS } from "@/lib/constants";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { ButtonSpinner } from "@/components/ui/loaders";

const REQUEST_TYPES = [
  { value: "REPLACEMENT", label: "Replacement", hint: "We send a fresh one, free" },
  { value: "REFUND", label: "Refund", hint: "You get your money back" },
];

interface ReturnRequestFormProps {
  orderId: string;
  deliveryId: string;
  items: Array<{ id: string; name: string; quantity: number }>;
}

/** Report a problem with one delivered parcel: which items, what, photos. */
export function ReturnRequestForm({ orderId, deliveryId, items }: ReturnRequestFormProps) {
  const [itemIds, setItemIds] = useState<string[]>(items.length === 1 ? [items[0].id] : []);
  const [type, setType] = useState("");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!type || !reason || itemIds.length === 0 || images.length === 0) {
      toast.error("Pick the items, what went wrong, and add a photo");
      return;
    }

    startTransition(async () => {
      const result = await createReturnRequest({
        orderId,
        deliveryId,
        itemIds,
        type,
        reason,
        description: description || undefined,
        images,
      });

      if (result.success) {
        toast.success("Reported. We'll look at the photos and get back to you.");
        router.push(`/account/orders/${orderId}`);
      } else {
        toast.error(result.error ?? "Something went wrong");
      }
    });
  }

  return (
    <Card className="mt-6">
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Which items? <span className="text-destructive">*</span></legend>
            {items.map((item) => (
              <label key={item.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={itemIds.includes(item.id)}
                  onChange={(e) =>
                    setItemIds((ids) => (e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id)))
                  }
                />
                {item.quantity} × {item.name}
              </label>
            ))}
          </fieldset>

          <ChoiceGroup
            required
            label="What would you like?"
            layout="cards"
            options={REQUEST_TYPES}
            value={type}
            onChange={setType}
          />

          <ChoiceGroup
            required
            label="What went wrong?"
            options={COMPLAINT_REASONS.map((r) => ({ value: r, label: r }))}
            value={reason}
            onChange={setReason}
          />

          <div className="space-y-2">
            <Label>Description (optional)</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue in detail…"
              rows={4}
            />
          </div>

          <div className="space-y-2">
            <Label>Photos <span className="text-destructive">*</span></Label>
            <ImageUpload
              folder={MEDIA_FOLDERS.RETURNS}
              value={images}
              onChange={setImages}
              max={6}
              label="Add photos"
              hint="At least one, showing the problem"
            />
          </div>

          <Button
            type="submit"
            disabled={isPending || !type || !reason || itemIds.length === 0 || images.length === 0}
            aria-busy={isPending}
            size="lg"
            className="w-full"
          >
            <ButtonSpinner pending={isPending} />
            {isPending ? "Sending…" : "Report the problem"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
