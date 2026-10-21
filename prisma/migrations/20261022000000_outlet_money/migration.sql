-- AlterTable
ALTER TABLE "CashCollection" ADD COLUMN     "gatewayPaymentId" TEXT;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "commissionRate" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "Inventory" ALTER COLUMN "confirmedAt" SET DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "commission" DECIMAL(10,2),
ADD COLUMN     "supplyPrice" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "Outlet" ADD COLUMN     "razorpayAccountId" TEXT;

-- CreateTable
CREATE TABLE "OutletLedgerEntry" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "deliveryId" TEXT,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" TEXT,
    "key" TEXT,
    "transferId" TEXT,
    "paymentId" TEXT,
    "releaseAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutletLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutletLedgerEntry_key_key" ON "OutletLedgerEntry"("key");

-- CreateIndex
CREATE INDEX "OutletLedgerEntry_outletId_createdAt_idx" ON "OutletLedgerEntry"("outletId", "createdAt");

-- CreateIndex
CREATE INDEX "OutletLedgerEntry_deliveryId_idx" ON "OutletLedgerEntry"("deliveryId");

-- AddForeignKey
ALTER TABLE "OutletLedgerEntry" ADD CONSTRAINT "OutletLedgerEntry_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutletLedgerEntry" ADD CONSTRAINT "OutletLedgerEntry_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE SET NULL ON UPDATE CASCADE;

