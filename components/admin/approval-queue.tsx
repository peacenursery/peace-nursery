"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Check, ChevronRight, TriangleAlert } from "lucide-react";
import {
  reviewChangeRequest,
  reviewListing,
  reviewOutletApplication,
  reviewOutletProduct,
  reviewShopCoupon,
} from "@/lib/actions/approvals";
import type { ApprovalItem } from "@/lib/admin/approvals";
import { draftOf, termsOf } from "@/lib/commission";
import { errorText } from "@/lib/user-error";
import { CommissionFields } from "@/components/admin/commission-fields";
import { SideSheet } from "@/components/shared/side-sheet";
import { LeafMark } from "@/components/shared/leaf-mark";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const ACTIONS = {
  product: reviewOutletProduct,
  listing: reviewListing,
  request: reviewChangeRequest,
  coupon: reviewShopCoupon,
  application: reviewOutletApplication,
} as const;

export type QueueItem = Omit<ApprovalItem, "at"> & { waiting: string };

/**
 * The queue: tap a row to see all of it in a side panel, decide there, and
 * the next one opens by itself. Declining needs a reason, because the shop
 * reads it.
 */
export function ApprovalQueue({ items }: { items: QueueItem[] }) {
  const [key, setKey] = useState<string | null>(null);
  const [typed, setTyped] = useState(false);
  const [busy, setBusy] = useState(false);
  const at = items.findIndex((i) => i.key === key);
  const item = at === -1 ? null : items[at];

  return (
    <>
      <ul className="divide-y divide-pn-neutral-200 border-t border-pn-neutral-200">
        {items.map((i) => (
          <li key={i.key}>
            <button
              type="button"
              onClick={() => setKey(i.key)}
              className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-pn-sage-50 focus-visible:bg-pn-sage-50"
            >
              <Photo src={i.image} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-pn-green-700">{i.type}</span>
                <span className="block truncate font-semibold">{i.title}</span>
                <span className="block truncate text-[0.8125rem] text-pn-neutral-650">
                  {i.kind === "application" ? i.waiting : `${i.shop.name} · ${i.waiting}`}
                </span>
              </span>
              {i.checks.some((c) => !c.ok) && (
                <span className="flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-medium text-pn-warning-ink">
                  <TriangleAlert className="size-4" aria-hidden />
                  <span className="sr-only sm:not-sr-only">Check this</span>
                </span>
              )}
              <ChevronRight className="size-4 shrink-0 text-pn-neutral-500" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <SideSheet
        open={!!item}
        dirty={typed}
        busy={busy}
        onOpenChange={(open) => {
          if (open) return;
          setKey(null);
          setTyped(false);
        }}
        title={item?.title}
        description={item && `${item.type}${item.kind === "application" ? "" : ` from ${item.shop.name}`} · ${item.waiting}${items.length > 1 ? ` · ${at + 1} of ${items.length}` : ""}`}
      >
        {item && (
          <Decision
            key={item.key}
            item={item}
            onTyped={setTyped}
            onBusy={setBusy}
            onDecided={() => {
              setTyped(false);
              setKey((items[at + 1] ?? items[at - 1])?.key ?? null);
            }}
          />
        )}
      </SideSheet>
    </>
  );
}

function Photo({ src }: { src: string | null }) {
  return src ? (
    // Photos come from several hosts; a plain img never trips next/image's allow-list.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className="size-12 shrink-0 rounded-xl bg-pn-sage-50 object-cover" />
  ) : (
    <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-xl bg-pn-sage-100 text-pn-sage-400">
      <LeafMark className="size-5" />
    </span>
  );
}

function Decision({
  item,
  onTyped,
  onBusy,
  onDecided,
}: {
  item: QueueItem;
  onTyped: (typed: boolean) => void;
  onBusy: (busy: boolean) => void;
  onDecided: () => void;
}) {
  const [step, setStep] = useState<"look" | "terms" | "decline">("look");
  const [terms, setTerms] = useState(() => draftOf({ percent: item.offeredCommission ?? null }));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const withCommission = item.offeredCommission !== undefined;

  function decide(approve: boolean, own = false) {
    setError(null);
    onBusy(true);
    startTransition(async () => {
      try {
        const commission = approve && own ? termsOf(terms) : null;
        await ACTIONS[item.kind](item.id, { approve, seen: item.seen, note: approve ? undefined : note, ...(commission ? { commission } : {}) });
        toast.success(approve ? `${item.title}: approved` : `${item.title}: declined, and ${item.shop.name} was told why`);
        onDecided();
        router.refresh();
      } catch (e) {
        setError(errorText(e, "Could not save the decision. Nothing was changed."));
        router.refresh(); // it may have changed underneath
      } finally {
        onBusy(false);
      }
    });
  }

  const alert = error && (
    <p role="alert" className="rounded-xl bg-pn-danger-tint px-4 py-3 text-sm font-medium text-pn-danger-ink">
      {error}
    </p>
  );
  const back = (
    <Button
      size="lg"
      variant="ghost"
      className="h-12"
      disabled={pending}
      onClick={() => {
        setStep("look");
        setError(null);
      }}
    >
      Back
    </Button>
  );

  if (step === "decline") {
    return (
      <form
        className="flex flex-1 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          decide(false);
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="decline-note">What should they fix?</Label>
          <Textarea
            id="decline-note"
            rows={5}
            maxLength={500}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              onTyped(!!e.target.value);
            }}
            autoFocus
            required
          />
          <p className="text-xs text-pn-neutral-650">{item.shop.name} reads this.</p>
        </div>
        {alert}
        <div className="mt-auto grid gap-2">
          <Button type="submit" size="lg" variant="destructive" className="h-12" disabled={pending || !note.trim()} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            Decline
          </Button>
          {back}
        </div>
      </form>
    );
  }

  if (step === "terms") {
    return (
      <div className="flex flex-1 flex-col gap-5">
        <p className="text-sm text-pn-neutral-700">
          They offered {item.offeredCommission == null ? "no commission" : `${item.offeredCommission}%`}. Set what Peace Nursery keeps on each
          one sold. They&apos;re told the new terms.
        </p>
        <CommissionFields
          value={terms}
          onChange={(v) => {
            setTerms(v);
            onTyped(true);
          }}
          idPrefix={`review-${item.id}`}
        />
        {alert}
        <div className="mt-auto grid gap-2">
          <Button size="lg" className="h-12" disabled={pending || !terms.percent} aria-busy={pending} onClick={() => decide(true, true)}>
            <ButtonSpinner pending={pending} />
            Approve with these terms
          </Button>
          {back}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      {item.photos.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Photos">
          {item.photos.map((url, i) => (
            <li key={url} className="shrink-0">
              <a href={url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Photo ${i + 1}, opens full size`} className="size-28 rounded-xl bg-pn-sage-50 object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}

      {item.checks.length > 0 && (
        <ul className="space-y-2 rounded-2xl p-4 text-sm ring-1 ring-pn-neutral-200">
          {item.checks.map((c) => (
            <li key={c.text} className={`flex gap-2.5 ${c.ok ? "" : "font-medium text-pn-danger-ink"}`}>
              {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-pn-success-ink" aria-hidden /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
              <span>
                <span className="sr-only">{c.ok ? "Fine: " : "Problem: "}</span>
                {c.text}
              </span>
            </li>
          ))}
        </ul>
      )}

      {item.changes.length > 0 && (
        <dl className="divide-y divide-pn-neutral-200 rounded-2xl text-sm ring-1 ring-pn-neutral-200">
          {item.changes.map((c) => (
            <div key={c.label} className="p-4">
              <dt className="text-xs font-medium text-pn-neutral-650">{c.label}</dt>
              <dd className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-start gap-3 [overflow-wrap:anywhere] whitespace-pre-wrap">
                <span className="text-pn-neutral-650">
                  <span className="sr-only">Now: </span>
                  {c.from}
                </span>
                <ArrowRight className="mt-0.5 size-4 text-pn-neutral-500" aria-hidden />
                <span className="font-semibold">
                  <span className="sr-only">They want: </span>
                  {c.to}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {item.facts.length > 0 && (
        <dl className="space-y-3 text-sm">
          {item.facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-pn-neutral-650">{label}</dt>
              <dd className="mt-0.5 line-clamp-6 [overflow-wrap:anywhere] whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {item.href && (
        <Link href={item.href} className="inline-flex min-h-11 items-center text-sm font-medium text-pn-green-700 underline-offset-4 hover:underline md:min-h-0">
          Open the full page
        </Link>
      )}

      <div className="mt-auto space-y-3 border-t border-pn-neutral-200 pt-5">
        {alert}
        {!item.canDecide ? (
          <p className="text-sm text-pn-neutral-650">Your role can look at this but not decide it.</p>
        ) : (
          <>
            <p className="text-sm text-pn-neutral-650">{item.outcome}</p>
            <div className="grid gap-2">
              {item.offeredCommission !== null && (
                <Button size="lg" className="h-12" disabled={pending} aria-busy={pending} onClick={() => decide(true)}>
                  <ButtonSpinner pending={pending} />
                  {item.approveLabel}
                  {withCommission && ` at ${item.offeredCommission}%`}
                </Button>
              )}
              {withCommission && (
                <Button size="lg" variant={item.offeredCommission === null ? "default" : "outline"} className="h-12" disabled={pending} onClick={() => setStep("terms")}>
                  {item.offeredCommission === null ? "Set the commission and approve" : "Approve with a different commission"}
                </Button>
              )}
              <Button size="lg" variant="ghost" className="h-12 text-destructive" disabled={pending} onClick={() => setStep("decline")}>
                Decline
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
