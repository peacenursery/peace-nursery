# PEACE NURSERY — DYNAMIC COMMERCE RULE ENGINE

## Master Implementation Prompt

You are a senior staff-level ecommerce architect and full-stack engineer.

You are building the **Dynamic Commerce Rules Engine** for Peace Nursery.

This system must control:

1. Dynamic Product Pricing
2. Dynamic Delivery Fees
3. Dynamic Offers / Promotions
4. Dynamic Coupons
5. Free Delivery Rules
6. Customer/Segment-based benefits
7. Region/location-based commerce rules
8. Commerce-mode-specific rules
9. Product/category/collection-specific rules
10. Time/date-based campaigns
11. Rule priority and conflict resolution
12. Rule stacking
13. Rule simulation/testing
14. Admin management of all rules
15. Complete audit history

The implementation must be production-oriented, scalable, secure, deterministic, and extensible.

Do NOT create four independent systems.

Build one shared **Commerce Rules Engine** with different rule types.

---

# 1. BUSINESS CONTEXT

Peace Nursery has two commerce modes:

### STANDARD

🌿 Peace Nursery

Used for:

* Multi-day delivery
* Wider catalogue
* Large plants
* Large planters
* Gardening products
* Nationwide orders
* Supplier fulfilment
* Warehouse/nursery fulfilment

### QUICK

⚡ Peace Quick

Used for:

* Local commerce
* Location-specific assortment
* Local inventory
* Fast delivery
* Dynamic ETA
* Quick fulfilment centres
* Delivery zones

The same product can exist in both modes with different:

* Prices
* Availability
* Promotions
* Delivery fees
* Inventory
* Fulfilment locations
* Delivery promises

The platform must support both modes through a shared commerce engine.

---

# 2. CORE ARCHITECTURAL PRINCIPLE

Do NOT build:

```text
Price System
Coupon System
Offer System
Delivery System
```

as completely unrelated systems.

Build:

```text
                    COMMERCE RULE ENGINE
                            |
        ┌───────────────────┼───────────────────┐
        |                   |                   |
     PRICING            PROMOTION           DELIVERY
        |                   |                   |
        └───────────────────┼───────────────────┘
                            |
                         COUPON
                            |
                     ELIGIBILITY ENGINE
                            |
                     CHECKOUT ENGINE
```

Every system uses the same concepts:

* Conditions
* Actions
* Scope
* Priority
* Schedule
* Eligibility
* Conflict resolution
* Stacking
* Auditability

---

# 3. TECHNOLOGY

Use:

### Frontend

* Next.js
* React
* TypeScript
* shadcn/ui
* Tailwind CSS

### Backend

* Next.js server-side architecture/API
* TypeScript
* Prisma
* PostgreSQL

### Authentication

* NextAuth/Auth.js
* Google OAuth

### Maps/location

* Google Maps APIs

### Payments

* Razorpay

### Realtime

Firebase may be used for:

* Realtime notifications
* Support chat
* Realtime operational events

Do NOT use Firebase as the primary commerce database.

The source of truth for pricing, promotions, coupons, delivery fees, orders and inventory must remain PostgreSQL/Prisma.

---

# 4. OBJECTIVES

The engine must answer questions such as:

### Pricing

> What is the current effective price of this product for this customer, at this location, in this commerce mode?

### Delivery

> How much should delivery cost for this cart?

### Promotion

> Which automatic offers apply to this cart?

### Coupon

> Is this coupon valid for this user and cart?

### Checkout

> What is the final amount the customer must pay?

---

# 5. IMPORTANT SECURITY RULE

Never trust calculations from the frontend.

The frontend may display:

```text
₹100 OFF
FREE DELIVERY
₹449
```

but the server must independently calculate and verify everything.

Never trust:

* Product price from client
* Discount from client
* Coupon validity from client
* Delivery fee from client
* User segment from client
* Location eligibility from client
* Promotion eligibility from client

The final checkout calculation must always happen server-side.

---

# 6. RULE ENGINE CONCEPT

Every rule should conceptually look like:

```text
RULE
|
├── Metadata
├── Conditions
├── Actions
├── Scope
├── Schedule
├── Priority
├── Status
├── Usage limits
└── Stacking configuration
```

Example:

```text
IF

Commerce Mode = QUICK
AND
Service Zone = HAZARIBAGH_A
AND
Cart Total >= ₹499

THEN

Delivery Fee = ₹0
```

Another:

```text
IF

Category = PLANT_CARE
AND
Commerce Mode = QUICK
AND
Cart Total >= ₹399

THEN

15% OFF
Maximum ₹150
```

---

# 7. RULE TYPES

Support at minimum:

```text
PRICE_RULE
DELIVERY_RULE
PROMOTION_RULE
COUPON_RULE
ELIGIBILITY_RULE
```

Future:

```text
LOYALTY_RULE
SHIPPING_RULE
BUNDLE_RULE
PERSONALIZATION_RULE
```

---

# 8. RULE STATUS

Every rule should support:

```text
DRAFT
SCHEDULED
ACTIVE
PAUSED
EXPIRED
ARCHIVED
```

---

# 9. RULE SCHEDULE

Rules must support:

```text
startAt
endAt
timezone
```

Optional:

```text
daysOfWeek
startTime
endTime
```

Example:

```text
Every Friday
6 PM – 10 PM
```

This is especially useful for Quick promotions.

---

# 10. RULE SCOPE

Rules can target:

### Product

Specific product.

### Variant

Specific variant/SKU.

### Category

Specific category.

### Collection

Specific merchandising collection.

### Brand

Specific brand.

### Commerce mode

```text
STANDARD
QUICK
BOTH
```

### Location

* Country
* State
* Region
* City
* Pincode
* Service Zone
* Fulfilment Centre

### Customer

* Specific user
* User segment
* New user
* Existing user
* First order
* Repeat customer
* VIP
* High-value customer

### Cart

* Cart value
* Quantity
* Number of products
* Specific combination

---

# 11. CONDITION SYSTEM

Build reusable conditions.

Examples:

```text
cart.subtotal >= 500

cart.quantity >= 3

commerceMode == QUICK

city == Hazaribagh

serviceZone == HAZARIBAGH_A

product.category == PLANT_CARE

product.id == XYZ

customer.isNew == true

customer.orderCount >= 3

date between X and Y

time between X and Y
```

---

# 12. CONDITION OPERATORS

Support:

```text
EQUALS
NOT_EQUALS
GREATER_THAN
GREATER_THAN_OR_EQUAL
LESS_THAN
LESS_THAN_OR_EQUAL
IN
NOT_IN
CONTAINS
NOT_CONTAINS
BETWEEN
BEFORE
AFTER
STARTS_WITH
```

For arrays/categories:

```text
ANY
ALL
NONE
```

---

# 13. CONDITION GROUPS

Support nested logical logic.

Example:

```text
(
    Mode = QUICK
    AND
    Zone = HAZARIBAGH_A
)
AND
(
    Cart >= ₹499
    OR
    Customer = VIP
)
```

Support:

```text
AND
OR
NOT
```

---

# 14. RULE ACTIONS

Pricing actions:

```text
SET_PRICE
ADJUST_PRICE
PERCENT_PRICE_DISCOUNT
FLAT_PRICE_DISCOUNT
```

Delivery actions:

```text
SET_DELIVERY_FEE
ADD_DELIVERY_FEE
REMOVE_DELIVERY_FEE
FREE_DELIVERY
```

Promotion actions:

```text
PERCENT_DISCOUNT
FLAT_DISCOUNT
BUY_X_GET_Y
FREE_ITEM
BUNDLE_PRICE
FREE_DELIVERY
```

Coupon actions:

Same discount actions but triggered by coupon redemption.

---

# 15. PRICING ENGINE

Create:

```text
PricingEngine
```

It must determine the effective price of a product/variant.

Input:

```text
product
variant
user
commerceMode
location
dateTime
inventoryContext
```

Output:

```text
basePrice
appliedRules
discount
effectivePrice
currency
```

---

# 16. PRICE HIERARCHY

Support:

```text
Base Product Price
        ↓
Variant Price
        ↓
Commerce Mode Price
        ↓
Location Price
        ↓
Scheduled Price
        ↓
Promotional Price
        ↓
Effective Price
```

Do not hardcode this logic inside individual product pages.

Centralize it.

---

# 17. EXAMPLE DYNAMIC PRICE

Product:

```text
Snake Plant
```

Base:

```text
₹399
```

Quick Hazaribagh:

```text
₹449
```

Campaign:

```text
₹419
```

Effective:

```text
₹419
```

The UI must retrieve the calculated price from the server.

---

# 18. PRICE RULE PRIORITY

Each price rule has:

```text
priority
```

Higher priority rules should be evaluated first.

However, priority alone should not create dangerous stacking.

Explicitly define whether a rule:

```text
OVERRIDES
STACKS
STOPS
```

---

# 19. PRICE RULE STRATEGIES

Support:

### SET

```text
price = ₹399
```

### ADD

```text
price += ₹50
```

### SUBTRACT

```text
price -= ₹50
```

### PERCENTAGE

```text
price *= 0.90
```

For MVP, prioritize:

```text
SET
PERCENTAGE
FLAT ADJUSTMENT
```

---

# 20. DYNAMIC DELIVERY FEE ENGINE

Create:

```text
DeliveryFeeEngine
```

Input:

```text
cart
user
location
commerceMode
fulfilment
products
weight
distance
dateTime
```

Output:

```text
baseDeliveryFee
appliedRules
discount
finalDeliveryFee
freeDelivery
reason
```

---

# 21. DELIVERY FEE FACTORS

Support rules based on:

* Cart subtotal
* Product
* Variant
* Category
* Collection
* Weight
* Quantity
* Commerce mode
* City
* Region
* Pincode
* Service zone
* Distance
* Fulfilment centre
* Customer segment
* Time/date
* Promotion

---

# 22. FREE DELIVERY THRESHOLD

Example:

```text
Cart < ₹499
→ ₹49

Cart >= ₹499
→ FREE
```

This must be configurable.

---

# 23. LOCATION-SPECIFIC FREE DELIVERY

Example:

```text
Hazaribagh:
₹299 → FREE

Ranchi:
₹499 → FREE
```

Same engine, different rule.

---

# 24. CATEGORY DELIVERY FEE

Example:

```text
Large Planter
→ ₹99 delivery
```

because of special handling.

Another category:

```text
Small Plant
→ normal delivery
```

---

# 25. PRODUCT DELIVERY FEE

Example:

```text
SKU ABC
→ ₹149 special delivery
```

This can override normal delivery rules if configured.

---

# 26. DISTANCE-BASED DELIVERY

For Quick:

```text
0–3 km
₹0

3–5 km
₹20

5–8 km
₹40
```

Do not hardcode these values.

They must be admin-configurable.

---

# 27. QUICK DELIVERY SURCHARGE

Optional:

```text
Peak demand
+
high order volume
+
limited riders
=
delivery surcharge
```

This should initially be rule-based, not automatically fluctuating every few minutes.

---

# 28. DELIVERY RULE EXAMPLE

```text
WHEN

Mode = QUICK

AND

Zone = HAZARIBAGH_A

AND

Cart subtotal >= ₹299

THEN

Delivery Fee = ₹0
```

---

# 29. DELIVERY RULE PRIORITY

Recommended specificity:

```text
Product/Variant
↓
Category
↓
Fulfilment Centre
↓
Service Zone
↓
Pincode
↓
City
↓
Region
↓
Global
```

But free-delivery thresholds and explicit overrides must be evaluated according to the rule strategy.

Do not implement ambiguous precedence.

---

# 30. PROMOTION ENGINE

Create:

```text
PromotionEngine
```

Promotions are automatic offers.

The customer does NOT necessarily enter a code.

Examples:

```text
10% OFF
Free Delivery
Buy 2 Get 1
₹100 OFF
```

---

# 31. PROMOTION TYPES

Support:

```text
PERCENTAGE
FLAT
FREE_DELIVERY
BUY_X_GET_Y
BUNDLE_PRICE
FIXED_PRICE
FREE_ITEM
```

---

# 32. PROMOTION TARGETING

Promotions can target:

* Product
* Variant
* Category
* Collection
* Brand
* Commerce mode
* City
* Region
* Pincode
* Service zone
* Customer segment
* New users
* Existing users
* First order
* Cart value
* Quantity
* Date
* Time

---

# 33. QUICK PROMOTIONS

Quick should support highly targeted promotions.

Example:

```text
Quick
+
Hazaribagh
+
Plant Care
+
₹399 cart
=
15% OFF
```

Another:

```text
Quick
+
Zone A
+
Today 6 PM–9 PM
+
Pots
=
₹50 OFF
```

---

# 34. LOCAL FLASH OFFER

Support:

```text
Start
End
Eligible zone
Eligible products
Stock limit
Usage limit
Customer limit
```

Example:

```text
⚡ QUICK FLASH

Snake Plant
₹399 → ₹299

Valid:
6 PM–9 PM

Zone:
Hazaribagh A

Stock:
20
```

---

# 35. OFFER VISIBILITY

Promotions should support:

```text
VISIBLE
HIDDEN
AUTO_APPLIED
COUPON_REQUIRED
```

This lets the frontend know whether to display:

```text
"15% OFF"
```

or:

```text
"Use code GREEN50"
```

---

# 36. COUPON ENGINE

Create:

```text
CouponEngine
```

A coupon is an explicit user-triggered promotion.

Example:

```text
GREEN50
```

The engine must validate the coupon against:

* User
* Cart
* Products
* Categories
* Location
* Commerce mode
* Date
* Usage
* Minimum order
* Customer segment
* Other promotion conflicts

---

# 37. COUPON TYPES

Support:

```text
PERCENTAGE
FLAT
FREE_DELIVERY
BUY_X_GET_Y
```

---

# 38. COUPON CONDITIONS

Examples:

```text
Minimum cart:
₹499

Maximum discount:
₹150

Mode:
QUICK

Zone:
Hazaribagh A

Category:
Plant Care
```

---

# 39. USER-SPECIFIC COUPONS

Support:

```text
USER
USER_SEGMENT
NEW_USER
FIRST_ORDER
REPEAT_CUSTOMER
VIP
```

Example:

```text
WELCOME100

Only:
New customers

Minimum:
₹499

Discount:
₹100
```

---

# 40. COUPON USAGE LIMITS

Support:

```text
Global usage limit
Per-user usage limit
Daily usage limit
```

Example:

```text
Total:
10,000

Per user:
1
```

---

# 41. COUPON CODE RULES

Coupon codes should:

* Be case-insensitive if configured
* Be normalized
* Have unique constraints
* Support expiration
* Support activation
* Support suspension
* Never expose internal IDs

Example:

```text
GREEN50
green50
Green50
```

can optionally resolve to the same normalized code.

---

# 42. COUPON STACKING

Coupons must have explicit stacking rules.

Possible:

```text
ALLOW
DENY
ONLY_WITH_SPECIFIC_PROMOTIONS
```

Default:

```text
One coupon per order
```

unless explicitly configured otherwise.

---

# 43. AUTOMATIC OFFER + COUPON

Example:

```text
Automatic:
10% OFF

Coupon:
GREEN50
```

The engine must determine:

* Can both apply?
* Which applies first?
* Maximum discount?
* Is one invalidated?
* Is free delivery still applicable?

Never let the frontend decide this.

---

# 44. DISCOUNT ORDER

Define a deterministic calculation sequence.

Recommended initial order:

```text
1. Base price
2. Price rules
3. Product/variant promotions
4. Cart-level promotions
5. Coupon
6. Delivery fee
7. Free-delivery promotion
8. Tax
9. Final total
```

This sequence should be centralized and documented.

Do not duplicate it in multiple API endpoints.

---

# 45. DISCOUNT CAPS

Support:

```text
maximumDiscount
```

Example:

```text
20% OFF
Maximum ₹200
```

Actual:

```text
Cart = ₹2,000
20% = ₹400

Final discount = ₹200
```

---

# 46. MINIMUM CART VALUE

Support:

```text
minimumSubtotal
```

Do not confuse:

```text
cart subtotal
```

with:

```text
final payable
```

Define exactly which value each rule evaluates.

---

# 47. DISCOUNTABLE ITEMS

Promotions should support:

```text
ALL_ITEMS
ELIGIBLE_ITEMS_ONLY
CATEGORY_ITEMS
PRODUCT_ITEMS
```

Example:

```text
10% off Plant Care
```

should not discount a planter in the same cart.

---

# 48. EXCLUDED PRODUCTS

Support exclusions.

Example:

```text
10% OFF SITEWIDE

Exclude:
Rare Plants
Large Planters
Already discounted products
```

---

# 49. SALE PRICE + PROMOTION

Explicitly support:

```text
Regular price
Sale price
Promotion
Coupon
```

but prevent accidental double discounting.

For example:

```text
₹500
Sale ₹450
+
20% coupon
```

should only be allowed if the promotion rules explicitly permit it.

---

# 50. RULE CONFLICT RESOLUTION

Every rule should specify a strategy:

```text
OVERRIDE
STACK
EXCLUDE
STOP
```

Example:

```text
Product promotion:
20% OFF
```

can be configured to:

```text
STOP further product promotions
```

---

# 51. RULE PRIORITY

Use numeric priority:

```text
100
90
80
50
10
```

Higher number = higher priority.

But priority is only one part of conflict resolution.

Specificity and stacking rules must also be respected.

---

# 52. RULE SPECIFICITY

A generic rule:

```text
All products
```

should normally be less specific than:

```text
Specific product
```

Suggested specificity hierarchy:

```text
Variant
Product
Collection
Category
Brand
Service Zone
Pincode
City
Region
Global
```

Do not blindly use specificity to override explicit admin priority; define the final precedence algorithm centrally.

---

# 53. FINAL RULE EVALUATION MODEL

Implement a deterministic evaluation pipeline:

```text
Load candidate rules
        ↓
Filter inactive rules
        ↓
Filter scheduled rules
        ↓
Filter commerce mode
        ↓
Filter location
        ↓
Filter customer eligibility
        ↓
Evaluate conditions
        ↓
Sort by priority/specificity
        ↓
Resolve conflicts
        ↓
Apply actions
        ↓
Apply stacking rules
        ↓
Generate calculation result
```

---

# 54. RULE EXPLANATION

The engine should return not just the final number.

It should return an explanation.

Example:

```json
{
  "finalDeliveryFee": 0,
  "freeDelivery": true,
  "appliedRules": [
    {
      "rule": "HAZARIBAGH_QUICK_FREE_299",
      "reason": "Quick order above ₹299"
    }
  ]
}
```

For admin/debugging this is extremely valuable.

---

# 55. CHECKOUT CALCULATION ENGINE

Create one central function/service:

```text
calculateCheckout()
```

Input:

```text
user
cart
location
commerceMode
```

Output:

```text
items
itemPrices
productDiscounts
automaticPromotions
coupon
deliveryFee
deliveryDiscount
tax
grandTotal
fulfilments
estimatedDelivery
appliedRules
```

---

# 56. CHECKOUT MUST REVALIDATE EVERYTHING

At checkout:

```text
Product price
✓

Inventory
✓

Location
✓

Delivery eligibility
✓

Coupon
✓

Promotion
✓

Delivery fee
✓

Tax
✓
```

Everything must be recalculated server-side.

---

# 57. CART VS CHECKOUT

Cart calculations can be slightly optimistic for UX.

Checkout must be authoritative.

Example:

```text
Cart:
₹399

Checkout:
₹419
```

if a campaign expired between cart and checkout.

The UI should explain the change clearly.

---

# 58. PRICE LOCKING

Once payment/order creation begins, create a server-side snapshot of:

* Product price
* Discount
* Coupon
* Delivery fee
* Tax
* Total
* Applied rules

The order should not depend on future rule changes.

---

# 59. ORDER PRICE SNAPSHOT

Store:

```text
Base Price
Final Unit Price
Quantity
Discount
Coupon Discount
Promotion Discount
Delivery Fee
Delivery Discount
Tax
Final Total
```

Also store applied rule IDs/references where useful.

This gives a historical audit trail.

---

# 60. RULE VERSIONING

Do not modify historical calculations retroactively.

When a rule is edited, preserve:

```text
version
```

or an immutable audit history.

Old orders must continue showing the price/discount that was actually applied.

---

# 61. ADMIN RULE BUILDER

Build an admin UI for creating rules.

Flow:

```text
Create Rule
 ↓
Select Type
 ↓
Define Conditions
 ↓
Define Action
 ↓
Select Scope
 ↓
Set Schedule
 ↓
Set Priority
 ↓
Set Usage
 ↓
Set Stacking
 ↓
Preview
 ↓
Test
 ↓
Save Draft
 ↓
Publish
```

---

# 62. RULE BUILDER UI

Example:

```text
RULE NAME

Quick Plant Care Offer


WHEN

Commerce Mode
[ Quick ]

AND

Service Zone
[ Hazaribagh A ]

AND

Category
[ Plant Care ]

AND

Cart Value
[ >= ₹399 ]


THEN

Discount
[ 15% ]

Maximum
[ ₹150 ]


Priority
[ 80 ]


Schedule
[ Sep 5 – Sep 30 ]


[ Save Draft ] [ Publish ]
```

---

# 63. VISUAL CONDITION BUILDER

Use shadcn components.

Possible:

```text
[IF] [Commerce Mode] [is] [Quick]

[AND] [Service Zone] [is] [Hazaribagh A]

[AND] [Cart Subtotal] [>=] [₹399]

[THEN] [Discount] [15%]
```

Allow:

```text
AND
OR
```

groups.

---

# 64. RULE TEST / SIMULATOR

This is a **must-have admin feature** for this system.

Admin should be able to simulate:

```text
User:
Test User

Mode:
Quick

Location:
Hazaribagh

Pincode:
825301

Cart:
₹699

Products:
Snake Plant
Fertilizer
```

Then click:

```text
[Run Simulation]
```

and see:

```text
Product price:
₹449

Promotion:
₹50 OFF

Coupon:
GREEN50 → Valid

Delivery:
FREE

Final:
₹...
```

Also show:

```text
Applied rules
Rejected rules
Reason rejected
```

---

# 65. RULE DEBUGGING

Admin needs to know why a rule didn't apply.

Example:

```text
GREEN50

Rejected

Reason:
Minimum cart ₹999
Current cart ₹699
```

Another:

```text
QUICK20

Rejected

Reason:
User is outside eligible service zone
```

This will dramatically reduce operational headaches.

---

# 66. RULE PREVIEW

Before publishing:

```text
Rule Preview

Current configuration affects:

✓ 132 products
✓ Quick
✓ Hazaribagh
✓ ₹399+ carts

Estimated eligible customers:
1,240
```

If exact analytics are unavailable, show what can safely be calculated.

---

# 67. RULE AUDIT LOG

Record:

```text
Created by
Updated by
Published by
Paused by
Deleted/archived by
Timestamp
Old configuration
New configuration
```

---

# 68. BULK OPERATIONS

Admin should be able to:

* Activate rules
* Pause rules
* Archive rules
* Change priority
* Change end date
* Duplicate rules

Bulk actions must be permission-controlled.

---

# 69. DUPLICATE RULE

Admin should be able to:

```text
Duplicate
```

existing promotion and change:

```text
Zone
Date
Category
Discount
```

This is especially useful for Quick local campaigns.

---

# 70. PROMOTION DASHBOARD

Admin should see:

```text
Active Promotions

Quick Hazaribagh
Plant Care 15% OFF
Ends Sep 30

Standard
₹100 OFF ₹999+
Ends Sep 15

Free Delivery
Quick ₹299+
Active
```

---

# 71. COUPON DASHBOARD

Show:

```text
Code
Type
Mode
Eligibility
Usage
Start
End
Status
```

Example:

```text
GREEN50
₹50 OFF
Quick
1,203 / 5,000
Active
```

---

# 72. DELIVERY RULE DASHBOARD

Show:

```text
Rule
Zone
Threshold
Fee
Priority
Status
```

---

# 73. PRICE RULE DASHBOARD

Show:

```text
Product
Current effective price
Base price
Active rule
Mode
Location
Schedule
```

---

# 74. RULE SEARCH

Admin must be able to search:

* Rule name
* Product
* Category
* Coupon
* Zone
* Mode
* Status

---

# 75. RULE FILTERS

Support:

```text
Type
Status
Commerce Mode
Location
Category
Date
Created By
```

---

# 76. DYNAMIC OFFER BADGES

The frontend should receive structured promotion information.

Example:

```json
{
  "label": "15% OFF",
  "type": "PERCENTAGE",
  "discount": 15
}
```

The UI can then display:

```text
15% OFF
```

without implementing business logic itself.

---

# 77. PRODUCT CARD PRICING

Product card should receive:

```text
basePrice
effectivePrice
discount
promotionBadge
```

Example:

```text
₹449
₹399

15% OFF
```

---

# 78. DELIVERY DISPLAY

Customer should see:

```text
FREE delivery
```

or:

```text
Delivery ₹49
```

with optional explanation:

```text
Add ₹72 more for free delivery
```

This should come from the delivery engine.

---

# 79. FREE DELIVERY PROGRESS

If:

```text
Free delivery threshold = ₹499
Current cart = ₹427
```

show:

```text
Add ₹72 more for FREE delivery
```

Do not hardcode this calculation in frontend components.

---

# 80. COUPON UI

Coupon section should show:

```text
Apply Coupon

[ Enter coupon ]

Available Coupons
─────────────────
₹50 OFF
On Quick orders above ₹399

[Apply]
```

Only display coupons eligible for the current context when possible.

---

# 81. AVAILABLE COUPONS API

Create an endpoint/service conceptually:

```text
getEligibleCoupons()
```

Inputs:

```text
user
cart
location
mode
```

Return:

```text
eligible
ineligible
reason
```

Do not expose sensitive internal rule logic unnecessarily.

---

# 82. CART PRICE BREAKDOWN

Example:

```text
Subtotal                 ₹699
Product Discount         -₹50
Coupon                   -₹50
Delivery                  ₹0
────────────────────────────
Total                    ₹599
```

The breakdown must correspond exactly to the server calculation.

---

# 83. QUICK-SPECIFIC OFFER EXPERIENCE

Quick can have stronger merchandising:

```text
⚡ Quick Deals

Plant Care
15% OFF

Pots
₹50 OFF

Under ₹299
```

These are dynamically driven by the promotion engine.

---

# 84. REGION-SPECIFIC CAMPAIGNS

Example:

```text
Campaign:
Hazaribagh Green Week

Location:
Hazaribagh

Mode:
Quick

Categories:
Plants + Plant Care

Date:
Sep 10–Sep 17

Offer:
10% OFF
```

The same campaign engine should work for future cities.

---

# 85. CITY EXPANSION

Never hardcode:

```text
if city === "Hazaribagh"
```

Instead:

```text
Location
→ Region/City/Zone
→ Rule evaluation
```

This is required for future expansion.

---

# 86. MULTI-CITY EXAMPLE

```text
Hazaribagh:
Quick ₹299+

Ranchi:
Quick ₹399+

Jamshedpur:
Quick ₹499+
```

All controlled through configuration.

---

# 87. TIME-BASED RULES

Support:

```text
Morning
Afternoon
Evening
Night
```

and exact time windows.

Example:

```text
Quick
6 PM–9 PM
Plant Care
₹50 OFF
```

---

# 88. DAY-BASED RULES

Support:

```text
Monday
Tuesday
...
Sunday
```

Example:

```text
Every Sunday
10 AM–2 PM
Pots
10% OFF
```

---

# 89. SEASONAL RULES

Support campaigns such as:

```text
Monsoon Gardening
Summer Plant Care
Diwali Gifting
Republic Day
Valentine's
```

but all should use the same engine.

---

# 90. CUSTOMER SEGMENTS

Rules should eventually support:

```text
NEW_USER
FIRST_ORDER
REPEAT_CUSTOMER
HIGH_VALUE
INACTIVE
QUICK_CUSTOMER
STANDARD_CUSTOMER
VIP
```

Segments should be represented as reusable entities.

---

# 91. SEGMENT RULE EXAMPLE

```text
IF

Customer Segment = QUICK_REPEAT

AND

Cart >= ₹499

THEN

₹75 OFF
```

---

# 92. PAYMENT-METHOD PROMOTIONS

Allow optional rules:

```text
Payment Method = UPI
→ ₹50 OFF
```

But integrate carefully with Razorpay payment methods.

The promotion should be validated before creating the final payment amount.

---

# 93. COUPON RESERVATION / RACE CONDITIONS

Handle concurrent coupon usage.

Example:

```text
Coupon limit = 100

Two hundred customers
attempt simultaneously
```

The database must enforce usage limits transactionally.

Do not rely on:

```text
SELECT count()
then INSERT
```

without proper transaction/locking strategy.

---

# 94. INVENTORY + PROMOTION

Optional future condition:

```text
Stock > 20
→ promotion active
```

or:

```text
Low stock
→ disable promotion
```

Keep the engine extensible for this.

---

# 95. DYNAMIC PRICE + INVENTORY

Do not initially implement uncontrolled algorithmic dynamic pricing.

Initial dynamic pricing means:

```text
Admin-configured deterministic rules
```

Examples:

* Location
* Mode
* Schedule
* Campaign
* Customer segment

Future algorithmic pricing can be added separately.

---

# 96. API/SERVICE BOUNDARY

Create centralized services conceptually:

```text
PricingService
DeliveryFeeService
PromotionService
CouponService
EligibilityService
RuleEngine
CheckoutCalculationService
```

All should use shared rule infrastructure.

---

# 97. DO NOT DUPLICATE LOGIC

Do not write:

```text
calculateDiscount()
```

inside:

* Product page
* Cart
* Checkout
* Order API
* Admin

There should be one authoritative implementation.

---

# 98. SERVER-SIDE API EXAMPLES

Conceptually:

```text
POST /api/commerce/calculate-price
POST /api/commerce/calculate-delivery
POST /api/commerce/calculate-cart
POST /api/commerce/apply-coupon
GET  /api/commerce/eligible-coupons
```

Admin:

```text
GET    /api/admin/rules
POST   /api/admin/rules
GET    /api/admin/rules/:id
PATCH  /api/admin/rules/:id
POST   /api/admin/rules/:id/publish
POST   /api/admin/rules/:id/pause
POST   /api/admin/rules/simulate
```

Use the actual Next.js route architecture appropriate to the project.

---

# 99. DATABASE DESIGN

Use Prisma/PostgreSQL.

At minimum conceptually support entities such as:

```text
CommerceRule
RuleCondition
RuleAction
RuleScope
RuleSchedule
RuleVersion
Promotion
Coupon
CouponRedemption
CustomerSegment
DeliveryRule
PriceRule
RuleAuditLog
```

Do not blindly copy these names if the existing schema has better abstractions.

The important requirement is that the schema supports the full rule engine.

---

# 100. RULE JSON STRUCTURE

Conditions/actions may be represented as structured JSON where appropriate.

Example:

```json
{
  "conditions": {
    "operator": "AND",
    "rules": [
      {
        "field": "commerceMode",
        "operator": "EQUALS",
        "value": "QUICK"
      },
      {
        "field": "cart.subtotal",
        "operator": "GREATER_THAN_OR_EQUAL",
        "value": 399
      }
    ]
  },
  "action": {
    "type": "PERCENT_DISCOUNT",
    "value": 15,
    "maximumDiscount": 150
  }
}
```

However, preserve relational structures for data that needs:

* querying
* indexing
* reporting
* referential integrity

Do not put the entire commerce database into arbitrary JSON.

---

# 101. RULE VALIDATION

Before a rule can be published:

Validate:

* Conditions
* Action
* Scope
* Date
* Priority
* Required fields
* Discount limits
* Minimum values
* Maximum discount
* Conflicting configuration
* Coupon uniqueness
* Permission

---

# 102. DANGEROUS RULE PROTECTION

Prevent rules such as:

```text
100% discount
```

unless explicitly allowed.

Prevent:

```text
negative price
negative delivery fee
```

Prevent:

```text
discount > subtotal
```

unless the rule explicitly supports a free item/gift mechanism.

---

# 103. FINANCIAL SAFETY

Every calculation should use proper monetary handling.

Do NOT use floating-point arithmetic for money.

Use:

```text
integer smallest currency unit
```

or an appropriate decimal type.

For INR:

```text
₹499
```

should be represented safely without floating-point errors.

---

# 104. ROUNDING

Define one rounding strategy.

For example:

```text
₹999 × 15% = ₹149.85
```

Decide whether:

```text
₹149
```

or:

```text
₹150
```

is used.

Do not allow different services to round differently.

Centralize monetary rounding.

---

# 105. TAX INTERACTION

The engine must clearly define whether discounts apply:

```text
before tax
```

or:

```text
after tax
```

Do not leave this ambiguous.

The final tax calculation must use the intended taxable amount.

---

# 106. AUDITABILITY

Every order should be explainable.

Given an order six months later, an admin should be able to understand:

```text
Why was this product ₹399?

Why was delivery free?

Why did GREEN50 apply?

Why did another coupon not apply?

Which promotion was active?
```

Store sufficient rule references/snapshots.

---

# 107. PERFORMANCE

Do not query every rule individually for every product.

Implement:

* Indexing
* Candidate filtering
* Rule caching where safe
* Location-aware caching
* Active-rule filtering
* Efficient joins
* Precomputed eligibility where useful

Be careful with caching dynamic prices.

Cache keys must account for relevant context.

---

# 108. CACHE INVALIDATION

When an admin changes:

```text
Price Rule
Promotion
Coupon
Delivery Rule
```

invalidate relevant cached calculations.

Do not serve stale pricing indefinitely.

---

# 109. IDEMPOTENCY

Critical operations should support idempotency where appropriate:

* Coupon redemption
* Order calculation where needed
* Payment/order creation
* Promotion usage recording

This prevents duplicate discounts or redemptions.

---

# 110. TESTING

Write comprehensive tests.

### Unit tests

* Rule condition evaluation
* Price calculation
* Delivery calculation
* Coupon validation
* Promotion stacking
* Priority
* Specificity
* Rounding

### Integration tests

* Cart calculation
* Checkout
* Coupon redemption
* Order creation
* Payment amount

### Scenario tests

Test:

```text
Quick + Hazaribagh + ₹299
Quick + Ranchi + ₹299
Standard + ₹499
Coupon + promotion
Expired coupon
Used coupon
New user coupon
Category promotion
Product exclusion
Free delivery threshold
Special delivery product
```

---

# 111. MUST TEST EDGE CASES

Test:

```text
Cart = ₹0
Cart exactly at threshold
Cart ₹0.01 below threshold
Cart ₹0.01 above threshold

Coupon expires during checkout

Promotion expires during checkout

Product price changes during checkout

Inventory becomes unavailable

User changes address

User switches Standard → Quick

Quick zone becomes unavailable

Coupon usage limit reached
```

---

# 112. ADMIN PERMISSIONS

Use the existing role/permission system.

Example permissions:

```text
pricing:read
pricing:create
pricing:update
pricing:publish

promotion:read
promotion:create
promotion:update
promotion:publish

coupon:read
coupon:create
coupon:update
coupon:delete

delivery_rule:read
delivery_rule:create
delivery_rule:update

rule:simulate
rule:audit
```

Only authorized admins can publish financial rules.

---

# 113. TWO-PERSON APPROVAL — FUTURE

For high-risk financial rules, architecture should allow:

```text
Created
 ↓
Pending Approval
 ↓
Approved
 ↓
Published
```

This can be added later.

---

# 114. ADMIN UX PRINCIPLE

The rule builder should be powerful but understandable.

Do not expose raw JSON as the primary interface.

Use:

* Selects
* Inputs
* Condition builders
* Rule groups
* Toggles
* Date/time pickers
* Product/category selectors
* Location selectors
* Preview
* Simulation

Advanced users may optionally inspect structured rule data.

---

# 115. CUSTOMER UX PRINCIPLE

Customers should NOT know about the rule engine.

They should simply see:

```text
₹50 OFF
FREE DELIVERY
15% OFF
```

The complexity remains behind the scenes.

---

# 116. QUICK UX

Quick should surface local promotions aggressively but clearly:

```text
⚡ Quick Deal

15% OFF Plant Care
```

or:

```text
Add ₹72 more
for FREE delivery
```

The information must always be truthful to the current cart/location.

---

# 117. STANDARD UX

Standard can prioritize:

* Sale price
* Bundles
* Category offers
* Coupon savings
* Free shipping threshold

The visual treatment can be less aggressive than Quick.

---

# 118. NO HARDCODED BUSINESS RULES

Never write:

```ts
if (cartTotal > 499) {
  delivery = 0;
}
```

inside a random component or API route.

Instead:

```ts
const result = await commerceEngine.calculateDelivery(...)
```

The business rule belongs in configuration.

---

# 119. NO LOCATION HARDCODING

Never write:

```ts
if (city === "Hazaribagh") {
   ...
}
```

Use:

```text
Service Zone
Region
Pincode
Location rule
```

---

# 120. NO MODE HARDCODING

Avoid scattered:

```ts
if (mode === "QUICK") ...
```

Business differences should be represented through:

```text
Offer
Fulfilment
Rule
Configuration
```

Use mode branching only where the actual UX/operational behaviour genuinely differs.

---

# 121. FINAL CHECKOUT PIPELINE

The authoritative calculation should be:

```text
Customer
 ↓
Resolve Location
 ↓
Resolve Commerce Mode
 ↓
Resolve Cart
 ↓
Resolve Products
 ↓
Resolve Offers
 ↓
Resolve Inventory
 ↓
Calculate Product Prices
 ↓
Apply Product Promotions
 ↓
Apply Cart Promotions
 ↓
Validate Coupon
 ↓
Calculate Delivery
 ↓
Apply Free Delivery
 ↓
Calculate Tax
 ↓
Calculate Final Total
 ↓
Return Calculation Snapshot
 ↓
Create Razorpay Order
 ↓
Payment
 ↓
Verify Payment
 ↓
Create/Confirm Order
```

---

# 122. FINAL SYSTEM OUTPUT

The checkout engine should return a structured result similar to:

```json
{
  "currency": "INR",
  "subtotal": 699,
  "productDiscount": 50,
  "promotionDiscount": 50,
  "couponDiscount": 50,
  "deliveryFee": 0,
  "deliveryDiscount": 29,
  "tax": 0,
  "grandTotal": 549,

  "freeDelivery": true,

  "appliedRules": [
    {
      "type": "PROMOTION",
      "name": "Quick Plant Care Offer"
    },
    {
      "type": "COUPON",
      "name": "GREEN50"
    },
    {
      "type": "DELIVERY",
      "name": "Hazaribagh Free Delivery 299"
    }
  ]
}
```

The exact fields should follow the actual project's schema.

---

# 123. DEFINITION OF DONE

The feature is complete only when:

### Dynamic Pricing

* Product prices can change through admin rules
* Standard and Quick can have different prices
* Location-specific prices work
* Scheduled prices work
* Price conflicts are deterministic

### Dynamic Delivery

* Delivery fee depends on cart
* Location rules work
* Pincode/zone rules work
* Product/category rules work
* Free delivery thresholds work
* Distance-based rules can work
* Quick and Standard can have different rules

### Dynamic Promotions

* Automatic offers work
* Product/category/collection offers work
* Region/zone targeting works
* Customer targeting works
* Scheduled offers work
* Flash offers work
* Stacking works deterministically

### Dynamic Coupons

* Coupon codes work
* Eligibility works
* Usage limits work
* User limits work
* Region targeting works
* Quick/Standard targeting works
* Product/category targeting works
* Expiration works
* Coupon stacking works

### Admin

* Create
* Edit
* Duplicate
* Schedule
* Publish
* Pause
* Archive
* Simulate
* Audit
* Search
* Filter

### Security

* Server-side calculation
* Server-side authorization
* Transaction-safe usage limits
* No client-side financial trust
* Full auditability

---

# 124. FINAL ARCHITECTURE

The finished system should conceptually look like:

```
                PEACE NURSERY
                      │
                COMMERCE ENGINE
                      │
            ┌─────────┴─────────┐
            │                   │
         STANDARD             QUICK
            │                   │
            └─────────┬─────────┘
                      │
              CONTEXT RESOLUTION
                      │
      ┌───────────────┼────────────────┐
      │               │                │
    USER           LOCATION          CART
      │               │                │
      └───────────────┼────────────────┘
                      │
                RULE ENGINE
                      │
   ┌──────────────────┼──────────────────┐
   │                  │                  │
PRICING            PROMOTION          DELIVERY
   │                  │                  │
   └──────────────────┼──────────────────┘
                      │
                   COUPON
                      │
                ELIGIBILITY
                      │
                CHECKOUT TOTAL
                      │
                   RAZORPAY
                      │
                    ORDER
```

The key principle is:

> **Business rules must be configuration, not hardcoded application logic.**

Build the engine so that Peace Nursery can launch with simple rules today and later support highly targeted local Quick Commerce campaigns without rewriting the commerce architecture.

Do not over-engineer AI-driven dynamic pricing or autonomous promotions at this stage.

First build a deterministic, explainable, admin-controlled rules engine.
