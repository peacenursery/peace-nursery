"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { mergeGuestCart } from "@/lib/actions/cart";
import { Button } from "@/components/ui/button";
import { SectionLoader } from "@/components/ui/loaders";
import { CartBadge } from "@/components/customer/cart-badge";
import { CART_LINES, MAX_CART_LINES, MAX_LINE_QUANTITY, formatLines, parseLines } from "@/lib/cart-lines";
import { UserError } from "@/lib/user-error";

/*
 * The cart of someone who hasn't signed in. It lives only in this browser's
 * local storage; the server prices it when asked and never keeps it. Signing
 * in moves it to the account's cart (GuestCartMerge).
 */

const KEY = "pn-cart";
const CHANGED = "pn-cart-changed";

function read(): string {
  try {
    const lines = window.localStorage.getItem(KEY) ?? "";
    return CART_LINES.test(lines) ? lines : "";
  } catch {
    return "";
  }
}

function write(lines: Map<string, number>) {
  try {
    window.localStorage.setItem(KEY, formatLines(lines));
  } catch {
    throw new UserError("Your browser isn't letting us save a cart. Sign in to add this.");
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function addGuestLine(variantId: string, quantity: number) {
  const lines = parseLines(read());
  const total = Math.min(MAX_LINE_QUANTITY, (lines.get(variantId) ?? 0) + quantity);
  if (!lines.has(variantId) && lines.size >= MAX_CART_LINES) {
    throw new UserError("Your cart is full. Sign in to keep adding.");
  }
  lines.delete(variantId);
  write(new Map([[variantId, total], ...lines]));
}

/** Zero removes the line. */
export function setGuestLine(variantId: string, quantity: number) {
  const lines = parseLines(read());
  if (quantity > 0) lines.set(variantId, Math.min(MAX_LINE_QUANTITY, quantity));
  else lines.delete(variantId);
  write(lines);
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange); // another tab
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The lines as text; null until the browser has been asked. */
const useGuestLines = () => useSyncExternalStore<string | null>(subscribe, read, () => null);

/** The account's count from the server plus whatever this browser holds. */
export function useCartCount(saved: number) {
  const lines = useGuestLines();
  return [...parseLines(lines ?? "").values()].reduce((sum, n) => sum + n, saved);
}

/** The header's cart icon. */
export function HeaderCart({ saved }: { saved: number }) {
  const count = useCartCount(saved);
  return (
    <Button variant="ghost" size="icon-lg" asChild>
      <Link
        href="/cart"
        className="relative pn-icon-pop"
        aria-label={count === 0 ? "Cart, empty" : `Cart, ${count} ${count === 1 ? "item" : "items"}`}
      >
        <ShoppingBag />
        <CartBadge count={count} className="top-1 right-1" />
      </Link>
    </Button>
  );
}

/**
 * Around the cart page for a visitor. The server can't read local storage, so
 * the lines go in the page's URL: whenever it shows something other than
 * what's stored, the page is asked for again with the right lines.
 */
export function GuestCart({
  shown,
  coupon,
  gone,
  children,
}: {
  /** The lines the server priced. */
  shown: string;
  coupon?: string;
  /** Ids in `shown` that aren't sold any more, comma separated. */
  gone: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const lines = useGuestLines();

  useEffect(() => {
    if (lines === null || lines === shown) return;
    const query = new URLSearchParams(lines ? { buy: lines, ...(coupon ? { coupon } : {}) } : {});
    router.replace(query.size ? `/cart?${query}` : "/cart", { scroll: false });
  }, [lines, shown, coupon, router]);

  useEffect(() => {
    const stale = gone.split(",").filter((id) => parseLines(read()).has(id));
    if (stale.length === 0) return;
    for (const id of stale) setGuestLine(id, 0);
    toast.info("Something in your cart isn't sold any more, so we took it out.");
  }, [gone]);

  if (!shown && lines !== "") return <SectionLoader label="Opening your cart" />;
  return children;
}

/**
 * Signed in: moves this browser's cart into the account, once. `/checkout`
 * with `guest=1` is a visitor's checkout waiting for that; it goes on when
 * the cart has moved.
 */
export function GuestCartMerge() {
  const router = useRouter();
  const pathname = usePathname();
  const lines = useGuestLines();
  const moving = useRef(false);

  useEffect(() => {
    if (lines === null || moving.current) return;
    const goOn = () => {
      const query = new URLSearchParams(window.location.search);
      if (pathname !== "/checkout" || !query.has("guest")) return;
      query.delete("guest");
      router.replace(query.size ? `/checkout?${query}` : "/checkout");
    };
    if (!lines) return goOn();

    moving.current = true;
    mergeGuestCart(lines)
      .finally(() => {
        moving.current = false;
      })
      // Storing nothing changes `lines`, which brings us back here to go on.
      .then(() => write(new Map()))
      .catch(() => {
        toast.error("We couldn't move your cart to your account. Open your cart to try again.");
        goOn();
      });
  }, [lines, pathname, router]);

  return null;
}
