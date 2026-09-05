"use client";

import { useState, useTransition } from "react";
import { createReview } from "@/lib/actions/reviews";
import { ImageUpload } from "@/components/customer/image-upload";
import { MEDIA_FOLDERS } from "@/lib/constants";
import { StarRating } from "@/components/customer/star-rating";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

interface ReviewFormProps {
  productId: string;
  onSuccess?: () => void;
}

export function ReviewForm({ productId, onSuccess }: ReviewFormProps) {
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (rating === 0) {
      toast.error("Please select a rating");
      return;
    }

    startTransition(async () => {
      const result = await createReview({
        productId,
        rating,
        title: title || undefined,
        comment: comment || undefined,
        images,
      });

      if (result.success) {
        toast.success("Review submitted! It will appear after moderation.");
        setRating(0);
        setTitle("");
        setComment("");
        setImages([]);
        onSuccess?.();
      } else {
        toast.error(result.error ?? "Failed to submit review");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Every Label here was floating free with no `htmlFor`, so none of
          these fields had a programmatic name. */}
      <div className="space-y-2">
        <Label id="pn-review-rating-label">How was it?</Label>
        <StarRating value={rating} onChange={setRating} size="lg" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="pn-review-title">Title (optional)</Label>
        <Input
          id="pn-review-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Sum it up in a few words"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="pn-review-comment">Your review (optional)</Label>
        <Textarea
          id="pn-review-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="How is it settling in?"
          rows={4}
        />
      </div>

      <div className="space-y-2">
        <Label>Photos (optional)</Label>
        <ImageUpload
          folder={MEDIA_FOLDERS.REVIEWS}
          value={images}
          onChange={setImages}
          max={4}
          label="Add photos"
          hint="Show us how it's settling in"
        />
      </div>

      <Button type="submit" size="lg" disabled={isPending || rating === 0}>
        {isPending ? "Sending…" : "Post review"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Reviews are read by a person before they appear.
      </p>
    </form>
  );
}
