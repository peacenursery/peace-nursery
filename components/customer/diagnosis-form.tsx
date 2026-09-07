"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Bug,
  CheckCircle2,
  CircleDashed,
  Cloud,
  CloudSun,
  Droplet,
  HelpCircle,
  Leaf,
  Loader2,
  Scissors,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/customer/image-upload";
import { createTicket } from "@/lib/actions/support";
import { cn } from "@/lib/utils";

/**
 * Symptoms a customer can recognise without knowing any botany. The label is
 * what lands in the ticket, so the wording has to be useful to whoever picks
 * it up — "Yellowing leaves" is a triage category, "Something else" is a
 * prompt to read the description.
 */
const SYMPTOMS = [
  { id: "yellowing", label: "Yellowing leaves", icon: Leaf },
  { id: "drooping", label: "Drooping or wilting", icon: Droplet },
  { id: "spots", label: "Brown spots", icon: CircleDashed },
  { id: "pests", label: "Pests or bugs", icon: Bug },
  { id: "dropping", label: "Dropping leaves", icon: Scissors },
  { id: "other", label: "Something else", icon: HelpCircle },
] as const;

const WATERING = [
  { id: "often", label: "Often", detail: "The soil is usually damp" },
  { id: "sometimes", label: "Sometimes", detail: "The top of the soil dries out" },
  { id: "rarely", label: "Rarely", detail: "It dries out completely first" },
] as const;

const LIGHT = [
  { id: "direct", label: "Bright, direct", icon: Sun },
  { id: "indirect", label: "Bright, indirect", icon: CloudSun },
  { id: "low", label: "Low light", icon: Cloud },
] as const;

const TOTAL_STEPS = 4;

/**
 * Dr. Green: a guided way into the support queue, not a diagnosis engine.
 *
 * The wizard collects what a grower would ask on the phone — symptoms, which
 * plant, how it is watered and lit — and sends it as one well-formed ticket.
 * What it deliberately does NOT do is print a verdict at the end. Nothing
 * here can tell overwatering from root rot from a spider mite, and a screen
 * that says "Diagnosis: Overwatering" with a treatment plan would be the app
 * inventing horticultural advice about a plant it has never seen. So the last
 * step confirms what was sent and who is reading it.
 *
 * Submission goes through createTicket, inheriting that action's auth check,
 * ownership rules and rate limiting rather than opening a second door into
 * the same table.
 */
export function DiagnosisForm({
  signedIn,
  plantSuggestions,
}: {
  signedIn: boolean;
  /** Real catalogue names, so the chips are things we actually sell. */
  plantSuggestions: string[];
}) {
  const [step, setStep] = useState(1);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [plantName, setPlantName] = useState("");
  const [watering, setWatering] = useState<string | null>(null);
  const [light, setLight] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();

  const chosenSymptoms = SYMPTOMS.filter((s) => symptoms.includes(s.id));
  const canLeaveStepOne = symptoms.length > 0;

  function toggleSymptom(id: string) {
    setSymptoms((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }

  function submit() {
    if (!canLeaveStepOne) return;

    // One readable block rather than a JSON blob: a grower reads this in the
    // admin support queue, and every line is something they would otherwise
    // have to ask for.
    const lines = [
      `Symptoms: ${chosenSymptoms.map((s) => s.label).join(", ")}`,
      plantName.trim() ? `Plant: ${plantName.trim()}` : "Plant: not sure",
      `Watering: ${WATERING.find((w) => w.id === watering)?.label ?? "not said"}`,
      `Light: ${LIGHT.find((l) => l.id === light)?.label ?? "not said"}`,
    ];

    if (description.trim()) {
      lines.push("", description.trim());
    }

    startTransition(async () => {
      try {
        await createTicket({
          subject: `Plant diagnosis — ${chosenSymptoms.map((s) => s.label).join(", ")}`,
          message: lines.join("\n"),
          images,
        });
        setSent(true);
        setStep(TOTAL_STEPS);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Could not send that"
        );
      }
    });
  }

  return (
    <div className="mx-auto max-w-3xl overflow-hidden rounded-3xl bg-pn-ivory ring-1 ring-foreground/8">
      <div className="h-1.5 w-full bg-pn-sage-100">
        <div
          className="h-full bg-pn-green-600 transition-[width] duration-500"
          style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
          role="progressbar"
          aria-valuenow={step}
          aria-valuemin={1}
          aria-valuemax={TOTAL_STEPS}
          aria-label="Diagnosis progress"
        />
      </div>

      <div className="p-6 md:p-10">
        {step === 1 && (
          <div>
            <header className="text-center">
              <span className="inline-block rounded-full bg-pn-sage-100 px-3 py-1 text-xs font-semibold text-pn-green-700">
                Dr. Green
              </span>
              <h1 className="pn-editorial mt-4 text-3xl leading-tight md:text-4xl">
                Tell us what&rsquo;s wrong
              </h1>
              <p className="mx-auto mt-3 max-w-lg text-muted-foreground">
                Pick everything you can see. A photo helps more than any
                description — our growers read these themselves.
              </p>
            </header>

            <div className="mt-8 rounded-2xl border-2 border-dashed border-pn-sage-400 bg-pn-sage-50 p-6 text-center">
              <ImageUpload
                folder="support"
                value={images}
                onChange={setImages}
                max={3}
                label="Add a photo of the plant"
                hint="JPG or PNG"
              />
            </div>

            <fieldset className="mt-8">
              <legend className="sr-only">Symptoms</legend>
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {SYMPTOMS.map(({ id, label, icon: Icon }) => {
                  const active = symptoms.includes(id);
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => toggleSymptom(id)}
                        aria-pressed={active}
                        className={cn(
                          "flex w-full flex-col items-center gap-2 rounded-2xl px-3 py-5 text-center text-sm transition-colors",
                          active
                            ? "bg-pn-green-50 ring-2 ring-pn-green-600"
                            : "bg-pn-sage-50 ring-1 ring-foreground/8 hover:bg-pn-sage-100"
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-5",
                            active ? "text-pn-green-700" : "text-pn-sage-600"
                          )}
                          aria-hidden
                        />
                        {label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <div className="mt-8 flex justify-end">
              <Button
                size="lg"
                onClick={() => setStep(2)}
                disabled={!canLeaveStepOne}
              >
                Next step
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <header className="text-center">
              <h2 className="pn-editorial text-3xl leading-tight md:text-4xl">
                What sort of plant is it?
              </h2>
              <p className="mt-3 text-muted-foreground">
                A best guess is fine, and so is skipping this.
              </p>
            </header>

            <div className="mt-8">
              <label htmlFor="plant-name" className="sr-only">
                Plant name
              </label>
              <Input
                id="plant-name"
                value={plantName}
                onChange={(e) => setPlantName(e.target.value)}
                placeholder="e.g. Snake plant, money plant…"
              />

              {plantSuggestions.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {plantSuggestions.map((name) => (
                    <li key={name}>
                      <button
                        type="button"
                        onClick={() => setPlantName(name)}
                        aria-pressed={plantName === name}
                        className={cn(
                          "min-h-9 rounded-full border px-3.5 text-sm transition-colors",
                          plantName === name
                            ? "border-primary bg-pn-green-50 font-medium text-primary"
                            : "border-border bg-pn-neutral-0 hover:border-pn-sage-400"
                        )}
                      >
                        {name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <StepNav onBack={() => setStep(1)} onNext={() => setStep(3)} />
          </div>
        )}

        {step === 3 && (
          <div>
            <header className="text-center">
              <h2 className="pn-editorial text-3xl leading-tight md:text-4xl">
                How do you look after it?
              </h2>
              <p className="mt-3 text-muted-foreground">
                Watering and light explain most of what goes wrong indoors.
              </p>
            </header>

            <fieldset className="mt-8">
              <legend className="text-sm font-medium">
                How often do you water it?
              </legend>
              <ul className="mt-3 grid gap-3 md:grid-cols-3">
                {WATERING.map((option) => (
                  <li key={option.id}>
                    <OptionCard
                      active={watering === option.id}
                      onClick={() => setWatering(option.id)}
                    >
                      <span className="block text-sm font-medium">
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {option.detail}
                      </span>
                    </OptionCard>
                  </li>
                ))}
              </ul>
            </fieldset>

            <fieldset className="mt-8">
              <legend className="text-sm font-medium">
                What light does it get?
              </legend>
              <ul className="mt-3 grid gap-3 md:grid-cols-3">
                {LIGHT.map(({ id, label, icon: Icon }) => (
                  <li key={id}>
                    <OptionCard active={light === id} onClick={() => setLight(id)}>
                      <Icon
                        className="mx-auto size-5 text-pn-sage-600"
                        aria-hidden
                      />
                      <span className="mt-1.5 block text-sm font-medium">
                        {label}
                      </span>
                    </OptionCard>
                  </li>
                ))}
              </ul>
            </fieldset>

            <div className="mt-8 space-y-2">
              <label htmlFor="diagnosis-detail" className="text-sm font-medium">
                Anything else worth knowing?
              </label>
              <Textarea
                id="diagnosis-detail"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="When it started, whether it was repotted recently, where it sits…"
              />
            </div>

            {signedIn ? (
              <div className="mt-8 flex items-center justify-between gap-3">
                <Button variant="outline" size="lg" onClick={() => setStep(2)}>
                  <ArrowLeft data-icon="inline-start" />
                  Back
                </Button>
                <Button size="lg" onClick={submit} disabled={pending}>
                  {pending && <Loader2 className="size-4 animate-spin" />}
                  Send to our growers
                </Button>
              </div>
            ) : (
              // The ticket needs an owner, so there is no anonymous path.
              // Saying so here beats letting someone fill in three steps and
              // a photo upload before discovering it.
              <div className="mt-8 rounded-2xl bg-pn-gold-50 p-5 text-sm">
                <p className="font-medium">Sign in to send this</p>
                <p className="mt-1 text-muted-foreground">
                  Your diagnosis becomes a conversation in your account, which
                  is where our reply will land.
                </p>
                <Button size="lg" className="mt-4" asChild>
                  <Link href="/auth/login?next=/services/diagnosis">
                    Sign in and continue
                  </Link>
                </Button>
              </div>
            )}
          </div>
        )}

        {step === 4 && sent && (
          <div className="text-center">
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-pn-green-50 text-pn-green-700">
              <CheckCircle2 className="size-7" aria-hidden />
            </span>
            <h2 className="pn-editorial mt-6 text-3xl leading-tight">
              It&rsquo;s with our growers
            </h2>
            <p className="mx-auto mt-3 max-w-md text-muted-foreground">
              A person reads every one of these — usually the same day. The
              reply arrives in the chat window at the corner of the screen, and
              you will get a notification when it does.
            </p>

            {/* What we actually sent, so they can see nothing was lost and
                correct us in the reply if something is wrong. */}
            <dl className="mx-auto mt-8 max-w-md space-y-2 rounded-2xl bg-pn-sage-50 p-5 text-left text-sm">
              <Summary label="Symptoms">
                {chosenSymptoms.map((s) => s.label).join(", ")}
              </Summary>
              <Summary label="Plant">
                {plantName.trim() || "Not sure"}
              </Summary>
              <Summary label="Watering">
                {WATERING.find((w) => w.id === watering)?.label ?? "Not said"}
              </Summary>
              <Summary label="Light">
                {LIGHT.find((l) => l.id === light)?.label ?? "Not said"}
              </Summary>
              <Summary label="Photos">
                {images.length > 0
                  ? `${images.length} attached`
                  : "None attached"}
              </Summary>
            </dl>

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button size="lg" asChild>
                <Link href="/shop">Browse the shop</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/account/plants">My plants</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Summary({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium">{children}</dd>
    </div>
  );
}

function OptionCard({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "w-full rounded-2xl px-4 py-4 text-center transition-colors",
        active
          ? "bg-pn-green-50 ring-2 ring-pn-green-600"
          : "bg-pn-sage-50 ring-1 ring-foreground/8 hover:bg-pn-sage-100"
      )}
    >
      {children}
    </button>
  );
}

function StepNav({
  onBack,
  onNext,
}: {
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="mt-8 flex items-center justify-between gap-3">
      <Button variant="outline" size="lg" onClick={onBack}>
        <ArrowLeft data-icon="inline-start" />
        Back
      </Button>
      <Button size="lg" onClick={onNext}>
        Next step
        <ArrowRight data-icon="inline-end" />
      </Button>
    </div>
  );
}
