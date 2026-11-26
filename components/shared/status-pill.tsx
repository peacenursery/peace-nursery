import {
  AlertTriangle,
  Ban,
  Check,
  CircleDashed,
  Clock,
  Info,
  Loader,
  RotateCcw,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One status vocabulary for the whole admin.
 *
 * There were two `statusColor` helpers and a scattering of inline classes
 * across thirteen files, between them reaching for yellow, blue, indigo, sky,
 * green, orange, red and gray from Tailwind's default palette — which Guide
 * §31 forbids outright, and which meant the same order status was a different
 * colour on the dashboard than on the orders page.
 *
 * Tones map to the functional colours in Guide §17 (error red, warning amber,
 * success green, info blue), never to Marigold or Botanical Green standing in
 * for a semantic state. Every tone pairs an icon with the label, so status is
 * never carried by colour alone (Guide §27).
 */
export type StatusTone =
  | "neutral"
  | "info"
  | "progress"
  | "success"
  | "warning"
  | "danger";

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: "bg-pn-neutral-200 text-pn-neutral-700",
  info: "bg-pn-info-tint text-pn-info-ink",
  progress: "bg-pn-sage-100 text-pn-green-700",
  success: "bg-pn-success-tint text-pn-success-ink",
  warning: "bg-pn-warning-tint text-pn-warning-ink",
  danger: "bg-pn-danger-tint text-pn-danger-ink",
};

const TONE_ICONS: Record<StatusTone, LucideIcon> = {
  neutral: CircleDashed,
  info: Info,
  progress: Loader,
  success: Check,
  warning: AlertTriangle,
  danger: Ban,
};

/**
 * Every status string the admin renders, in one table. A value missing here
 * falls back to neutral and its own raw text rather than disappearing.
 */
const STATUS_TONES: Record<string, { tone: StatusTone; icon?: LucideIcon }> = {
  // Orders
  PENDING: { tone: "neutral", icon: Clock },
  CONFIRMED: { tone: "info" },
  PROCESSING: { tone: "progress" },
  PACKED: { tone: "progress" },
  OUT_FOR_DELIVERY: { tone: "info", icon: Truck },
  DELIVERED: { tone: "success" },
  CANCELLED: { tone: "danger" },
  REFUNDED: { tone: "warning", icon: RotateCcw },

  // Deliveries
  AWAITING_PAYMENT: { tone: "neutral", icon: Clock },
  OFFERED: { tone: "warning", icon: Clock },
  ACCEPTED: { tone: "info" },
  PREPARING: { tone: "progress" },
  READY: { tone: "progress" },
  SHIPPED: { tone: "info", icon: Truck },
  ON_HOLD: { tone: "danger", icon: Clock },
  DELIVERY_FAILED: { tone: "danger" },
  PROCESSED: { tone: "success" },
  NONE_DUE: { tone: "neutral" },

  // Payments
  AUTHORIZED: { tone: "info" },
  CAPTURED: { tone: "success" },
  FAILED: { tone: "danger" },

  // Products, rules, content
  DRAFT: { tone: "neutral" },
  PUBLISHED: { tone: "success" },
  ACTIVE: { tone: "success" },
  ARCHIVED: { tone: "neutral" },
  SCHEDULED: { tone: "info", icon: Clock },
  PAUSED: { tone: "warning" },
  EXPIRED: { tone: "neutral" },

  // Approvals and moderation
  PENDING_REVIEW: { tone: "warning", icon: Clock },
  APPROVED: { tone: "success" },
  PENDING_APPROVAL: { tone: "warning", icon: Clock },
  REJECTED: { tone: "danger" },

  // Rule audit log
  CREATED: { tone: "success" },
  UPDATED: { tone: "info" },
  APPROVAL_REQUESTED: { tone: "warning", icon: Clock },
  APPROVAL_GRANTED: { tone: "success" },
  APPROVAL_REJECTED: { tone: "danger" },

  // Outlets
  APPLIED: { tone: "warning", icon: Clock },
  SUSPENDED: { tone: "danger" },

  // Returns
  REQUESTED: { tone: "warning", icon: Clock },
  RECEIVED: { tone: "info" },
  COMPLETED: { tone: "success" },

  // Support tickets
  OPEN: { tone: "warning" },
  ASSIGNED: { tone: "progress" },
  IN_PROGRESS: { tone: "progress" },
  WAITING_CUSTOMER: { tone: "info" },

  // General audit log
  DELETED: { tone: "danger" },
  STATUS_CHANGED: { tone: "neutral" },
  RESOLVED: { tone: "success" },
  CLOSED: { tone: "neutral" },
};

/** Turn SCREAMING_SNAKE into something a person reads. */
export function humaniseStatus(status: string) {
  return status
    .toLowerCase()
    .split("_")
    .map((word, i) => (i === 0 ? word[0]?.toUpperCase() + word.slice(1) : word))
    .join(" ");
}

export function statusTone(status: string): StatusTone {
  return STATUS_TONES[status]?.tone ?? "neutral";
}

/**
 * Solid fills for the analytics bars, from the same tones.
 *
 * Two statuses that share a tone get the same bar colour, which is fine and
 * deliberate: every bar is labelled with its status and its count, so colour
 * is redundant encoding rather than the only thing carrying the meaning
 * (Guide §27). The alternative was the eight-colour rainbow that was there
 * before — yellow, blue, purple, indigo, sky, emerald, red and orange — which
 * implied eight unrelated categories and matched nothing else in the product.
 */
const TONE_FILLS: Record<StatusTone, string> = {
  neutral: "bg-pn-neutral-400",
  info: "bg-pn-info",
  progress: "bg-pn-sage-500",
  success: "bg-pn-success",
  warning: "bg-pn-warning",
  danger: "bg-pn-danger",
};

export function statusBarClass(status: string): string {
  return TONE_FILLS[statusTone(status)];
}

export function StatusPill({
  status,
  label,
  tone: toneOverride,
  className,
}: {
  status: string;
  /** Override the derived wording, e.g. a per-mode order step label. */
  label?: string;
  tone?: StatusTone;
  className?: string;
}) {
  const entry = STATUS_TONES[status];
  const tone = toneOverride ?? entry?.tone ?? "neutral";
  const Icon = entry?.icon ?? TONE_ICONS[tone];

  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-none font-semibold whitespace-nowrap ring-1 ring-current/15 ring-inset",
        TONE_CLASSES[tone],
        className
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label ?? humaniseStatus(status)}
    </span>
  );
}
