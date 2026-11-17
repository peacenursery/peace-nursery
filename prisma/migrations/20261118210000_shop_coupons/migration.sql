-- AlterTable
ALTER TABLE "CommerceRule" ADD COLUMN     "ownerOutletId" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "outletDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "CommerceRule_ownerOutletId_idx" ON "CommerceRule"("ownerOutletId");

-- AddForeignKey
ALTER TABLE "CommerceRule" ADD CONSTRAINT "CommerceRule_ownerOutletId_fkey" FOREIGN KEY ("ownerOutletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
