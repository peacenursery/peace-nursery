-- AlterTable
ALTER TABLE "Outlet" ADD COLUMN     "payoutDetails" TEXT;

-- CreateTable
CREATE TABLE "WithdrawalRequest" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "payoutDetails" TEXT NOT NULL,
    "note" TEXT,
    "requestedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "method" TEXT,
    "reference" TEXT,
    "adminNote" TEXT,

    CONSTRAINT "WithdrawalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WithdrawalRequest_outletId_status_idx" ON "WithdrawalRequest"("outletId", "status");

-- CreateIndex
CREATE INDEX "WithdrawalRequest_status_createdAt_idx" ON "WithdrawalRequest"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "WithdrawalRequest" ADD CONSTRAINT "WithdrawalRequest_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Data: owners and managers may ask for their earnings (prisma/seed.ts has
-- the same; this reaches databases seeded before it).
INSERT INTO "Permission" ("id", "resource", "action", "description")
VALUES ('perm_outlet_earnings_withdraw', 'outlet_earnings', 'withdraw', 'Ask Peace Nursery to pay out the outlet''s earnings')
ON CONFLICT ("resource", "action") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT 'rp_' || r."id" || '_earnings_withdraw', r."id", p."id"
FROM "Role" r, "Permission" p
WHERE r."slug" IN ('OUTLET_OWNER', 'OUTLET_MANAGER')
  AND p."resource" = 'outlet_earnings' AND p."action" = 'withdraw'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
