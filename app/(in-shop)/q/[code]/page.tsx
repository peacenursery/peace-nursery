export const dynamic = "force-dynamic";

import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Store } from "lucide-react";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { AddScanned, CartBar } from "@/components/in-shop/scan-actions";
import { myShopCart, scannedItem } from "@/lib/in-shop";
import { cn } from "@/lib/utils";

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export async function generateMetadata(props: { params: Promise<{ code: string }> }) {
  const item = await scannedItem((await props.params).code);
  return { title: item ? `${item.variant.product.name} at ${item.outlet.name}` : "Not sold here" };
}

/** What someone sees when they scan a size's QR in a shop: that shop's price, no sign-in. */
export default async function ScannedPage(props: { params: Promise<{ code: string }>; searchParams: Promise<{ preview?: string }> }) {
  const { code } = await props.params;
  const item = await scannedItem(code);
  if (!item) notFound();
  const { product } = item.variant;
  const cart = await myShopCart(item.outlet.slug);
  const lines = cart?.status === "OPEN" ? cart.lines : [];
  const inCart = lines.find((l) => l.variantId === item.variantId)?.quantity ?? 0;
  const photo = product.media[0];

  return (
    <>
      <p className="flex items-center gap-2 rounded-xl bg-pn-forest-pine px-4 py-3 text-sm text-pn-neutral-0">
        <Store className="size-4 shrink-0" aria-hidden />
        <span>
          You&apos;re at <strong>{item.outlet.name}</strong>, {item.outlet.city}
        </span>
      </p>

      <div className="relative mt-4 aspect-square overflow-hidden rounded-2xl bg-pn-sage-100">
        {photo ? (
          <Image src={photo.url} alt={photo.alt ?? product.name} fill priority sizes="(max-width: 36rem) 100vw, 36rem" className="object-cover" />
        ) : (
          <ImagePlaceholder label="Product photo" />
        )}
      </div>

      <h1 className="mt-5 text-3xl">{product.name}</h1>
      {product.shortDescription && <p className="mt-2 text-muted-foreground">{product.shortDescription}</p>}

      <p className="mt-4 text-3xl font-bold tabular-nums">{inr(item.price)}</p>
      <p className="text-sm text-muted-foreground">Price in this shop, for {item.variant.name}</p>

      {item.sizes.length > 1 && (
        <nav aria-label="Sizes here" className="mt-5">
          <h2 className="text-sm font-semibold">Sizes here</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {item.sizes.map((s) => (
              <li key={s.code}>
                <Link
                  href={`/q/${s.code}`}
                  replace
                  aria-current={s.code === code ? "true" : undefined}
                  className={cn(
                    "flex min-h-11 flex-col justify-center rounded-xl border px-4 py-1.5 text-sm",
                    s.code === code ? "border-pn-green-700 bg-pn-sage-100 font-semibold" : "bg-pn-ivory hover:bg-pn-sage-100"
                  )}
                >
                  {s.name}
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">{s.available > 0 ? inr(s.price) : "Sold out"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <AddScanned key={code} code={code} available={item.available} inCart={inCart} preview={(await props.searchParams).preview !== undefined} />

      {product.careGuide && (
        <section className="mt-8 border-t border-border pt-6">
          <h2 className="text-lg">How to look after it</h2>
          <p className="mt-2 text-sm whitespace-pre-line text-muted-foreground">{product.careGuide}</p>
        </section>
      )}

      {lines.length > 0 && (
        <CartBar slug={item.outlet.slug} count={lines.reduce((n, l) => n + l.quantity, 0)} total={inr(lines.reduce((n, l) => n + l.price * l.quantity, 0))} />
      )}
    </>
  );
}
