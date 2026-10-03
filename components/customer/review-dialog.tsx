"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { createReview } from "@/lib/actions/reviews";
import { ImageUpload } from "@/components/customer/image-upload";
import { StarRating } from "@/components/customer/star-rating";
import {
  IllustrationLeafyPlant,
  IllustrationParcel,
} from "@/components/shared/illustrations";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MEDIA_FOLDERS } from "@/lib/constants";

/**
 * The review flow, as a dialog.
 *
 * It was a `<details>` disclosure inside the reviews section, which put an
 * eight-field form in the middle of a page someone was reading — and pushed
 * every existing review two screens down the moment it opened.
 *
 * TWO steps, not the four the reference flow uses. That flow spends a whole
 * screen collecting an email address and a display name because it accepts
 * reviews from strangers; `createReview` refuses anyone who is not signed in,
 * so we already hold both. Asking again would be a screen of questions we
 * know the answers to. The reference also gives rating its own full screen
 * for what is a single tap, and splits media onto a fourth — both fold into
 * the two steps here.
 *
 *   1. Rate      — the product, and five stars. One tap, then it advances.
 *   2. Write     — title, review, photos. All of it at once.
 *   ✓  Done      — what happens next, stated plainly.
 *
 * What makes it ours rather than a copy: the product sits in the brand's arch
 * rather than a plain square, the stars are Marigold (a star is gold, and the
 * rating pill on every product card already is), progress is the accent rule
 * from `SectionHeading` rather than numbered dots, and the headings are
 * Fraunces over Cream while every control stays Jakarta on Ivory.
 */

type Step = "rate" | "write" | "done";

const RATING_WORDS: Record<number, string> = {
  1: "Not good",
  2: "Meh",
  3: "Theek hai",
  4: "Really good",
  5: "Obsessed",
};

export function ReviewDialog({
  productId,
  productName,
  productImage,
  trigger,
}: {
  productId: string;
  productName: string;
  productImage?: { url: string; alt?: string | null } | null;
  /** Defaults to the standard "Write a review" button. */
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("rate");
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    return () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    };
  }, []);

  /**
   * Picking a star moves on by itself.
   *
   * The short delay is not decoration — it lets someone see which star they
   * landed on before the panel changes under them, and it leaves room to
   * correct a misfire on a phone. Anyone who has asked for reduced motion has
   * asked not to be moved around unexpectedly, so for them it is instant and
   * the panel simply is the next step.
   */
  function chooseRating(value: number) {
    setRating(value);
    setError(null);
    if (advanceTimer.current) clearTimeout(advanceTimer.current);

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    advanceTimer.current = setTimeout(() => setStep("write"), reduced ? 0 : 420);
  }

  function reset() {
    setStep("rate");
    setRating(0);
    setTitle("");
    setComment("");
    setImages([]);
    setError(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Validated here as well as on the server: an error that arrives after a
    // round trip has already cost the customer the wait.
    if (rating === 0) {
      setStep("rate");
      setError("Pick a rating first.");
      return;
    }
    if (comment.trim().length < 10) {
      setError("Tell us a bit more — at least a sentence.");
      commentRef.current?.focus();
      return;
    }

    startTransition(async () => {
      const result = await createReview({
        productId,
        rating,
        title: title.trim() || undefined,
        comment: comment.trim(),
        images,
      });

      if (result.success) {
        setStep("done");
      } else {
        // Plain, and it says what to do (Guide §40 — errors never joke).
        setError(
          result.error === "Not authenticated"
            ? "Your session expired. Sign in again and your review will post."
            : "That did not send. Check your connection and try once more."
        );
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Reset only after the close animation, or the panel visibly
        // rewinds to step one on its way out.
        if (!next) setTimeout(reset, 200);
      }}
    >
      <DialogTrigger
        render={trigger ? undefined : <Button size="lg" variant="outline" />}
      >
        {trigger ?? "Write a review"}
      </DialogTrigger>

      <DialogContent className="max-h-[90dvh] w-full gap-0 overflow-y-auto bg-pn-cream p-0 sm:max-w-lg">
        <Progress step={step} />

        <div className="px-6 pt-7 pb-6 sm:px-8 sm:pb-8">
          {step === "rate" && (
            <RateStep
              productName={productName}
              productImage={productImage}
              rating={rating}
              onChoose={chooseRating}
              error={error}
            />
          )}

          {step === "write" && (
            <WriteStep
              productName={productName}
              rating={rating}
              title={title}
              comment={comment}
              images={images}
              commentRef={commentRef}
              error={error}
              isPending={isPending}
              onTitle={setTitle}
              onComment={setComment}
              onImages={setImages}
              onBack={() => {
                setError(null);
                setStep("rate");
              }}
              onSubmit={submit}
            />
          )}

          {step === "done" && <DoneStep onClose={() => setOpen(false)} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Progress, as the brand's accent rule rather than numbered dots.
 *
 * `01 / 02 / 03` markers are only honest when the content is a sequence —
 * this one is, but two steps do not need to be counted, they need to be seen.
 * The rule fills; the live region beneath it says the same thing in words,
 * because a width is not something a screen reader can report.
 */
function Progress({ step }: { step: Step }) {
  const pct = step === "rate" ? 50 : 100;

  return (
    <div className="sticky top-0 z-10 bg-pn-cream/95 backdrop-blur-sm">
      <div
        aria-hidden
        className="h-1 w-full bg-pn-sage-200"
      >
        <div
          className="h-full bg-pn-marigold transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {step === "rate"
          ? "Step 1 of 2: rate this product"
          : step === "write"
            ? "Step 2 of 2: write your review"
            : "Review sent"}
      </p>
    </div>
  );
}

function RateStep({
  productName,
  productImage,
  rating,
  onChoose,
  error,
}: {
  productName: string;
  productImage?: { url: string; alt?: string | null } | null;
  rating: number;
  onChoose: (value: number) => void;
  error: string | null;
}) {
  return (
    <div className="pn-stack text-center">
      <DialogTitle className="text-[length:var(--pn-text-h3)]">
        Kaisa laga?
      </DialogTitle>
      <DialogDescription className="pn-lede mx-auto">
        One tap. The writing bit comes next.
      </DialogDescription>

      {/* The arch, not a square — it is the shape every image well on this
          site uses, and it is the cheapest way for a dialog to still read as
          Peace Nursery. */}
      <div className="pn-arch relative mx-auto mt-7 aspect-4/5 w-36 bg-pn-sage-100">
        {productImage ? (
          <Image
            src={productImage.url}
            alt=""
            aria-hidden
            fill
            className="object-cover"
            sizes="144px"
          />
        ) : (
          <span className="flex size-full items-center justify-center">
            <IllustrationLeafyPlant className="size-16" />
          </span>
        )}
      </div>

      <p className="mt-4 font-semibold">{productName}</p>

      <div className="mt-6 flex justify-center">
        <StarRating value={rating} onChange={onChoose} size="lg" />
      </div>

      {/* A word, not just Poor↔Great endpoints: it confirms the tap landed
          where the customer meant, which is what the auto-advance depends
          on. Fixed height so the panel does not jump when it appears. */}
      <p
        className="mt-1 flex h-6 items-center justify-center text-sm font-semibold text-pn-green-700"
        aria-live="polite"
      >
        {rating > 0 ? RATING_WORDS[rating] : ""}
      </p>

      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}

function WriteStep({
  productName,
  rating,
  title,
  comment,
  images,
  commentRef,
  error,
  isPending,
  onTitle,
  onComment,
  onImages,
  onBack,
  onSubmit,
}: {
  productName: string;
  rating: number;
  title: string;
  comment: string;
  images: string[];
  commentRef: React.RefObject<HTMLTextAreaElement | null>;
  error: string | null;
  isPending: boolean;
  onTitle: (v: string) => void;
  onComment: (v: string) => void;
  onImages: (v: string[]) => void;
  onBack: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit}>
      <div className="pn-stack">
        <DialogTitle className="text-[length:var(--pn-text-h3)]">
          Ab thoda likh do
        </DialogTitle>
        <DialogDescription className="pn-lede">
          What surprised you, what you would tell a friend. A couple of lines
          is plenty.
        </DialogDescription>
      </div>

      {/* The rating stays visible and stays editable — it is the one thing
          already decided, and hiding it behind Back would make someone
          re-navigate to change a tap. */}
      <div className="mt-6 flex items-center gap-3 rounded-inset bg-pn-sage-100 px-4 py-3">
        <StarRating value={rating} size="sm" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {RATING_WORDS[rating]}
        </span>
        <button
          type="button"
          onClick={onBack}
          className="shrink-0 text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          Change
        </button>
        <span className="sr-only">
          Your rating for {productName} is {rating} out of 5
        </span>
      </div>

      <div className="mt-6 space-y-5">
        <div className="space-y-2">
          <Label htmlFor="pn-review-comment">Your review</Label>
          <Textarea
            id="pn-review-comment"
            ref={commentRef}
            value={comment}
            onChange={(e) => onComment(e.target.value)}
            placeholder="How is it settling in?"
            rows={5}
            required
            minLength={10}
            aria-describedby="pn-review-comment-hint"
          />
          <p id="pn-review-comment-hint" className="text-xs text-muted-foreground">
            At least a sentence.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="pn-review-title">
            Headline{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <Input
            id="pn-review-title"
            value={title}
            onChange={(e) => onTitle(e.target.value)}
            placeholder="Sum it up in a few words"
            maxLength={80}
          />
        </div>

        <div className="space-y-2">
          <Label>
            Photos{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <ImageUpload
            folder={MEDIA_FOLDERS.REVIEWS}
            value={images}
            onChange={onImages}
            max={4}
            label="Add photos"
            hint="A photo is the most useful thing in any review"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-5 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-7 flex items-center justify-between gap-4">
        <Button type="button" variant="ghost" size="lg" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" />
          Back
        </Button>

        <Button type="submit" size="lg" disabled={isPending} aria-busy={isPending}>
          <ButtonSpinner pending={isPending} />
          {isPending ? "Sending…" : "Post review"}
        </Button>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Reviews are read by a person before they appear. Your name shows; your
        email never does.
      </p>
    </form>
  );
}

function DoneStep({ onClose }: { onClose: () => void }) {
  return (
    <div className="pn-stack py-4 text-center">
      <IllustrationParcel className="mx-auto size-24" />

      <DialogTitle className="mt-6 text-[length:var(--pn-text-h3)]">
        Review bhej diya.
      </DialogTitle>
      <DialogDescription className="pn-lede mx-auto">
        A person at the nursery reads every review before it goes up, so give
        it a day or two. Thank you — this is the thing that actually helps the
        next person choose.
      </DialogDescription>

      <Button size="lg" className="mt-7" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}
