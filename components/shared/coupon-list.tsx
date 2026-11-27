import { EmptyRow } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { CouponStatusButton } from "@/components/outlet/coupon-forms";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

type Coupon = {
  id: string;
  code: string;
  status: string;
  action: { type: string; value: number };
  conditions: { rules?: Array<{ field?: string; operator?: string; value?: unknown }> };
  maximumDiscount: number | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  usedCount: number;
  endAt: Date | null;
  discountGiven: number;
  visibility?: string;
};

/** Coupons in plain words, one per row, with Pause / Switch on. */
export function CouponList({
  coupons,
  toggleFor,
  spendSuffix = "",
  emptyHint,
  extra,
}: {
  coupons: Coupon[];
  /** The bound server action that pauses or resumes this coupon. */
  toggleFor: (c: Coupon) => () => Promise<unknown>;
  spendSuffix?: string;
  emptyHint: string;
  /** Anything else to put beside the status, like a link to the rule. */
  extra?: (c: Coupon) => React.ReactNode;
}) {
  if (coupons.length === 0) return <EmptyRow message="No coupons yet" hint={emptyHint} />;
  return (
    <ul className="divide-y text-sm">
      {coupons.map((c) => {
        const off = c.action.type === "PERCENT_DISCOUNT" ? `${c.action.value}% off` : `${rupees(c.action.value)} off`;
        const rules = c.conditions.rules ?? [];
        const spend = rules.find((r) => r.field === "cart.subtotal" && r.operator === "GREATER_THAN_OR_EQUAL");
        const min = typeof spend?.value === "number" ? spend.value : null;
        // Anything the simple form can't make (first order only, 10+ items…).
        const more = rules.length - (spend ? 1 : 0);
        const expired = c.endAt && c.endAt < new Date();
        const draft = c.status === "DRAFT";
        return (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <p>
                <span className="font-mono font-semibold">{c.code}</span> · {off}
                {c.maximumDiscount && <span className="text-muted-foreground"> up to {rupees(c.maximumDiscount)}</span>}
                {min ? <span className="text-muted-foreground"> · on {rupees(min / 100)}+{spendSuffix}</span> : null}
                {more > 0 && <span className="text-muted-foreground"> · {more} more condition{more > 1 ? "s" : ""}</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                Used {c.usedCount}
                {c.usageLimit ? ` of ${c.usageLimit}` : ""} times · {c.perUserLimit ?? "unlimited"} per customer · discount
                given {rupees(c.discountGiven)}
                {c.endAt && ` · ${expired ? "ended" : "ends"} ${date.format(c.endAt)}`}
                {c.visibility === "VISIBLE" && " · shown in the cart"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusPill
                status={expired ? "EXPIRED" : c.status}
                {...(draft || c.status === "PENDING_APPROVAL" ? { tone: "warning" as const, label: "Awaiting approval" } : {})}
                {...(c.status === "REJECTED" ? { tone: "danger" as const, label: "Not approved" } : {})}
              />
              {extra?.(c)}
              {!expired && (c.status === "ACTIVE" || c.status === "PAUSED") && <CouponStatusButton toggle={toggleFor(c)} active={c.status === "ACTIVE"} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
