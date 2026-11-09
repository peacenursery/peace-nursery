"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { ImageUpload } from "@/components/customer/image-upload";
import {
  completeRiderDelivery,
  failRiderDelivery,
  sendCodPaymentLink,
  startRiderDelivery,
} from "@/lib/actions/rider";
import { DELIVERY_FAIL_REASONS, DELIVERY_PROOF_REASONS, MEDIA_FOLDERS } from "@/lib/constants";

const asItems = (list: readonly string[]) => Object.fromEntries(list.map((r) => [r, r]));

function ReasonSelect({ label, reasons, value, onChange }: { label: string; reasons: readonly string[]; value: string; onChange: (v: string) => void }) {
  return (
    <Select items={asItems(reasons)} value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger aria-label={label} className="w-full">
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
  const [mode, setMode] = useState<"otp" | "photo" | "fail">("otp");
  const [otp, setOtp] = useState("");
  const [photo, setPhoto] = useState<string[]>([]);
  const [proofReason, setProofReason] = useState<string>(DELIVERY_PROOF_REASONS[0]);
  const [failReason, setFailReason] = useState<string>(DELIVERY_FAIL_REASONS[0]);
  const [cod, setCod] = useState<"CASH" | "UPI">("CASH");
  const [link, setLink] = useState(codLinkUrl);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function run(task: () => Promise<unknown>, done: string) {
    startTransition(async () => {
      try {
        await task();
        toast.success(done);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
      router.refresh();
    });
  }

  if (status === "READY") {
    return (
      <Button className="w-full" disabled={pending} onClick={() => run(() => startRiderDelivery(deliveryId), "On the way")}>
        <ButtonSpinner pending={pending} />
        Picked up, start delivery
      </Button>
    );
  }
  if (status !== "OUT_FOR_DELIVERY") return null;

  if (mode === "fail") {
    return (
      <div className="space-y-2">
        <ReasonSelect label="Why" reasons={DELIVERY_FAIL_REASONS} value={failReason} onChange={setFailReason} />
        <div className="flex gap-2">
          <Button
            variant="destructive"
            className="flex-1"
            disabled={pending}
            onClick={() => run(() => failRiderDelivery(deliveryId, { reason: failReason }), "Reported. Take it back to the nursery.")}
          >
            <ButtonSpinner pending={pending} />
            Couldn&apos;t deliver
          </Button>
          <Button variant="ghost" onClick={() => setMode("otp")}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            completeRiderDelivery(deliveryId, {
              ...(mode === "otp" ? { otp } : { proofPhoto: photo[0], proofReason }),
              ...(codDue > 0 ? { cod } : {}),
            }),
          "Delivered"
        );
      }}
    >
      {codDue > 0 && (
        <div className="space-y-2">
          <ChoiceGroup
            label="Paid by"
            value={cod}
            onChange={(v) => setCod(v as "CASH" | "UPI")}
            options={[
              { value: "CASH", label: "Cash" },
              { value: "UPI", label: "UPI" },
            ]}
          />
          {cod === "UPI" && (
            <div className="space-y-1 text-sm">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    try {
                      setLink(await sendCodPaymentLink(deliveryId));
                      toast.success("Payment link sent to the customer's phone");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not make the link");
                    }
                  })
                }
              >
                {link ? "Send the link again" : "Send UPI payment link"}
              </Button>
              {link && (
                <p className="break-all text-muted-foreground">
                  Or open it for them: <a className="text-primary underline" href={link} target="_blank" rel="noreferrer">{link}</a>
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {mode === "otp" ? (
        <Input
          aria-label="Delivery OTP from the customer"
          placeholder="OTP from the customer"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{4}"
          maxLength={4}
          className="text-center text-2xl tracking-[0.5em] placeholder:text-base placeholder:tracking-normal"
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
          required
        />
      ) : (
        <div className="space-y-2">
          <ImageUpload folder={MEDIA_FOLDERS.PROOFS} value={photo} onChange={setPhoto} max={1} label="Photo at the door" />
          <ReasonSelect label="Why no OTP" reasons={DELIVERY_PROOF_REASONS} value={proofReason} onChange={setProofReason} />
        </div>
      )}

      <Button type="submit" className="w-full" disabled={pending || (mode === "otp" ? otp.length !== 4 : photo.length === 0)}>
        <ButtonSpinner pending={pending} />
        {codDue > 0 && cod === "CASH" ? "Cash collected, delivered" : "Delivered"}
      </Button>
      <div className="flex justify-between text-sm">
        <button type="button" className="text-primary underline" onClick={() => setMode(mode === "otp" ? "photo" : "otp")}>
          {mode === "otp" ? "Can't get the OTP?" : "Use the OTP instead"}
        </button>
        <button type="button" className="text-muted-foreground underline" onClick={() => setMode("fail")}>
          Couldn&apos;t deliver
        </button>
      </div>
    </form>
  );
}
