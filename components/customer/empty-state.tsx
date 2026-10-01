import Link from "next/link";
import { Button } from "@/components/ui/button";

import {
  IllustrationDisc,
  IllustrationEmptyPot,
} from "@/components/shared/illustrations";
import { NatureAccent } from "@/components/shared/nature-accent";
import { cn } from "@/lib/utils";

/**
 * The "there is nothing here" panel.
 *
 * This shape was written out five times — orders, wishlist, returns, search,
 * the shop grid and the cart — as a dashed `rounded-3xl` box with a LeafMark,
 * a lead line, a sentence and a button, and the five copies had already
 * drifted on radius, padding and icon size. One component, so the sixth
 * cannot drift.
 *
 * An empty screen is an invitation to act, so `action` is not optional: every
 * one of these has somewhere obvious to send someone.
 */
export function EmptyState({
  title,
  body,
  action,
  icon,
  variant = "default",
  /* On the empty cart this panel is the whole page, so its title has to be
     the h1. Everywhere else it sits under one and stays a paragraph. */
  titleAs: Title = "p",
  className,
}: {
  title: string;
  body: string;
  action: { href: string; label: string };
  /** Defaults to the potted plant. Pass one that fits the surface. */
  icon?: React.ReactNode;
  /** `outline` for a dead end the visitor chose, like a filtered grid. */
  variant?: "default" | "outline";
  titleAs?: "p" | "h1" | "h2";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "pn-panel relative isolate flex flex-col items-center overflow-hidden border border-dashed border-border px-6 py-14 text-center md:py-16",
        className
      )}
    >
      {/* Two small cutouts tucked into opposite corners behind the dashed
          border, so a dead end still reads as a plant shop (nature/README —
          sprinkle). Faint, and clear of the button. */}
      <NatureAccent
        name="foliage-sprig-branching"
        width={120}
        className="-top-4 -left-5 -z-10 opacity-35"
      />
      <NatureAccent
        name="leaf-broad-horizontal"
        width={100}
        className="-right-4 -bottom-3 -z-10 opacity-30"
      />
      {/* An empty screen is the one place worth spending a full painterly
          illustration: there is nothing else on it, and the drawing is what
          keeps a dead end from feeling like a failure. */}
      <IllustrationDisc
        tone="sage"
        size="lg"
        className="transition-transform duration-300 hover:-translate-y-1 hover:scale-105"
      >
        {icon ?? <IllustrationEmptyPot className="size-20" />}
      </IllustrationDisc>

      <Title className={cn("mt-6", Title === "p" && "text-lg font-semibold")}>
        {title}
      </Title>
      <p className="pn-prose mt-2 max-w-xs text-sm text-muted-foreground">
        {body}
      </p>

      <Button
        size="lg"
        variant={variant === "outline" ? "outline" : "default"}
        className="mt-7"
        asChild
      >
        <Link href={action.href}>{action.label}</Link>
      </Button>
    </div>
  );
}
