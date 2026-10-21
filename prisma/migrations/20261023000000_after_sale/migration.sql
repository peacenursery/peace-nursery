-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "replacesItemId" TEXT;

-- AlterTable
ALTER TABLE "ReturnRequest" ADD COLUMN     "deliveryId" TEXT,
ADD COLUMN     "itemIds" TEXT[],
ADD COLUMN     "outletAtFault" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recoveredAmount" DECIMAL(10,2),
ADD COLUMN     "refundAmount" DECIMAL(10,2),
ADD COLUMN     "replacementDeliveryId" TEXT,
ADD COLUMN     "resolution" TEXT;

-- CreateTable
CREATE TABLE "MessageLog" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MessageLog_createdAt_idx" ON "MessageLog"("createdAt");

-- CreateIndex
CREATE INDEX "ReturnRequest_deliveryId_idx" ON "ReturnRequest"("deliveryId");

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE SET NULL ON UPDATE CASCADE;

