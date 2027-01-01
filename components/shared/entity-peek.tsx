"use client";

import { useState } from "react";
import Link from "next/link";
import { PreviewCard } from "@base-ui/react/preview-card";
import { ArrowUpRight } from "lucide-react";
import { peekAdmin, type Peek } from "@/lib/actions/staff-search";

/**
 * A linked order, customer, product, shop or delivery person that previews itself on hover
 * or keyboard focus — the facts that tell staff which one it is, and an
 * "Open" link — so checking something never costs a page change. The link
 * still works as a plain link (click, middle-click, screen readers).
 */
export function EntityPeek({
  kind,
  id,
  href,
  children,
  className,
}: {
  kind: "order" | "customer" | "product" | "outlet" | "rider";
  id: string;
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [peek, setPeek] = useState<Peek | null | undefined>(undefined);

  return (
    <PreviewCard.Root
      onOpenChange={(open) => {
        if (open && peek === undefined) void peekAdmin(kind, id).then(setPeek).catch(() => setPeek(null));
      }}
    >
      <PreviewCard.Trigger
        href={href}
        delay={350}
        render={<Link href={href} className={className ?? "font-medium text-pn-green-700 underline-offset-4 hover:underline"} />}
      >
        {children}
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner sideOffset={8} className="z-50">
          <PreviewCard.Popup className="w-72 rounded-2xl bg-pn-ivory p-4 shadow-pn-lg ring-1 ring-pn-neutral-200 transition-[opacity,transform] duration-150 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-1 data-[starting-style]:opacity-0">
            {peek === undefined ? (
              <div className="space-y-2" aria-busy>
                <div className="h-4 w-2/3 animate-pulse rounded bg-pn-sage-100" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-pn-sage-100" />
                <div className="h-12 animate-pulse rounded-xl bg-pn-sage-50" />
              </div>
            ) : peek === null ? (
              <p className="text-sm text-pn-neutral-650">No preview available.</p>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  {peek.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={peek.image} alt="" className="size-12 shrink-0 rounded-xl bg-pn-sage-50 object-cover" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-pn-charcoal">{peek.title}</p>
                    {peek.subtitle && <p className="truncate text-xs text-pn-neutral-650">{peek.subtitle}</p>}
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-pn-cream/70 p-3">
                  {peek.facts.map((f) => (
                    <div key={f.label} className="min-w-0">
                      <dt className="text-[0.6875rem] text-pn-neutral-650">{f.label}</dt>
                      <dd className="truncate text-sm font-medium tabular-nums">{f.value}</dd>
                    </div>
                  ))}
                </dl>
                <Link
                  href={peek.href}
                  className="mt-3 inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-pn-green-700"
                >
                  Open
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
              </>
            )}
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
