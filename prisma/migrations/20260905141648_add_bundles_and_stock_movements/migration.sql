-- AlterTable
ALTER TABLE "ProductVariant" ADD COLUMN     "isBundle" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "BundleComponent" (
    "id" TEXT NOT NULL,
    "bundleVariantId" TEXT NOT NULL,
    "componentVariantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "BundleComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderStockMovement" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "fulfilmentLocationId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BundleComponent_componentVariantId_idx" ON "BundleComponent"("componentVariantId");

-- CreateIndex
CREATE UNIQUE INDEX "BundleComponent_bundleVariantId_componentVariantId_key" ON "BundleComponent"("bundleVariantId", "componentVariantId");

-- CreateIndex
CREATE INDEX "OrderStockMovement_orderId_idx" ON "OrderStockMovement"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderStockMovement_orderId_variantId_fulfilmentLocationId_key" ON "OrderStockMovement"("orderId", "variantId", "fulfilmentLocationId");

-- AddForeignKey
ALTER TABLE "BundleComponent" ADD CONSTRAINT "BundleComponent_bundleVariantId_fkey" FOREIGN KEY ("bundleVariantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BundleComponent" ADD CONSTRAINT "BundleComponent_componentVariantId_fkey" FOREIGN KEY ("componentVariantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStockMovement" ADD CONSTRAINT "OrderStockMovement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStockMovement" ADD CONSTRAINT "OrderStockMovement_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStockMovement" ADD CONSTRAINT "OrderStockMovement_fulfilmentLocationId_fkey" FOREIGN KEY ("fulfilmentLocationId") REFERENCES "FulfilmentLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
