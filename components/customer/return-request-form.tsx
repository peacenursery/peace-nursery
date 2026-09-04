"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createReturnRequest } from "@/lib/actions/returns";
import { ImageUpload } from "@/components/customer/image-upload";
import { MEDIA_FOLDERS } from "@/lib/constants";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";

const REQUEST_TYPES = [
  { value: "RETURN", label: "Return" },
  { value: "REPLACEMENT", label: "Replacement" },
  { value: "REFUND", label: "Refund" },
];

const REASONS = [
  "Damaged",
  "Dead on arrival",
  "Wrong product",
  "Missing product",
  "Quality issue",
];

interface ReturnRequestFormProps {
  orderId: string;
}

export function ReturnRequestForm({ orderId }: ReturnRequestFormProps) {
  const [type, setType] = useState("");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!type || !reason) {
      toast.error("Please fill in all required fields");
      return;
    }

    startTransition(async () => {
      const result = await createReturnRequest({
        orderId,
        type,
        reason,
        description: description || undefined,
        images,
      });

      if (result.success) {
        toast.success("Return request submitted successfully");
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
          <div className="space-y-2">
            <Label>Request Type *</Label>
            <Select value={type} onValueChange={(v) => v && setType(v)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {REQUEST_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Reason *</Label>
            <Select value={reason} onValueChange={(v) => v && setReason(v)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select reason" />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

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
            <Label>Photos</Label>
            <ImageUpload
              folder={MEDIA_FOLDERS.RETURNS}
              value={images}
              onChange={setImages}
              max={6}
              label="Add photos"
              hint="Photos speed this up a lot"
            />
          </div>

          <Button
            type="submit"
            disabled={isPending || !type || !reason}
            className="w-full"
          >
            {isPending ? "Submitting…" : "Submit Request"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
