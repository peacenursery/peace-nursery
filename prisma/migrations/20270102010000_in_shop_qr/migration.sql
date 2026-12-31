-- AlterTable
ALTER TABLE "Inventory" ADD COLUMN     "qrCode" TEXT NOT NULL DEFAULT substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12),
ADD COLUMN     "shopPrice" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "sellChannel" TEXT NOT NULL DEFAULT 'BOTH';

-- AlterTable
ALTER TABLE "ProductVariant" ADD COLUMN     "shopPrice" DECIMAL(10,2);

-- CreateTable
CREATE TABLE "ShopCart" (
    "id" TEXT NOT NULL,
    "visitor" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "saleId" TEXT,
    "orderId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopCart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopCartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ShopCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopCart_code_key" ON "ShopCart"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ShopCart_saleId_key" ON "ShopCart"("saleId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopCart_orderId_key" ON "ShopCart"("orderId");

-- CreateIndex
CREATE INDEX "ShopCart_visitor_outletId_idx" ON "ShopCart"("visitor", "outletId");

-- CreateIndex
CREATE INDEX "ShopCart_status_expiresAt_idx" ON "ShopCart"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShopCartItem_cartId_variantId_key" ON "ShopCartItem"("cartId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "Inventory_qrCode_key" ON "Inventory"("qrCode");

-- AddForeignKey
ALTER TABLE "ShopCart" ADD CONSTRAINT "ShopCart_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopCart" ADD CONSTRAINT "ShopCart_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "CounterSale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopCart" ADD CONSTRAINT "ShopCart_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopCartItem" ADD CONSTRAINT "ShopCartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "ShopCart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopCartItem" ADD CONSTRAINT "ShopCartItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

