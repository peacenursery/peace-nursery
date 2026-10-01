-- One review per customer per product.
--
-- Nothing enforced this before, so a single customer could post repeatedly
-- against one product and move its average rating on their own. A read-then-
-- write check in createReview would lose the race against a double submit, so
-- the constraint lives here.
CREATE UNIQUE INDEX "Review_userId_productId_key" ON "Review"("userId", "productId");
