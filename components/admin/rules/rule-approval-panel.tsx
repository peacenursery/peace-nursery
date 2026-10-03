"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldAlert, Check, X, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
        toast.error(e instanceof Error ? e.message : "Could not request approval");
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
        toast.error(e instanceof Error ? e.message : "Could not record that");
      }
    });
  }

  return (
    <Card className="border-pn-warning bg-pn-warning-tint">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-pn-warning-ink" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">High-risk rule</p>
            <p className="text-xs text-muted-foreground">
              A large discount, or free delivery with nothing narrowing who gets
              it. A second admin has to approve it before it can go live.
            </p>
          </div>
          {/* State in words and an icon, never colour alone. */}
          {hasValidApproval ? (
            <Badge variant="secondary" className="gap-1">
              <Check className="size-3" /> Approved
            </Badge>
          ) : pendingApproval ? (
            <Badge variant="outline" className="gap-1">
              <Clock className="size-3" /> Awaiting approval
            </Badge>
          ) : (
            <Badge variant="outline" className="gap-1">
              <X className="size-3" /> Not approved
            </Badge>
          )}
        </div>

        {staleApproval && !hasValidApproval && (
          <p className="rounded-md bg-background p-2 text-xs">
            This rule was approved and then edited. The old approval no longer
            covers what would go live, so it needs approving again.
          </p>
        )}

        {!hasValidApproval && (
          <>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              aria-label="Approval note"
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
                <p className="text-xs text-muted-foreground">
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
      </CardContent>
    </Card>
  );
}
