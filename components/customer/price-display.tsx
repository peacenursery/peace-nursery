import { cn } from "@/lib/utils";

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function PriceDisplay({
  price,
  comparePrice,
  className,
}: {
  price: number;
  comparePrice?: number | null;
  className?: string;
}) {
  const hasDiscount = comparePrice && comparePrice > price;

  return (
    <div className={cn("flex items-baseline gap-2", className)}>
      <span className={cn("font-semibold", hasDiscount && "text-destructive")}>
        {formatter.format(price)}
      </span>
      {hasDiscount && (
        <span className="text-sm text-muted-foreground line-through">
          {formatter.format(comparePrice)}
        </span>
      )}
    </div>
  );
}
