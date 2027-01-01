"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { CheckCircle2, KeyRound, Loader2, QrCode } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

/** DESIGN.md "Rider app": 56px primary actions — one hand, outdoors, on the move. */
const PRIMARY = "h-14 w-full text-base";

const asItems = (list: readonly string[]) => Object.fromEntries(list.map((r) => [r, r]));

function ReasonSelect({ label, reasons, value, onChange }: { label: string; reasons: readonly string[]; value: string; onChange: (v: string) => void }) {
  return (
    <Select items={asItems(reasons)} value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger aria-label={label} className="w-full data-[size=default]:h-11 md:data-[size=default]:h-11">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {reasons.map((r) => (
          <SelectItem key={r} value={r}>
            {r}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** What the rider does next with one delivery. */
export function RiderActions({
  deliveryId,
  status,
  codDue,
  codLinkUrl,
}: {
  deliveryId: string;
  status: string;
  codDue: number;
  codLinkUrl: string | null;
}) {
  const [otp, setOtp] = useState("");
  const [photo, setPhoto] = useState<string[]>([]);
  const [proofReason, setProofReason] = useState<string>(DELIVERY_PROOF_REASONS[0]);
  const [failReason, setFailReason] = useState<string>(DELIVERY_FAIL_REASONS[0]);
  const [cod, setCod] = useState<"CASH" | "UPI">("CASH");
  const [link, setLink] = useState(codLinkUrl);
  const [paidOnline, setPaidOnline] = useState(false);
  const [pending, startTransition] = useTransition();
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
      <Button className={PRIMARY} disabled={pending} onClick={() => run(() => startRiderDelivery(deliveryId), "On the way")}>
        <ButtonSpinner pending={pending} />
        Picked up, start delivery
      </Button>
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
      {codDue > 0 && (
        <div className="space-y-3">
          <ChoiceGroup
            // The amount is in the cash notice right above; this asks the question.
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
        </div>
      )}

      <div className="space-y-2">
        {/* Right above the box it's about (it used to sit above the payment choice). */}
        <label htmlFor={otpId} className="flex gap-2 text-sm text-muted-foreground">
          <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
          Ask for their 4-digit delivery OTP. It came on WhatsApp with their order, and it&apos;s on their order page.
        </label>
        <Input
          id={otpId}
          placeholder="OTP from the customer"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{4}"
          maxLength={4}
          className="h-14 bg-pn-neutral-0 text-center text-2xl tracking-[0.5em] placeholder:text-base placeholder:tracking-normal md:h-14 md:text-2xl md:[body:has(.pn-admin)_&]:h-14"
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

      <Button
        type="submit"
        className={PRIMARY}
        disabled={pending || otp.length !== 4 || unpaid}
      >
        <ButtonSpinner pending={pending} />
        {doneLabel}
      </Button>
      <div className="flex justify-between text-sm">
        <EditSheet
          trigger={
            <button type="button" className="min-h-11 px-1 font-medium text-primary underline underline-offset-4">
              Can&apos;t get the OTP?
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
          <div className="space-y-2">
            <p className="text-sm font-medium">Why no OTP?</p>
            <ReasonSelect label="Why no OTP" reasons={DELIVERY_PROOF_REASONS} value={proofReason} onChange={setProofReason} />
          </div>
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
            <button type="button" className="min-h-11 px-1 text-muted-foreground underline underline-offset-4">
              Couldn&apos;t deliver
            </button>
          }
          title="Couldn't deliver?"
          description="Take the order back to the nursery. They decide whether to send it again."
          dirty={false}
          reset={() => setFailReason(DELIVERY_FAIL_REASONS[0])}
          label="Report: couldn't deliver"
          destructive
          save={async () => {
            await failRiderDelivery(deliveryId, { reason: failReason });
            return "Reported. Take it back to the nursery.";
          }}
        >
          <div className="space-y-2">
            <p className="text-sm font-medium">What happened?</p>
            <ReasonSelect label="What happened" reasons={DELIVERY_FAIL_REASONS} value={failReason} onChange={setFailReason} />
          </div>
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
