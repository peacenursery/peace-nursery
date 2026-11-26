-- Orders and their lines had almost no indexes: every customer page, date
-- report and sales-insights view scanned the tables. Additive only.
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");
CREATE INDEX "Order_createdAt_idx" ON "Order"("createdAt");
CREATE INDEX "Order_couponCode_idx" ON "Order"("couponCode");
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");
CREATE INDEX "OrderItem_variantId_idx" ON "OrderItem"("variantId");
CREATE INDEX "OrderItem_outletId_idx" ON "OrderItem"("outletId");
