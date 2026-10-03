"use client";

import { useState, useTransition } from "react";
import { MapPin, Check, X, Truck, Zap } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { setLocation, checkDeliveryAvailabilityAction } from "@/lib/actions/location";
import type { DeliveryAvailability, ModeAvailability } from "@/lib/delivery-availability";
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants";
import { ButtonSpinner } from "@/components/ui/loaders";

function ModeRow({
  icon,
  label,
  mode,
}: {
  icon: React.ReactNode;
  label: string;
  mode: ModeAvailability;
}) {
  return (
    <div className="flex items-start gap-3 py-2">
      <span className="mt-0.5 text-muted-foreground">{icon}</span>
      <div className="flex-1">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          {label}
          {mode.available ? (
            <Check className="size-4 text-primary" aria-hidden />
          ) : (
            <X className="size-4 text-muted-foreground" aria-hidden />
          )}
          <span className="sr-only">
            {mode.available ? "available" : "unavailable"}
          </span>
        </div>
        {mode.available ? (
          <p className="text-sm text-muted-foreground">
            {mode.eta} · {mode.fee === 0 ? "Free delivery" : `₹${mode.fee}`}
            {mode.freeAbove !== null && mode.fee > 0
              ? ` · free above ₹${mode.freeAbove}`
              : ""}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{mode.reason}</p>
        )}
      </div>
    </div>
  );
}

export function PincodeChecker({
  productId,
  initialPincode,
}: {
  productId: string;
  initialPincode?: string;
}) {
  const [pincode, setPincode] = useState(initialPincode ?? "");
  const [result, setResult] = useState<DeliveryAvailability | null>(null);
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
      setResult(await checkDeliveryAvailabilityAction(productId, pincode));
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
        <div className="mt-3 divide-y">
          <ModeRow
            icon={<Truck className="size-4" />}
            label="Standard delivery"
            mode={result.standard}
          />
          {QUICK_COMMERCE_ENABLED && (
            <ModeRow
              icon={<Zap className="size-4" />}
              label="Peace Quick"
              mode={result.quick}
            />
          )}
          {result.zone && (
            <p className="pt-2 text-xs text-muted-foreground">
              Serving {result.zone.name}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
