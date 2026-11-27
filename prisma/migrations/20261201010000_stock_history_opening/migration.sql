-- Start every stock line's history from its count when the history began,
-- so the changes after it add up to what's on the shelf.
INSERT INTO "StockMovement" ("id", "outletId", "variantId", "change", "kind", "note", "createdAt")
SELECT gen_random_uuid()::text, i."outletId", i."variantId", i."available", 'NEW_LINE', 'Count when stock history began', CURRENT_TIMESTAMP - interval '1 second'
FROM "Inventory" i
WHERE i."available" <> 0;
