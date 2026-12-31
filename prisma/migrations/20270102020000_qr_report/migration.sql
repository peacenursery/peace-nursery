-- CreateTable
CREATE TABLE "QrEvent" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "visitor" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QrEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QrEvent_outletId_createdAt_idx" ON "QrEvent"("outletId", "createdAt");

-- CreateIndex
CREATE INDEX "QrEvent_createdAt_idx" ON "QrEvent"("createdAt");

-- CreateIndex
CREATE INDEX "QrEvent_visitor_variantId_idx" ON "QrEvent"("visitor", "variantId");

-- AddForeignKey
ALTER TABLE "QrEvent" ADD CONSTRAINT "QrEvent_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrEvent" ADD CONSTRAINT "QrEvent_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

