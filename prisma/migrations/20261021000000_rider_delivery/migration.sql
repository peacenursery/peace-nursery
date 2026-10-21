-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "codLinkId" TEXT,
ADD COLUMN     "codLinkUrl" TEXT,
ADD COLUMN     "failReason" TEXT,
ADD COLUMN     "otp" TEXT,
ADD COLUMN     "otpTries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "proofNote" TEXT,
ADD COLUMN     "proofPhoto" TEXT,
ADD COLUMN     "riderId" TEXT;

-- AlterTable
ALTER TABLE "Market" ADD COLUMN     "codEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Outlet" ADD COLUMN     "codEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CashCollection" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "mode" TEXT NOT NULL,
    "depositedAt" TIMESTAMP(3),
    "confirmedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashCollection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CashCollection_deliveryId_key" ON "CashCollection"("deliveryId");

-- CreateIndex
CREATE INDEX "CashCollection_outletId_depositedAt_idx" ON "CashCollection"("outletId", "depositedAt");

-- CreateIndex
CREATE INDEX "CashCollection_riderId_depositedAt_idx" ON "CashCollection"("riderId", "depositedAt");

-- CreateIndex
CREATE INDEX "Delivery_riderId_status_idx" ON "Delivery"("riderId", "status");

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashCollection" ADD CONSTRAINT "CashCollection_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashCollection" ADD CONSTRAINT "CashCollection_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashCollection" ADD CONSTRAINT "CashCollection_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

