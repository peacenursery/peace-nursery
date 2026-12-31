"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { QuantityStepper } from "@/components/customer/quantity-stepper";
import { Button } from "@/components/ui/button";
import { ButtonSpinner, FullPageLoader } from "@/components/ui/loaders";
import { addToShopCart, payForPickup, retryShopCart, setShopCartQuantity } from "@/lib/actions/in-shop";
import { payInCashfreeWindow } from "@/lib/cashfree-window";
import { errorText } from "@/lib/user-error";

/** One per page load, so moving between sizes isn't a scan. */
let scan: Promise<unknown> | null = null;

/** How many, and into this shop's cart. */
export function AddScanned({ code, available, inCart, preview }: { code: string; available: number; inCart: number; preview: boolean }) {
  useEffect(() => {
    // Only when this page is what the QR opened, not when a link in the cart did.
    const opened = performance.getEntriesByType("navigation")[0]?.name;
    if (preview || scan || !opened || new URL(opened).pathname !== `/q/${code}`) return;
    scan = fetch("/api/scan", { method: "POST", body: JSON.stringify({ code }), signal: AbortSignal.timeout(4000) }).catch(() => null);
  }, [code, preview]);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const left = available - inCart;
  if (available <= 0) return <p className="mt-6 rounded-xl bg-pn-warning-tint px-4 py-3 font-medium text-pn-warning-ink">Sold out here today. Ask at the counter when it&apos;s back.</p>;
  return (
    <div className="mt-6 space-y-2">
      <div className="flex gap-3">
        <QuantityStepper value={Math.min(quantity, Math.max(left, 1))} max={Math.max(left, 1)} disabled={left <= 0} onChange={setQuantity} />
        <Button
          size="lg"
          className="h-12 flex-1"
          disabled={pending || left <= 0}
          aria-busy={pending}
          onClick={() => {
            setError(null);
            start(async () => {
              try {
                // The scan starts the visit; adding before it answers would start a second one.
                await scan;
                await addToShopCart(code, Math.min(quantity, left));
                setAdded(true);
                setQuantity(1);
                router.refresh();
              } catch (e) {
                setError(errorText(e, "Couldn't add it. Try again."));
              }
            });
          }}
        >
          <ButtonSpinner pending={pending} />
          {left <= 0 ? "All of them are in your cart" : "Add to cart"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {added && "Added. Scan the next one, or pay from your cart. "}
          {inCart > 0 && `${inCart} in your cart. `}
          {available <= 5 && `${available} left here.`}
        </p>
      )}
    </div>
  );
}

/** The way to the cart, always in reach of a thumb. */
export function CartBar({ slug, count, total }: { slug: string; count: number; total: string }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-pn-ivory p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <Button size="lg" className="mx-auto flex h-12 w-full max-w-xl justify-between px-5" asChild>
        <Link href={`/q/cart/${slug}`}>
          <span>
            See cart ({count} item{count === 1 ? "" : "s"})
          </span>
          <span className="tabular-nums">{total}</span>
        </Link>
      </Button>
    </div>
  );
}

/** Change how many of a line, or take it out. */
export function ShopCartLine({ slug, itemId, name, quantity, available }: { slug: string; itemId: string; name: string; quantity: number; available: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (next: number) =>
    start(async () => {
      try {
        await setShopCartQuantity(slug, itemId, next);
      } catch (e) {
        toast.error(errorText(e, "Couldn't change it"));
      }
      router.refresh();
    });
  return (
    <div className="flex items-center gap-1">
      <QuantityStepper value={quantity} max={Math.max(available, 1)} disabled={pending} onChange={set} />
      <Button variant="ghost" size="icon" className="size-11" disabled={pending} aria-label={`Take out ${name}`} onClick={() => set(0)}>
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}

/** Pay with Cashfree now and collect at the counter. */
export function PayForPickup({ slug, total, label }: { slug: string; total: number; label: string }) {
  const [stage, setStage] = useState<"idle" | "opening" | "verifying">("idle");
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function pay() {
    setError(null);
    setStage("opening");
    try {
      const payment = await payForPickup(slug, total);
      if ("error" in payment) {
        setError(payment.error);
      } else {
        const paid = await payInCashfreeWindow(payment, () => setStage("verifying"));
        if ("left" in paid) return;
        if ("paidOrderId" in paid) return router.push(`/order-confirmation/${paid.paidOrderId}`);
        setError(paid.error);
      }
    } catch (e) {
      setError(errorText(e, "Couldn't open the payment. Try again."));
    }
    setStage("idle");
    router.refresh();
  }

  return (
    <>
      {stage !== "idle" && <FullPageLoader label={stage === "verifying" ? "Confirming payment" : "Opening payment"} />}
      <Button size="lg" className="h-12 w-full" disabled={stage !== "idle"} aria-busy={stage !== "idle"} onClick={pay}>
        <ButtonSpinner pending={stage !== "idle"} />
        {label}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** The payment didn't happen: get the same cart back. */
export function RetryShopCart({ slug }: { slug: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <>
      <Button
        size="lg"
        className="h-12 w-full"
        disabled={pending}
        aria-busy={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              await retryShopCart(slug);
              router.refresh();
            } catch (e) {
              setError(errorText(e, "Couldn't open your cart again"));
            }
          })
        }
      >
        <ButtonSpinner pending={pending} />
        Open my cart again
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** Keeps the page current while the cashier works on the cart, only while someone's looking. */
export function KeepFresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
