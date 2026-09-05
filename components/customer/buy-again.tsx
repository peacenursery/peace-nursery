import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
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
      <div className="flex items-center gap-2">
        <RefreshCw className="size-4 text-muted-foreground" />
        <h2 className="font-display text-lg font-semibold">Buy Again</h2>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {uniqueProducts.map((item) => {
          const product = item.variant.product;
          const media = product.media[0];
          const variant = product.variants[0];
          const price = variant ? Number(variant.price) : 0;

          return (
            <Card key={product.id} className="overflow-hidden">
              <div className="flex gap-3 p-3">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                  {media ? (
                    <Image
                      src={media.url}
                      alt={product.name}
                      fill
                      className="object-cover"
                      sizes="64px"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                      No img
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col justify-between">
                  <p className="text-sm font-medium leading-snug line-clamp-2">
                    {product.name}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <PriceDisplay price={price} className="text-sm" />
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/shop/${product.slug}`}>Buy Again</Link>
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
