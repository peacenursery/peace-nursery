"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldAlert, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { requestRuleApproval, decideRuleApproval } from "@/lib/actions/rules";
import { errorText } from "@/lib/user-error";

export interface ApprovalRow {
  id: string;
  status: string;
  requestedBy: string;
  requestedAt: Date;
  decidedBy: string | null;
  decidedAt: Date | null;
  note: string | null;
}

/**
 * Two-person control for high-risk rules.
 *
 * The panel only ever shows what the server already decided — whether the
 * rule is high-risk, and whether a valid approval exists. It cannot grant
 * anything: publishRule re-checks both, so hiding or showing a button here
 * changes nothing about what can actually go live.
 */
export function RuleApprovalPanel({
  ruleId,
  highRisk,
  hasValidApproval,
  staleApproval,
  pendingApproval,
  currentUserId,
}: {
  ruleId: string;
  highRisk: boolean;
  hasValidApproval: boolean;
  staleApproval: boolean;
  pendingApproval: ApprovalRow | null;
  currentUserId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");

  if (!highRisk) return null;

  const isOwnRequest = pendingApproval?.requestedBy === currentUserId;

  function request() {
    startTransition(async () => {
      try {
        await requestRuleApproval(ruleId, note);
        toast.success("Approval requested — another admin needs to sign this off");
        setNote("");
        router.refresh();
      } catch (e) {
        toast.error(errorText(e, "Could not request approval"));
      }
    });
  }

  function decide(decision: "APPROVED" | "REJECTED") {
    if (!pendingApproval) return;
    startTransition(async () => {
      try {
        await decideRuleApproval(pendingApproval.id, decision, note);
        toast.success(decision === "APPROVED" ? "Rule approved" : "Request rejected");
        setNote("");
        router.refresh();
      } catch (e) {
        toast.error(errorText(e, "Could not record that"));
      }
    });
  }

  return (
    <Notice
      tone="warning"
      icon={ShieldAlert}
      title="High-risk rule"
      action={
        // State in words and an icon, never colour alone.
        hasValidApproval ? (
          <StatusPill status="APPROVED" />
        ) : pendingApproval ? (
          <StatusPill status="PENDING_APPROVAL" tone="neutral" label="Awaiting approval" />
        ) : (
          <StatusPill status="NOT_APPROVED" tone="neutral" label="Not approved" />
        )
      }
    >
      <div className="space-y-3">
        <p>
          A large discount, or free delivery with nothing narrowing who gets
          it. A second admin has to approve it before it can go live.
        </p>

        {staleApproval && !hasValidApproval && (
          <p className="font-medium text-foreground">
            Approved, then edited. The old approval no longer covers what would
            go live, so it needs approving again.
          </p>
        )}

        {!hasValidApproval && (
          <>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              aria-label="Approval note"
              className="bg-background"
            />
            <div className="flex flex-wrap gap-2">
              {!pendingApproval && (
                <Button
                  size="sm"
                  onClick={request}
                  disabled={pending}
                  aria-busy={pending}
                >
                  <ButtonSpinner pending={pending} />
                  Request approval
                </Button>
              )}
              {pendingApproval && isOwnRequest && (
                <p>
                  You requested this. Someone else has to approve it — that is
                  the point of the control.
                </p>
              )}
              {pendingApproval && !isOwnRequest && (
                <>
                  <Button
                    size="sm"
                    onClick={() => decide("APPROVED")}
                    disabled={pending}
                    aria-busy={pending}
                  >
                    <ButtonSpinner pending={pending}>
                      <Check data-icon="inline-start" />
                    </ButtonSpinner>
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => decide("REJECTED")}
                    disabled={pending}
                    aria-busy={pending}
                  >
                    <ButtonSpinner pending={pending}>
                      <X data-icon="inline-start" />
                    </ButtonSpinner>
                    Reject
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Notice>
  );
}
