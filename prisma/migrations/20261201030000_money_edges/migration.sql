-- What the customer paid per line must not depend on who funds the shop
-- coupon: a reassign zeroes outletDiscount, so freeze the customer's side.
ALTER TABLE "OrderItem" ADD COLUMN "shopCouponDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0;
UPDATE "OrderItem" SET "shopCouponDiscount" = "outletDiscount" WHERE "outletDiscount" <> 0;

-- Every writer gets it without knowing: a new line copies its outletDiscount
-- unless the insert sets shopCouponDiscount itself.
CREATE OR REPLACE FUNCTION order_item_shop_coupon() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."shopCouponDiscount" = 0 THEN
    NEW."shopCouponDiscount" := NEW."outletDiscount";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER order_item_shop_coupon BEFORE INSERT ON "OrderItem"
  FOR EACH ROW EXECUTE FUNCTION order_item_shop_coupon();

-- Coupon discount taken back (+) or given back (−) on a refund.
ALTER TABLE "Refund" ADD COLUMN "couponClawback" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- Own-outlet cash held too long: staff told once.
ALTER TABLE "CashCollection" ADD COLUMN "alertedAt" TIMESTAMP(3);
