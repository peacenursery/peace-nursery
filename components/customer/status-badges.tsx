import { PawPrint } from "lucide-react";
import { IconHandSprout, IconPottedPlant } from "@/components/shared/icons";
import { cn } from "@/lib/utils";

type StatusSource = {
  isFeatured?: boolean | null;
  difficulty?: string | null;
  petSafe?: boolean | null;
};

const BADGES = {
  pick: { label: "Nursery pick", Icon: IconHandSprout, tone: "gold" },
  beginner: { label: "Beginner friendly", Icon: IconPottedPlant, tone: "sage" },
  pets: { label: "Pet safe", Icon: PawPrint, tone: "sage" },
} as const;

type BadgeKey = keyof typeof BADGES;

/**
 * The status shown on a product before its name is read. Every one is a
 * column the nursery filled in — never a sales claim, because there is no
 * order history to back "bestseller" or "trending" (PRODUCT.md).
 */
export function statusBadgeKeys(product: StatusSource): BadgeKey[] {
  const keys: BadgeKey[] = [];
  if (product.isFeatured) keys.push("pick");
  if (product.difficulty === "BEGINNER") keys.push("beginner");
  if (product.petSafe === true) keys.push("pets");
  return keys;
}

export function StatusBadges({
  product,
  max = 2,
  size = "default",
  className,
}: {
  product: StatusSource;
  max?: number;
  size?: "default" | "sm";
  className?: string;
}) {
  const keys = statusBadgeKeys(product).slice(0, max);
  if (keys.length === 0) return null;

  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)}>
      {keys.map((key) => {
        const { label, Icon, tone } = BADGES[key];
        return (
          <li
            key={key}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full font-semibold text-pn-charcoal",
              size === "sm" ? "py-0.5 pr-2.5 pl-1.5 text-[0.6875rem]" : "py-1 pr-3 pl-2 text-xs",
              tone === "gold" ? "bg-pn-gold-50 ring-1 ring-pn-gold-200" : "bg-pn-sage-100 ring-1 ring-pn-sage-200"
            )}
          >
            <Icon
              className={cn(size === "sm" ? "size-3.5" : "size-4", "text-pn-green-700")}
              aria-hidden
            />
            {label}
          </li>
        );
      })}
    </ul>
  );
}
