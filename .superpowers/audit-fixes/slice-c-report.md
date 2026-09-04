# Slice C — createOrder / redeemCoupon atomicity fix

**Chosen approach:** folded `redeemCoupon` into the same `prisma.$transaction` as
`reserveOrderInventory` and `order.create` (not the compensating-release approach) —
atomicity beats compensation, and no concrete reason blocked it here.

**Changes:**
- `lib/commerce/coupon.ts`: `redeemCoupon` now takes `tx: Prisma.TransactionClient` as
  its first argument and no longer opens its own `prisma.$transaction` — it runs inside
  the caller's transaction, mirroring `reserveOrderInventory`'s pattern in
  `lib/inventory-reservation.ts`. Only caller was `lib/actions/orders.ts`.
- `lib/actions/orders.ts`: `createOrder`'s single transaction now does reserve → create
  order → redeem coupon (if any), in that order, and returns the order from inside the
  transaction. A coupon-limit throw now rolls back the order row and the inventory
  reservation together.

**Lock ordering:** `redeemCoupon`'s advisory lock is keyed on `(couponCodeId, userId)`
and its row lock is on `CommerceRule`; neither overlaps the `Inventory` rows locked by
`reserveOrderInventory` (keyed on `variantId`+`fulfilmentLocationId`). Inventory is
always reserved first in this transaction, so lock acquisition order is consistent
across concurrent transactions — no new deadlock potential.

**Symmetric case checked:** after the transaction, only `prisma.cartItem.deleteMany`
and `revalidatePath` calls remain. A `deleteMany` failure there doesn't strand a bad
order — the order is legitimately created and paid-for-later (PENDING/RESERVED is
correct state); only the cart wouldn't be cleared. Nothing else after the transaction
can throw and strand a reserved order.

**Status:** Fixed and verified.
**Commit:** (see git log)
**Verification:** `bunx tsc --noEmit` clean; `bun run lint` → 40 problems (13 errors,
27 warnings), matching baseline exactly; anonymous curl — `/admin` 307, `/` 200,
`/shop` 200, `/cart` 200.
**Demo (scratch script, deleted after run):** coupon at usage limit inside the same
transaction as a real inventory reservation → threw "Coupon usage limit reached" →
inventory BEFORE `available=18, reserved=0` / AFTER `available=18, reserved=0`
(unchanged); order count BEFORE=0 / AFTER=0 (unchanged); 0 stranded PENDING+RESERVED
orders.
**Concerns:** None outstanding.
