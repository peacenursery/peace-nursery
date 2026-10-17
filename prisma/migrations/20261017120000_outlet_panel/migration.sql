-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "ownerOutletId" TEXT;

-- AlterTable
ALTER TABLE "Outlet" ADD COLUMN     "banner" TEXT,
ADD COLUMN     "logo" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "reviewNote" TEXT;

-- CreateTable
CREATE TABLE "ChangeRequest" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "targetId" TEXT,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedBy" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChangeRequest_status_createdAt_idx" ON "ChangeRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ChangeRequest_outletId_status_idx" ON "ChangeRequest"("outletId", "status");

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_ownerOutletId_fkey" FOREIGN KEY ("ownerOutletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChangeRequest" ADD CONSTRAINT "ChangeRequest_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

