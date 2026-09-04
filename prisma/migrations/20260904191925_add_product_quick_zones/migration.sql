-- AlterTable
ALTER TABLE "ServiceZone" ADD COLUMN     "coverageMode" TEXT NOT NULL DEFAULT 'RADIUS';

-- CreateTable
CREATE TABLE "ProductQuickZone" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "serviceZoneId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductQuickZone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductQuickZone_serviceZoneId_idx" ON "ProductQuickZone"("serviceZoneId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductQuickZone_productId_serviceZoneId_key" ON "ProductQuickZone"("productId", "serviceZoneId");

-- AddForeignKey
ALTER TABLE "ProductQuickZone" ADD CONSTRAINT "ProductQuickZone_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductQuickZone" ADD CONSTRAINT "ProductQuickZone_serviceZoneId_fkey" FOREIGN KEY ("serviceZoneId") REFERENCES "ServiceZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;
