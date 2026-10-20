"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  acceptOutletDelivery,
  advanceOutletDelivery,
  rejectOutletDelivery,
} from "@/lib/actions/outlet-orders";
import { DELIVERY_REJECT_REASONS } from "@/lib/constants";

const STEP_LABELS: Record<string, string> = {
  PREPARING: "Start preparing",
  READY: "Mark packed",
  OUT_FOR_DELIVERY: "Out for delivery",
  SHIPPED: "Mark shipped",
  DELIVERED: "Mark delivered",
};

const REASONS = Object.fromEntries(DELIVERY_REJECT_REASONS.map((r) => [r, r]));

/** What an outlet can do with one of its deliveries right now. */
export function DeliveryActions({
  slug,
  deliveryId,
  status,
  mode,
  canAccept,
  canUpdate,
}: {
  slug: string;
  deliveryId: string;
  status: string;
  mode: string;
  canAccept: boolean;
  canUpdate: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<string>(DELIVERY_REJECT_REASONS[0]);
  const [note, setNote] = useState("");
  const [tracking, setTracking] = useState("");
  const [courier, setCourier] = useState("");
  const [, startTransition] = useTransition();
  const router = useRouter();

  function run(key: string, task: () => Promise<unknown>, done: string) {
    setBusy(key);
    startTransition(async () => {
      try {
        await task();
        toast.success(done);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
        router.refresh();
      } finally {
        setBusy(null);
      }
    });
  }

  if (status === "OFFERED") {
    if (!canAccept) return <p className="text-sm text-muted-foreground">Waiting for a manager to accept</p>;
    return rejecting ? (
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            "reject",
            () => rejectOutletDelivery(slug, { deliveryId, reason, ...(note ? { note } : {}) }),
            "Turned down. We'll send it to another nursery."
          );
        }}
      >
        <Select items={REASONS} value={reason} onValueChange={(v) => v && setReason(v)}>
          <SelectTrigger aria-label="Reason" className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DELIVERY_REJECT_REASONS.map((r) => (
              <SelectItem key={r} value={r}>
                {r}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          aria-label="Note (optional)"
          placeholder="Note (optional)"
          className="w-56"
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button type="submit" variant="destructive" disabled={busy !== null}>
          <ButtonSpinner pending={busy === "reject"} />
          Turn down
        </Button>
        <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
          Back
        </Button>
      </form>
    ) : (
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy !== null}
          onClick={() => run("accept", () => acceptOutletDelivery(slug, deliveryId), "Accepted")}
        >
          <ButtonSpinner pending={busy === "accept"} />
          Accept
        </Button>
        <Button variant="outline" disabled={busy !== null} onClick={() => setRejecting(true)}>
          Can&apos;t do it
        </Button>
      </div>
    );
  }

  const next =
    status === "ACCEPTED"
      ? "PREPARING"
      : status === "PREPARING"
        ? "READY"
        : status === "READY"
          ? mode === "COURIER"
            ? "SHIPPED"
            : "OUT_FOR_DELIVERY"
          : status === "OUT_FOR_DELIVERY" || status === "SHIPPED"
            ? "DELIVERED"
            : null;
  if (!next || !canUpdate) return null;

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          next,
          () =>
            advanceOutletDelivery(slug, {
              deliveryId,
              to: next,
              ...(next === "SHIPPED" ? { trackingNumber: tracking, ...(courier ? { courierName: courier } : {}) } : {}),
            }),
          "Updated"
        );
      }}
    >
      {next === "SHIPPED" && (
        <>
          <Input
            aria-label="Tracking number"
            placeholder="Tracking number"
            className="w-48"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            required
          />
          <Input
            aria-label="Courier"
            placeholder="Courier (optional)"
            className="w-40"
            value={courier}
            onChange={(e) => setCourier(e.target.value)}
          />
        </>
      )}
      <Button type="submit" disabled={busy !== null}>
        <ButtonSpinner pending={busy === next} />
        {STEP_LABELS[next]}
      </Button>
    </form>
  );
}
