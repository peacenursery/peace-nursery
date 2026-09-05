-- CreateTable
CREATE TABLE "RuleApproval" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedBy" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "approvedActions" JSONB,

    CONSTRAINT "RuleApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RuleApproval_ruleId_status_idx" ON "RuleApproval"("ruleId", "status");

-- AddForeignKey
ALTER TABLE "RuleApproval" ADD CONSTRAINT "RuleApproval_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CommerceRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
