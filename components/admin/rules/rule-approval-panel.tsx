"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldAlert, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Notice } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { requestRuleApproval, decideRuleApproval } from "@/lib/actions/rules";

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
  const [note, setNote] = useState("");

  if (!highRisk) return null;

  const isOwnRequest = pendingApproval?.requestedBy === currentUserId;

  async function request() {
    await requestRuleApproval(ruleId, note);
    toast.success("Approval requested. Another admin needs to sign it off.");
    setNote("");
    router.refresh();
  }

  async function decide(decision: "APPROVED" | "REJECTED") {
    await decideRuleApproval(pendingApproval!.id, decision, note);
    toast.success(decision === "APPROVED" ? "Rule approved" : "Request rejected");
    setNote("");
    router.refresh();
  }

  const noteField = (
    <span className="mt-3 block space-y-2">
      <Label htmlFor="approval-note" className="text-foreground">
        Note (optional)
      </Label>
      <Textarea id="approval-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
    </span>
  );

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
          <div className="flex flex-wrap gap-2">
            {!pendingApproval && (
              <ConfirmDialog
                trigger={<Button className="h-11 md:h-8">Request approval</Button>}
                title="Ask another admin to approve this rule?"
                confirm="Request approval"
                onConfirm={request}
              >
                It can&apos;t go live until someone else approves it. If you edit it after that, it needs approving again.
                {noteField}
              </ConfirmDialog>
            )}
            {pendingApproval && isOwnRequest && (
              <p>You requested this, so someone else has to approve it.</p>
            )}
            {pendingApproval && !isOwnRequest && (
              <>
                <ConfirmDialog
                  trigger={
                    <Button className="h-11 md:h-8">
                      <Check data-icon="inline-start" />
                      Approve
                    </Button>
                  }
                  title="Approve this rule?"
                  confirm="Approve rule"
                  onConfirm={() => decide("APPROVED")}
                >
                  It can then be published exactly as it is now.
                  {noteField}
                </ConfirmDialog>
                <ConfirmDialog
                  trigger={
                    <Button variant="outline" className="h-11 md:h-8">
                      <X data-icon="inline-start" />
                      Reject
                    </Button>
                  }
                  title="Reject this rule?"
                  confirm="Reject request"
                  destructive
                  onConfirm={() => decide("REJECTED")}
                >
                  It stays off. They can change it and ask again.
                  {noteField}
                </ConfirmDialog>
              </>
            )}
          </div>
        )}
      </div>
    </Notice>
  );
}
