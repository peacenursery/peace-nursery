import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { notifyPriceDrop } from "@/lib/actions/wishlist-alerts";
import { invalidateProducts } from "@/lib/cache/invalidate";
import { decimalToPaise, toPaise } from "@/lib/commerce";
import { pricesFor, SELL_CHANNELS } from "@/lib/constants";
import { recordProductChange } from "@/lib/product-history";
import { UserError } from "@/lib/user-error";
import { idSchema, moneySchema } from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";

export const channelSchema = z.enum([SELL_CHANNELS.BOTH, SELL_CHANNELS.ONLINE, SELL_CHANNELS.SHOP]);

const sellingSchema = z
  .object({
    channel: channelSchema,
    sizes: z
      .array(
        z.object({
          variantId: idSchema,
          price: moneySchema,
          comparePrice: moneySchema.nullable(),
          shopPrice: moneySchema.nullable(),
        })
      )
      .min(1)
      .max(100),
  })
  .strip();
export type SellingInput = z.input<typeof sellingSchema>;

const num = (v: unknown) => (v == null ? null : Number(v));

/**
 * Where a product is sold and what each size costs, online and in the shop.
 * Applies at once, and every change is kept in the product's history. The
 * caller has already checked who is asking and that the product is theirs.
 */
export async function saveSelling(productId: string, input: SellingInput, by: { userId: string; source: "ADMIN" | "OUTLET" }) {
  const { channel, sizes } = guardInput(sellingSchema, input);
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { name: true, slug: true, sellChannel: true, variants: { select: { id: true, price: true, comparePrice: true, shopPrice: true } } },
  });
  if (!product) throw new UserError("Product not found");
  const before = new Map(product.variants.map((v) => [v.id, v]));
  if (sizes.some((s) => !before.has(s.variantId))) throw new UserError("That size isn't on this product");
  // A size left out would keep prices that don't fit the new choice.
  if (channel !== product.sellChannel && sizes.length !== before.size) throw new UserError("Set a price for every size");

  await prisma.$transaction([
    prisma.product.update({ where: { id: productId }, data: { sellChannel: channel } }),
    ...sizes.map((s) => prisma.productVariant.update({ where: { id: s.variantId }, data: pricesFor(channel, s) })),
  ]);

  const change = { productId, changedBy: by.userId, source: by.source };
  await recordProductChange({ ...change, field: "SELL_CHANNEL", from: product.sellChannel, to: channel });
  for (const s of sizes) {
    const old = before.get(s.variantId)!;
    const now = pricesFor(channel, s);
    for (const [field, from, to] of [
      ["PRICE", num(old.price), now.price],
      ["COMPARE_PRICE", num(old.comparePrice), now.comparePrice],
      ["SHOP_PRICE", num(old.shopPrice), now.shopPrice],
    ] as const) {
      await recordProductChange({ ...change, variantId: s.variantId, field, from, to });
    }
    if (by.source === "ADMIN" && channel !== SELL_CHANNELS.SHOP && product.sellChannel !== SELL_CHANNELS.SHOP) {
      await notifyPriceDrop({
        productId,
        productSlug: product.slug,
        productName: product.name,
        oldPricePaise: decimalToPaise(old.price),
        newPricePaise: toPaise(now.price),
      });
    }
  }
  await recordAudit({
    action: "UPDATED",
    resource: "variant_price",
    resourceId: productId,
    oldData: { sellChannel: product.sellChannel, prices: product.variants.map((v) => ({ variantId: v.id, price: num(v.price), shopPrice: num(v.shopPrice) })) },
    newData: { sellChannel: channel, prices: sizes.map((s) => ({ variantId: s.variantId, ...pricesFor(channel, s) })) },
  });
  invalidateProducts(product.slug);
}
