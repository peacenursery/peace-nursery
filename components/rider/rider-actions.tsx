"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { CheckCircle2, KeyRound, Loader2, Phone, QrCode } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import { BagList, type BagItem } from "@/components/outlet/pack-order";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { ImageUpload } from "@/components/customer/image-upload";
import { EditSheet } from "@/components/shared/edit-sheet";
import {
  checkCodOnlinePaid,
  completeRiderDelivery,
  failRiderDelivery,
  resendRiderDeliveryCode,
  sendCodPaymentLink,
  showCodQr,
  startRiderDelivery,
} from "@/lib/actions/rider";
import { DELIVERY_FAIL_REASONS, DELIVERY_PROOF_REASONS, MEDIA_FOLDERS } from "@/lib/constants";
import { errorText } from "@/lib/user-error";
import { cn } from "@/lib/utils";

/** DESIGN.md "Rider app": 56px primary actions — one hand, outdoors, on the move. */
const PRIMARY = "h-14 w-full rounded-[0.875rem] text-base font-bold";

/** Every reason in the open, one big row each: no list to open with a bag in one hand. */
function ReasonList({ label, reasons, value, onChange }: { label: string; reasons: readonly string[]; value: string; onChange: (v: string) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 font-bold">{label}</legend>
      <div className="space-y-2">
        {reasons.map((r) => (
          <label
            key={r}
            className={cn(
              "flex min-h-13 cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 px-4 font-semibold has-focus-visible:ring-3 has-focus-visible:ring-primary/40",
              r === value ? "border-primary bg-pn-green-100" : "border-pn-neutral-300 bg-pn-ivory hover:bg-pn-sage-100"
            )}
          >
            {r}
            <input type="radio" name={name} value={r} checked={r === value} onChange={() => onChange(r)} className="size-5 shrink-0 accent-pn-green-700" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** "1 Take the money", "2 Ask for the code": the order things happen in at the door. */
function Step({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-3xl bg-pn-ivory p-4 shadow-pn-xs sm:p-5">
      <h2 className="flex flex-wrap items-center gap-3 text-[1.0625rem] font-bold">
        <span aria-hidden className="grid size-7 place-items-center rounded-full bg-primary text-sm text-primary-foreground">
          {n}
        </span>
        {title}
        {aside}
      </h2>
      {children}
    </section>
  );
}

/** What the rider does next with one delivery. */
export function RiderActions({
  deliveryId,
  status,
  codDue,
  codLinkUrl,
  triesLeft,
  phone,
  bag,
}: {
  deliveryId: string;
  status: string;
  codDue: number;
  codLinkUrl: string | null;
  /** Set once a wrong OTP has been typed. */
  triesLeft: number | null;
  /** tel: link, for one more call before giving up. */
  phone: string | null;
  bag: BagItem[];
}) {
  const [otp, setOtp] = useState("");
  const [photo, setPhoto] = useState<string[]>([]);
  const [proofReason, setProofReason] = useState<string>(DELIVERY_PROOF_REASONS[0]);
  const [failReason, setFailReason] = useState<string>(DELIVERY_FAIL_REASONS[0]);
  const [cod, setCod] = useState<"CASH" | "UPI">("CASH");
  const [link, setLink] = useState(codLinkUrl);
  const [paidOnline, setPaidOnline] = useState(false);
  const [pending, startTransition] = useTransition();
  const [ticked, setTicked] = useState<string[]>([]);
  const router = useRouter();
  const otpId = useId();

  function run(task: () => Promise<unknown>, done: string) {
    startTransition(async () => {
      try {
        await task();
        toast.success(done);
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
      }
      router.refresh();
    });
  }

  if (status === "READY") {
    return (
      <section className="space-y-4 rounded-3xl bg-pn-ivory p-4 shadow-pn-xs sm:p-5">
        <BagList items={bag} title="Check the bag" ticked={ticked} onTick={setTicked} />
        <Button className={PRIMARY} disabled={pending} onClick={() => run(() => startRiderDelivery(deliveryId), "On the way")}>
          <ButtonSpinner pending={pending} />
          Picked up, start delivery
        </Button>
        <p className="text-center text-sm text-pn-neutral-650">Something missing or damaged? Tell the shop before you leave.</p>
      </section>
    );
  }
  if (status !== "OUT_FOR_DELIVERY") return null;

  // Online: the server re-checks with Cashfree anyway; this just stops a tap
  // before the money shows up.
  const unpaid = codDue > 0 && cod === "UPI" && !paidOnline;
  const doneLabel = codDue > 0 ? (cod === "CASH" ? "Cash collected, delivered" : "Paid online, delivered") : "Delivered";

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => completeRiderDelivery(deliveryId, { otp, ...(codDue > 0 ? { cod } : {}) }), "Delivered");
      }}
    >
      {codDue > 0 ? (
        <Step n={1} title="Take the money">
          <p className="text-5xl leading-none font-extrabold tracking-[-0.03em] tabular-nums">{rupees(codDue)}</p>
          <ChoiceGroup
            label="How are they paying?"
            value={cod}
            // Once the money has come in online, it can't become cash too.
            onChange={(v) => !paidOnline && setCod(v as "CASH" | "UPI")}
            options={[
              { value: "CASH", label: "Cash" },
              { value: "UPI", label: "Online (scan QR)" },
            ]}
          />
          {cod === "UPI" && (
            <CodOnline deliveryId={deliveryId} amountPaise={codDue} initialLink={link} onLink={setLink} onPaid={setPaidOnline} />
          )}
        </Step>
      ) : (
        <p className="flex items-center gap-3 rounded-2xl bg-pn-green-100 px-4 py-3.5 font-semibold text-pn-green-900">
          <CheckCircle2 className="size-5 shrink-0" aria-hidden />
          Already paid. Don&apos;t collect any money.
        </p>
      )}

      <Step
        n={codDue > 0 ? 2 : 1}
        title="Ask for the 4-digit code"
        aside={triesLeft !== null && <span className="ml-auto text-sm font-semibold text-pn-warning-ink">{triesLeft} {triesLeft === 1 ? "try" : "tries"} left</span>}
      >
      <div className="space-y-2">
        {/* Right above the box it's about (it used to sit above the payment choice). */}
        <label htmlFor={otpId} className="flex gap-2 text-sm text-muted-foreground">
          <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
          It came on their WhatsApp with the order, and it&apos;s on their order page.
        </label>
        <Input
          id={otpId}
          placeholder="Code from the customer"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{4}"
          maxLength={4}
          className="h-16 rounded-2xl bg-pn-cream text-center text-3xl font-bold tracking-[0.5em] placeholder:text-base placeholder:font-normal placeholder:tracking-normal md:h-16 md:text-3xl md:[body:has(.pn-admin)_&]:h-16"
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
          required
        />
        <button
          type="button"
          disabled={pending}
          className="min-h-11 px-1 text-sm font-medium text-primary underline underline-offset-4 disabled:opacity-50"
          onClick={() => run(() => resendRiderDeliveryCode(deliveryId), "Code sent to their WhatsApp")}
        >
          They can&apos;t find it? Resend the code
        </button>
      </div>
      </Step>

      <Button
        type="submit"
        className={PRIMARY}
        disabled={pending || otp.length !== 4 || unpaid}
      >
        <ButtonSpinner pending={pending} />
        {doneLabel}
      </Button>
      <div className="flex flex-wrap justify-between gap-x-4 text-[0.9375rem]">
        <EditSheet
          trigger={
            <button type="button" className="min-h-11 px-1 font-medium text-primary underline underline-offset-4">
              No code? Take a photo
            </button>
          }
          title="Deliver with a photo instead"
          description="Take a photo of the order at the door. It's kept as proof."
          dirty={photo.length > 0}
          disabled={photo.length === 0 || unpaid}
          reset={() => {
            setPhoto([]);
            setProofReason(DELIVERY_PROOF_REASONS[0]);
          }}
          label={photo.length === 0 ? "Add the photo first" : unpaid ? "Waiting for the online payment" : doneLabel}
          save={async () => {
            await completeRiderDelivery(deliveryId, { proofPhoto: photo[0], proofReason, ...(codDue > 0 ? { cod } : {}) });
            return "Delivered";
          }}
        >
          <ImageUpload folder={MEDIA_FOLDERS.PROOFS} value={photo} onChange={setPhoto} max={1} label="Photo at the door" />
          <ReasonList label="Why no code?" reasons={DELIVERY_PROOF_REASONS} value={proofReason} onChange={setProofReason} />
          {codDue > 0 && (
            <p className="rounded-xl bg-pn-sage-100 px-4 py-3 text-sm">
              {cod === "CASH" ? (
                <>
                  Collect <strong>{rupees(codDue)}</strong> in cash before you leave.
                </>
              ) : (
                <>
                  {rupees(codDue)} {paidOnline ? "is paid online." : "has to come in online first. Close this to show the QR code."}
                </>
              )}
            </p>
          )}
        </EditSheet>
        <EditSheet
          trigger={
            <button type="button" className="min-h-11 px-1 font-medium text-pn-danger-ink underline underline-offset-4">
              Couldn&apos;t deliver
            </button>
          }
          title="What went wrong?"
          description="Take the order back to the nursery. They decide whether to send it again."
          dirty={false}
          reset={() => setFailReason(DELIVERY_FAIL_REASONS[0])}
          label="Take it back to the nursery"
          destructive
          save={async () => {
            await failRiderDelivery(deliveryId, { reason: failReason });
            return "Reported. Take it back to the nursery.";
          }}
        >
          {phone && (
            <a href={phone} className="flex min-h-14 items-center gap-3 rounded-2xl bg-pn-gold-100 px-4 font-semibold">
              <Phone className="size-5 shrink-0" aria-hidden />
              Call them once more first
            </a>
          )}
          <ReasonList label="What happened?" reasons={DELIVERY_FAIL_REASONS} value={failReason} onChange={setFailReason} />
        </EditSheet>
      </div>
    </form>
  );
}

/** How often the rider's screen asks whether the online payment has landed. */
const PAID_POLL_MS = 4000;

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

/**
 * COD paid online at the door. The rider shows a single-use UPI QR for the
 * exact amount (any UPI app can scan it); a customer who can't scan gets a
 * payment link by SMS instead. The screen polls until Cashfree reports the
 * money, then the rider can mark it delivered — and completeDelivery checks
 * with Cashfree again on the server.
 */
function CodOnline({
  deliveryId,
  amountPaise,
  initialLink,
  onLink,
  onPaid,
}: {
  deliveryId: string;
  amountPaise: number;
  initialLink: string | null;
  onLink: (url: string) => void;
  onPaid: (paid: boolean) => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [linkSent, setLinkSent] = useState(!!initialLink);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();

  function markPaid() {
    setPaid(true);
    onPaid(true);
  }

  function showQr() {
    setError(null);
    startBusy(async () => {
      try {
        const result = await showCodQr(deliveryId);
        if (result.paid) return markPaid();
        setQr(result.image);
        setLinkSent(false);
      } catch (e) {
        setError(errorText(e, "Could not make the QR code"));
      }
    });
  }

  function sendLink() {
    setError(null);
    startBusy(async () => {
      try {
        onLink(await sendCodPaymentLink(deliveryId));
        // The QR is closed on the server so the customer can't pay twice.
        setQr(null);
        setLinkSent(true);
        toast.success("Payment link sent to the customer's phone");
      } catch (e) {
        setError(errorText(e, "Could not send the link"));
      }
    });
  }

  // While a QR or link is out, watch for the money.
  useEffect(() => {
    if (paid || (!qr && !linkSent)) return;
    const timer = setInterval(() => {
      void checkCodOnlinePaid(deliveryId)
        .then((r) => {
          if (r.paid) markPaid();
        })
        .catch(() => null);
    }, PAID_POLL_MS);
    return () => clearInterval(timer);
    // markPaid only sets state and calls onPaid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paid, qr, linkSent, deliveryId]);

  if (paid) {
    return (
      <div role="status" className="flex flex-col items-center gap-1 rounded-xl bg-pn-sage-100 px-4 py-5 text-center">
        <CheckCircle2 className="size-10 text-pn-green-700" aria-hidden />
        <p className="text-lg font-semibold text-pn-green-700">{rupees(amountPaise)} received</p>
        <p className="text-sm text-muted-foreground">Paid online. Take the OTP and mark it delivered.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-center">
      {qr ? (
        <>
          <p className="text-sm text-muted-foreground">Ask the customer to scan with any UPI app</p>
          <p className="text-3xl font-semibold tabular-nums">{rupees(amountPaise)}</p>
          {/* Cashfree's UPI QR, a data: URL made for this one payment: not a
              candidate for next/image optimisation or caching. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qr}
            alt={`UPI QR code to pay ${rupees(amountPaise)} to Peace Nursery`}
            className="mx-auto h-auto w-full max-w-72 rounded-lg bg-white"
          />
          <Waiting />
        </>
      ) : linkSent ? (
        <>
          <p className="text-sm">Payment link sent to the customer&apos;s phone by SMS.</p>
          <Waiting />
        </>
      ) : (
        <Button type="button" className={PRIMARY} disabled={busy} onClick={showQr}>
          <ButtonSpinner pending={busy}>
            <QrCode data-icon="inline-start" />
          </ButtonSpinner>
          Show QR code
        </Button>
      )}

      {(qr || linkSent) && (
        <button
          type="button"
          disabled={busy}
          onClick={qr ? sendLink : showQr}
          className="min-h-11 text-sm text-primary underline underline-offset-4 disabled:opacity-50"
        >
          {qr ? "Can't scan? Text a payment link instead" : "Show the QR code instead"}
        </button>
      )}
      {!qr && !linkSent && (
        <button type="button" disabled={busy} onClick={sendLink} className="block min-h-11 w-full text-sm text-muted-foreground underline underline-offset-4">
          Or text a payment link to their phone
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Waiting() {
  return (
    <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      Waiting for the payment…
    </p>
  );
}
