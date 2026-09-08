import { cn } from "@/lib/utils";

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * INR only, formatted in one place so the PDP's Product JSON-LD and the
 * rendered price can never drift apart.
 *
 * The discounted price used to render in `text-destructive`. That is the
 * error red from the functional palette (Guide §17) doing marketing work, and
 * it is the exact "everything is on sale" language the brand is meant to read
 * as the opposite of. A saving is now stated in words next to the price, which
 * also means the discount is not carried by colour alone (Guide §27).
 */
export function PriceDisplay({
  price,
  comparePrice,
  className,
  size = "default",
}: {
  price: number;
  comparePrice?: number | null;
  className?: string;
  size?: "default" | "lg";
}) {
  const hasDiscount = Boolean(comparePrice && comparePrice > price);
  const saving = hasDiscount ? Math.round(comparePrice! - price) : 0;

  return (
    // A span, not a block: several callers render it inline next to a label
    // (`-<PriceDisplay />` in the cart summary), and a block element there is
    // invalid nesting.
    <span
      className={cn(
        "inline-flex flex-wrap items-baseline gap-x-2 gap-y-1",
        className
      )}
    >
      <span
        className={cn(
          "pn-numeric font-semibold text-foreground",
          size === "lg" ? "text-2xl" : "text-base"
        )}
      >
        {formatter.format(price)}
      </span>

      {hasDiscount && (
        <>
          <span className="pn-numeric text-sm text-muted-foreground line-through">
            {formatter.format(comparePrice!)}
          </span>
          {/* Marigold on a saving is the accent doing its clearest job, and
              it is a surface with Charcoal ink rather than Marigold text —
              the colour is 1.78:1 on Cream and can never carry the words. */}
          <span className="pn-numeric rounded-full bg-pn-marigold px-2 py-0.5 text-[0.6875rem] font-semibold text-pn-charcoal">
            Save {formatter.format(saving)}
          </span>
        </>
      )}
    </span>
  );
}
