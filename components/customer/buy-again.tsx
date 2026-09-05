import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { LeafMark } from "@/components/shared/leaf-mark";
import { RefreshCw } from "lucide-react";
import { ORDER_STATUSES } from "@/lib/constants";

export async function BuyAgain() {
  const session = await auth();
  if (!session?.user?.id) return null;

  const orderItems = await prisma.orderItem.findMany({
    where: {
      order: {
        userId: session.user.id,
        status: ORDER_STATUSES.DELIVERED,
      },
    },
    include: {
      variant: {
        include: {
          product: {
            include: {
              media: { where: { isPrimary: true }, take: 1 },
              variants: { orderBy: { price: "asc" }, take: 1 },
            },
          },
        },
      },
    },
    orderBy: { order: { createdAt: "desc" } },
    take: 30,
  });

  const seen = new Set<string>();
  const uniqueProducts = orderItems
    .filter((item) => {
      const pid = item.variant.product.id;
      if (seen.has(pid)) return false;
      seen.add(pid);
      return item.variant.product.variants.length > 0;
    })
    .slice(0, 6);

  if (uniqueProducts.length === 0) return null;

  return (
    <section>
      <h2 className="flex items-center gap-2 text-xl">
        <RefreshCw className="size-4 text-pn-green-700" aria-hidden />
        Get it again
      </h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {uniqueProducts.map((item) => {
          const product = item.variant.product;
          const media = product.media[0];
          const variant = product.variants[0];
          const price = variant ? Number(variant.price) : 0;

          return (
            <li
              key={product.id}
              className="flex gap-3 rounded-2xl bg-pn-ivory p-3 ring-1 ring-foreground/8"
            >
              <div className="pn-arch relative size-16 shrink-0 bg-pn-sage-100">
                {media ? (
                  <Image
                    src={media.url}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="64px"
                  />
                ) : (
                  <span className="flex h-full items-center justify-center text-pn-sage-400">
                    <LeafMark className="size-5" />
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col justify-between gap-2">
                <p className="line-clamp-2 text-sm leading-snug font-medium">
                  {product.name}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <PriceDisplay price={price} />
                  <Button size="lg" variant="outline" asChild>
                    <Link href={`/shop/${product.slug}`}>
                      Buy again
                      <span className="sr-only"> — {product.name}</span>
                    </Link>
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
