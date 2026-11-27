"use client";

import { useState, useTransition } from "react";
import { MapPin, Check, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { setLocation } from "@/lib/actions/location";
import { checkVariantDelivery } from "@/lib/actions/commerce";
import type { DeliveryAvailability } from "@/lib/delivery-availability";
import { ButtonSpinner } from "@/components/ui/loaders";
import { WaitlistForm } from "@/components/customer/waitlist-form";

/**
 * The product page's delivery check, for the size picked above it. Saving the pincode here also moves the
 * header pill and every grid, so the visitor only ever has one location.
 */
export function PincodeChecker({
  productId,
  variantId,
  initialPincode,
}: {
  productId: string;
  variantId: string;
  initialPincode?: string;
}) {
  const [pincode, setPincode] = useState(initialPincode ?? "");
  const [checked, setChecked] = useState<string | null>(null);
  const [result, setResult] = useState<DeliveryAvailability | null>(null);
  const [notServed, setNotServed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function check() {
    setError(null);
    startTransition(async () => {
      const saved = await setLocation(pincode);
      if (!saved.ok) {
        setError(saved.error);
        setResult(null);
        return;
      }
      setChecked(pincode);
      setNotServed(saved.status === "NONE");
      setResult(await checkVariantDelivery(productId, variantId, pincode));
    });
  }

  return (
    <div className="pn-card p-5">
      <p className="pn-eyebrow text-pn-green-700">
        <MapPin className="mr-1.5 inline size-3.5 align-[-2px]" aria-hidden />
        Check delivery
      </p>

      <div className="mt-3 flex gap-2">
        <Input
          inputMode="numeric"
          maxLength={6}
          placeholder="Enter pincode"
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))}
          aria-label="Delivery pincode"
        />
        <Button
          size="lg"
          onClick={check}
          disabled={pending || pincode.length !== 6}
          aria-busy={pending}
        >
          <ButtonSpinner pending={pending} />
          {pending ? "Checking…" : "Check"}
        </Button>
      </div>

      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}

      {result && (
        <div className="mt-3 flex items-start gap-3">
          {/* Icon + words, never colour alone (Guide §27). */}
          {result.available ? (
            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          ) : (
            <X className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <div className="text-sm">
            {result.available ? (
              <>
                <p className="font-medium">{result.arrival}</p>
                <p className="text-muted-foreground">
                  {result.byCourier ? "By courier" : "From a nursery near you"} ·{" "}
                  {result.fee === 0 ? "Free delivery" : `₹${result.fee} delivery`}
                  {result.freeAbove !== null && result.fee > 0
                    ? ` · free above ₹${result.freeAbove}`
                    : ""}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">{result.reason}</p>
            )}
          </div>
        </div>
      )}

      {notServed && checked && (
        <div className="mt-4">
          <WaitlistForm pincode={checked} />
        </div>
      )}
    </div>
  );
}
