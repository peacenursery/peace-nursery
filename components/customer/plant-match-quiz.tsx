"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Three questions, then a filtered shop URL.
 *
 * Every answer maps onto a column that actually exists on Product, so the
 * result is a real query rather than a curated guess: light → lightNeed,
 * routine → waterNeed, pets → petSafe. Nothing is stored and no email is
 * asked for — the quiz is a filter builder with a friendlier face, and
 * pretending otherwise would be the dishonest version of this feature.
 *
 * Answers that mean "no preference" contribute no parameter at all, so a
 * shortlist never narrows on something the customer did not actually say.
 */
const QUESTIONS = [
  {
    id: "lightNeed",
    question: "How much light does the spot get?",
    help: "Think about the brightest hour of the day, not the darkest.",
    options: [
      { value: "LOW", label: "Not much", detail: "Away from a window, or a north-facing room" },
      { value: "MEDIUM", label: "A bright room", detail: "Light all day, but no sun on the leaves" },
      { value: "BRIGHT_INDIRECT", label: "Near a window", detail: "Bright, with sun early or late" },
      { value: "FULL_SUN", label: "Full sun", detail: "A balcony or terrace that bakes" },
    ],
  },
  {
    id: "waterNeed",
    question: "How often will you actually water it?",
    help: "Be honest here — this is the question that decides whether it lives.",
    options: [
      { value: "LOW", label: "I forget", detail: "Every few weeks, when I remember" },
      { value: "MODERATE", label: "About weekly", detail: "It fits into a Sunday routine" },
      { value: "HIGH", label: "I enjoy fussing", detail: "Happy to check on it twice a week" },
      { value: "", label: "No preference", detail: "Show me everything" },
    ],
  },
  {
    id: "petSafe",
    question: "Does a cat or dog share the room?",
    help: "Plenty of common houseplants are toxic if they get chewed.",
    options: [
      { value: "true", label: "Yes — keep it safe", detail: "Only show plants that are non-toxic" },
      { value: "", label: "No pets", detail: "Anything goes" },
    ],
  },
] as const;

export function PlantMatchQuiz() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const current = QUESTIONS[step];
  const isLast = step === QUESTIONS.length - 1;

  function choose(value: string) {
    const next = { ...answers, [current.id]: value };
    setAnswers(next);

    if (!isLast) {
      setStep(step + 1);
      return;
    }

    // Empty answers are dropped rather than sent as blanks: `?waterNeed=`
    // would read as a filter the customer never chose.
    const params = new URLSearchParams();
    for (const [key, val] of Object.entries(next)) {
      if (val) params.set(key, val);
    }
    params.set("matched", "1");
    router.push(`/shop?${params.toString()}`);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between gap-4">
        <p className="pn-eyebrow text-pn-green-700">
          Question {step + 1} of {QUESTIONS.length}
        </p>
        {step > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setStep(step - 1)}>
            <ArrowLeft data-icon="inline-start" />
            Back
          </Button>
        )}
      </div>

      {/* Progress is a plain meter, not an animated bar: it answers "how much
          longer" and nothing else. */}
      <div
        className="mt-3 h-1 overflow-hidden rounded-full bg-pn-sage-200"
        role="progressbar"
        aria-valuenow={step + 1}
        aria-valuemin={1}
        aria-valuemax={QUESTIONS.length}
        aria-label="Quiz progress"
      >
        <div
          className="h-full rounded-full bg-pn-green-600 transition-[width] duration-300"
          style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }}
        />
      </div>

      <h1 className="pn-editorial mt-8 text-3xl leading-tight md:text-4xl">
        {current.question}
      </h1>
      <p className="mt-2 text-muted-foreground">{current.help}</p>

      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {current.options.map((option) => (
          <li key={option.label}>
            <button
              type="button"
              onClick={() => choose(option.value)}
              className="group flex h-full w-full flex-col rounded-2xl bg-pn-ivory p-5 text-left ring-1 ring-foreground/8 transition-all hover:-translate-y-0.5 hover:shadow-pn-md focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="text-base font-semibold">{option.label}</span>
              <span className="mt-1 text-sm text-muted-foreground">
                {option.detail}
              </span>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
                {isLast ? "See my matches" : "Next"}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </span>
            </button>
          </li>
        ))}
      </ul>

      <p className="mt-8 text-center text-sm text-muted-foreground">
        Would rather just look?{" "}
        <Link href="/shop" className="text-primary underline-offset-4 hover:underline">
          Browse the whole shop
        </Link>
        .
      </p>
    </div>
  );
}
