"use client"

import { ProductCard } from "@/components/customer/product-card"

type Price = { price: unknown; comparePrice?: unknown | null }

/**
 * What a product looks like to shoppers while it's being written: its card
 * in the shop grid, and its line in Google results. Used by the admin and
 * outlet product forms; the card is the shop's own component.
 */
export function ProductPreview({
  name,
  slug,
  shortDescription,
  seoTitle,
  seoDescription,
  isFeatured,
  difficulty,
  petSafe,
  sellerName,
  prices,
  images,
}: {
  name: string
  slug: string
  shortDescription?: string
  seoTitle?: string
  seoDescription?: string
  isFeatured?: boolean
  difficulty?: string | null
  petSafe?: boolean | null
  /** Set for an outlet's own product: the card names the seller. */
  sellerName?: string | null
  prices: Price[]
  images: string[]
}) {
  // A variant with no price yet would show as ₹0.
  const variants = prices.filter((p) => Number(p.price) > 0).map((p) => ({ ...p, id: "preview" }))
  const title = `${seoTitle || name || "Product name"} | Peace Nursery`
  const description = seoDescription || shortDescription || "Add a short description; Google shows it under the title."

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">In the shop</p>
        <div inert className="pn-storefront max-w-64">
          <ProductCard
            product={{
              name: name || "Product name",
              slug: slug || "product",
              shortDescription,
              isFeatured,
              difficulty,
              petSafe,
              ownerOutlet: sellerName ? { name: sellerName } : null,
              variants,
              media: images.map((url) => ({ url })),
            }}
          />
        </div>
        {variants.length === 0 && <p className="text-xs text-muted-foreground">Add a price to see it on the card.</p>}
        {images.length === 0 && <p className="text-xs text-muted-foreground">Add a photo: cards without one look unfinished.</p>}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">In Google</p>
        <div className="rounded-lg bg-background p-3 ring-1 ring-border">
          <p className="truncate text-xs text-muted-foreground">peacenursery.in › shop › {slug || "…"}</p>
          <p className="mt-0.5 line-clamp-1 text-base text-[#1a0dab]">{title}</p>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
    </div>
  )
}
