"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCoupon, deleteCoupon, updateCoupon } from "@/lib/actions/coupons";

export function CouponDialog() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [type, setType] = useState("PERCENTAGE");
  const [value, setValue] = useState("");
  const [minCartValue, setMinCartValue] = useState("");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [commerceMode, setCommerceMode] = useState("BOTH");
  const [pending, startTransition] = useTransition();

  function submit() {
    if (!code.trim()) {
      toast.error("Enter a coupon code");
      return;
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      toast.error("Enter a discount value greater than zero");
      return;
    }

    startTransition(async () => {
      try {
        await createCoupon({
          code: code.trim(),
          type,
          value: numericValue,
          minCartValue: minCartValue ? Number(minCartValue) : undefined,
          maxDiscount: maxDiscount ? Number(maxDiscount) : undefined,
          commerceMode,
        });
        toast.success(`Coupon ${code.trim().toUpperCase()} created`);
        setOpen(false);
        setCode("");
        setValue("");
        setMinCartValue("");
        setMaxDiscount("");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not create coupon");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button>
            <Plus data-icon="inline-start" />
            New coupon
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create coupon</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Code</Label>
            <Input
              id="code"
              placeholder="GREEN50"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => v && setType(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENTAGE">Percentage</SelectItem>
                  <SelectItem value="FLAT">Flat amount</SelectItem>
                  <SelectItem value="FREE_DELIVERY">Free delivery</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="value">Value</Label>
              <Input
                id="value"
                inputMode="decimal"
                placeholder={type === "PERCENTAGE" ? "10" : "100"}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="minCart">Minimum cart (₹)</Label>
              <Input
                id="minCart"
                inputMode="decimal"
                value={minCartValue}
                onChange={(e) => setMinCartValue(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="maxDiscount">Maximum discount (₹)</Label>
              <Input
                id="maxDiscount"
                inputMode="decimal"
                value={maxDiscount}
                onChange={(e) => setMaxDiscount(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Commerce mode</Label>
            <Select value={commerceMode} onValueChange={(v) => v && setCommerceMode(v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BOTH">Both</SelectItem>
                <SelectItem value="STANDARD">Standard only</SelectItem>
                <SelectItem value="QUICK">Quick only</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending ? "Creating…" : "Create"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CouponRowActions({
  id,
  code,
  isActive,
}: {
  id: string;
  code: string;
  isActive: boolean;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex justify-end gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await updateCoupon(id, { isActive: !isActive });
            toast.success(`${code} ${isActive ? "deactivated" : "activated"}`);
          })
        }
      >
        {isActive ? "Deactivate" : "Activate"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              await deleteCoupon(id);
              toast.success(`${code} deleted`);
            } catch {
              toast.error("Could not delete — it may be attached to orders");
            }
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        <span className="sr-only">Delete {code}</span>
      </Button>
    </div>
  );
}
