"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { createOutletCoupon, setOutletCouponStatus } from "@/lib/actions/outlet-coupons";

const num = (s: string) => (s.trim() === "" ? null : Number(s));

/** A new coupon for this shop's own products. The shop funds the discount. */
export function NewCouponForm({ slug }: { slug: string }) {
  const [code, setCode] = useState("");
  const [type, setType] = useState<"PERCENT" | "FLAT">("PERCENT");
  const [value, setValue] = useState("");
  const [minOrder, setMinOrder] = useState("");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [usageLimit, setUsageLimit] = useState("");
  const [perUser, setPerUser] = useState("1");
  const [endDate, setEndDate] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function reset() {
    setCode("");
    setValue("");
    setMinOrder("");
    setMaxDiscount("");
    setUsageLimit("");
    setPerUser("1");
    setEndDate("");
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            await createOutletCoupon(slug, {
              code,
              type,
              value: Number(value),
              minOrder: num(minOrder),
              maxDiscount: type === "PERCENT" ? num(maxDiscount) : null,
              usageLimit: num(usageLimit),
              perUserLimit: num(perUser),
              // End of that day in India.
              endAt: endDate ? new Date(`${endDate}T23:59:59+05:30`).toISOString() : null,
            });
            toast.success(`Coupon ${code.toUpperCase()} is live`);
            reset();
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not create the coupon");
          }
        });
      }}
    >
      {/* On its own line: its 44px pills next to 32px inputs threw the row's labels out of line. */}
      <ChoiceGroup
        label="Discount"
        value={type}
        onChange={(v) => setType(v as "PERCENT" | "FLAT")}
        options={[
          { value: "PERCENT", label: "% off" },
          { value: "FLAT", label: "₹ off" },
        ]}
      />
      {/* Some labels wrap at four columns: line the fields up, not the labels. */}
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-code">Code</Label>
          <Input
            id="pn-coupon-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
            placeholder="GREENLEAF10"
            maxLength={20}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-value">{type === "PERCENT" ? "Percent off" : "Rupees off"}</Label>
          <Input id="pn-coupon-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required />
        </div>
        {type === "PERCENT" && (
          <div className="space-y-1.5">
            <Label htmlFor="pn-coupon-max">Most it takes off (₹, optional)</Label>
            <Input id="pn-coupon-max" inputMode="decimal" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-min">Minimum spend on your products (₹)</Label>
          <Input id="pn-coupon-min" inputMode="decimal" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} placeholder="None" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-limit">Total uses (optional)</Label>
          <Input id="pn-coupon-limit" inputMode="numeric" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="No limit" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-per-user">Uses per customer</Label>
          <Input id="pn-coupon-per-user" inputMode="numeric" value={perUser} onChange={(e) => setPerUser(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-end">Ends on (optional)</Label>
          <Input id="pn-coupon-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Works only on your own products. Commission is charged on the price after the discount.
      </p>
      <Button type="submit" className="h-11 md:h-8" disabled={pending || !code || !Number(value)} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        Create coupon
      </Button>
    </form>
  );
}

export function CouponStatusButton({ slug, ruleId, active }: { slug: string; ruleId: string; active: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      className="h-11 md:h-8"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            await setOutletCouponStatus(slug, { ruleId, status: active ? "PAUSED" : "ACTIVE" });
            toast.success(active ? "Coupon paused" : "Coupon switched back on");
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not update");
          }
        })
      }
    >
      <ButtonSpinner pending={pending} />
      {active ? "Pause" : "Switch on"}
    </Button>
  );
}
