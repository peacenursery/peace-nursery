# PEACE NURSERY

# MASTER FEATURE & FUNCTIONAL REQUIREMENTS DOCUMENT

**Version:** 1.0
**Platform:** Next.js + shadcn/ui + Prisma + Firebase + NextAuth/Google + Google Maps + Razorpay
**Commerce Modes:**

- 🌿 Peace Nursery — Standard Commerce
- ⚡ Peace Quick — Quick Commerce

---

# 1. SYSTEM OVERVIEW

```text
                         PEACE NURSERY
                              │
               ┌──────────────┴──────────────┐
               │                             │
        🌿 STANDARD                       ⚡ QUICK
        COMMERCE                          COMMERCE
               │                             │
       Multi-day delivery             Local fast delivery
       Wider catalogue                Location catalogue
       Shipping                        Local inventory
       Scheduled delivery              ETA
               │                             │
               └──────────────┬──────────────┘
                              │
                       SHARED PLATFORM
                              │
 ┌──────────┬──────────┬──────┴──────┬──────────┬──────────┐
 │          │          │             │          │          │
Users    Catalogue   Cart/Order   Payment   Support   Analytics
 │          │          │             │          │          │
Auth      Products   Fulfilment    Razorpay  Firebase   Admin
Profile   Categories  Shipment                Chat
Address   Offers      Delivery                Notifications
```

---

# 2. TECHNOLOGY RESPONSIBILITIES

We should explicitly decide what each technology is responsible for.

| Technology       | Responsibility                             |
| ---------------- | ------------------------------------------ |
| Next.js          | Customer website + Admin + server/API      |
| shadcn/ui        | UI component system                        |
| Prisma           | Primary application database ORM           |
| PostgreSQL       | Primary relational database                |
| NextAuth/Auth.js | Authentication/session layer               |
| Google OAuth     | Google sign-in                             |
| Firebase         | Realtime chat + realtime notifications     |
| Google Maps      | Maps, geocoding, distance/location         |
| Razorpay         | Payment processing                         |
| Email provider   | Transactional email                        |
| Storage          | Product images/media                       |
| Background jobs  | Notifications, inventory, fulfilment tasks |

### Important architectural rule

**Firebase should not become the primary database for commerce.**

Commerce-critical data belongs in PostgreSQL/Prisma:

- Products
- Prices
- Inventory
- Orders
- Payments
- Coupons
- Users
- Addresses
- Fulfilment
- Delivery
- Permissions

Firebase is ideal for realtime communication:

- Chat
- Presence
- Typing indicators
- Live notification delivery
- Realtime operational updates where appropriate

---

# 3. USER MANAGEMENT

## 3.1 User

Every customer has one account across both modes.

```text
User
├── Profile
├── Addresses
├── Orders
├── Wishlist
├── Reviews
├── Payments
├── Notifications
├── Support conversations
├── Coupons
└── Loyalty
```

---

## 3.2 Authentication

### MVP

- Google login
- Email login
- Mobile/OTP if required
- Logout
- Session management
- Account verification
- Password recovery where password auth is enabled

### Google

Use:

```text
NextAuth/Auth.js
        ↓
Google OAuth
        ↓
User
        ↓
Session
```

Do not build custom Google authentication.

---

# 4. ROLE & PERMISSION SYSTEM

This should be built from the beginning.

Do **not** simply create:

```text
isAdmin = true
```

Instead:

```text
User
 ↓
Role
 ↓
Permissions
```

---

## 4.1 Roles

Initial roles:

```text
SUPER_ADMIN
ADMIN
CATALOGUE_MANAGER
INVENTORY_MANAGER
ORDER_MANAGER
QUICK_OPERATIONS
DELIVERY_MANAGER
CUSTOMER_SUPPORT
MARKETING_MANAGER
CONTENT_MANAGER
FINANCE_MANAGER
SERVICE_MANAGER
ANALYST
```

---

## 4.2 Permissions

Permissions should be granular.

Examples:

```text
product:create
product:read
product:update
product:delete
product:publish

inventory:read
inventory:update
inventory:adjust
inventory:transfer

order:read
order:update
order:cancel
order:refund

coupon:create
coupon:update
coupon:delete

user:read
user:update
user:suspend

quick:zone:create
quick:zone:update
quick:inventory:update

support:read
support:reply

analytics:read
```

---

## 4.3 Permission architecture

```text
User
 │
 └── UserRole
       │
       └── Role
             │
             └── RolePermission
                    │
                    └── Permission
```

Potential future:

```text
Role
+
Resource
+
Action
+
Scope
```

Example:

```text
QUICK_OPERATIONS

Can:
quick orders → read/update

Cannot:
product pricing → update
```

---

# 5. ADMIN AUTHORIZATION

Every admin request must be authorized server-side.

Never rely only on:

```text
if (user.role === "ADMIN")
```

inside the frontend.

Frontend permission checks are for UX.

Backend permission checks are for security.

---

# 6. LOCATION SYSTEM

This is one of the most important modules.

## Location sources

User can provide:

1. GPS
2. Google Maps
3. Pincode
4. Search
5. Saved address
6. Map pin

---

# 7. ADDRESS MODEL

Address should contain:

```text
Address
├── User
├── Label
├── Name
├── Phone
├── Address Line 1
├── Address Line 2
├── Landmark
├── City
├── State
├── Country
├── Pincode
├── Latitude
├── Longitude
├── Google Place ID
└── Default
```

---

# 8. LOCATION RESOLUTION

Whenever Quick availability needs to be determined:

```text
Address
 ↓
Latitude + Longitude
 ↓
Pincode
 ↓
City/Region
 ↓
Service Zone
 ↓
Fulfilment Centre
 ↓
Inventory
 ↓
Available assortment
 ↓
ETA
```

This should be implemented as a reusable service.

For example conceptually:

```text
resolveCustomerLocation()
resolveServiceZone()
resolveFulfilmentLocation()
resolveQuickAvailability()
calculateETA()
```

---

# 9. PINCODE

Pincode should not simply be stored for display.

It can participate in rules.

Example:

```text
Pincode 825301
    ↓
Hazaribagh Zone A
    ↓
Quick Enabled
```

Potential future:

```text
Pincode
 ↓
Standard Delivery Region
 ↓
Courier availability
 ↓
Shipping charge
 ↓
Expected delivery
```

---

# 10. SERVICE ZONES

Admin can create zones.

```text
Service Zone
├── Name
├── City
├── Region
├── Pincodes
├── Geo boundary
├── Radius
├── Active
├── Operating hours
├── Minimum order
├── Delivery fee rules
├── Free delivery rules
├── Quick availability
└── Fulfilment centre
```

---

# 11. REGION SYSTEM

We should support hierarchical location targeting.

```text
Country
 ↓
State
 ↓
City
 ↓
Region
 ↓
Pincode
 ↓
Service Zone
```

This becomes extremely useful for:

- Coupons
- Pricing
- Delivery
- Promotions
- Product availability
- Quick assortment

---

# 12. DELIVERY FEE ENGINE

This should **not** be a single hardcoded shipping charge.

Create a rules-based delivery pricing engine.

Example:

```text
Delivery Fee
      │
      ├── Location
      ├── Region
      ├── Pincode
      ├── Product
      ├── Category
      ├── Weight
      ├── Cart value
      ├── Commerce mode
      ├── Distance
      └── Promotion
```

---

# 13. STANDARD DELIVERY FEE

Example rules:

```text
Cart < ₹499
→ ₹49 delivery

Cart ₹499+
→ FREE
```

But admin should be able to configure this.

---

# 14. QUICK DELIVERY FEE

Example:

```text
Cart < ₹299
→ ₹29

Cart ₹299+
→ FREE
```

But Quick may additionally depend on:

- Distance
- Zone
- Time
- Demand
- Order volume

---

# 15. DYNAMIC DELIVERY RULE ENGINE

Rules should have priority.

Example:

```text
Rule 1:
Specific product
→ ₹99

Rule 2:
Specific category
→ ₹59

Rule 3:
Pincode
→ ₹39

Rule 4:
Region
→ ₹49

Rule 5:
Cart ≥ ₹499
→ FREE
```

The system needs deterministic precedence.

Recommended:

```text
Product
 ↓
Variant
 ↓
Category
 ↓
Pincode
 ↓
Zone
 ↓
City
 ↓
Region
 ↓
Global default
```

Then free-delivery rules can override based on cart conditions.

We should validate this hierarchy during the next iteration.

---

# 16. DELIVERY FEE CONDITIONS

Rules can have conditions such as:

```text
IF
commerceMode = QUICK
AND
zone = HAZARIBAGH_A
AND
cartTotal >= 299

THEN

deliveryFee = 0
```

Or:

```text
IF
category = LARGE_PLANTER

THEN

deliveryFee = 99
```

---

# 17. PRODUCT-SPECIFIC DELIVERY

Certain products may require special shipping.

Example:

```text
Large Ceramic Planter

Shipping:
₹149
```

Even when:

```text
Cart > ₹499
```

because of special handling.

Admin should decide whether such rules:

- Override free shipping
- Participate in free shipping
- Have separate shipping

---

# 18. FREE DELIVERY

Admin needs configurable:

```text
Free Delivery Threshold
```

Per:

- Standard
- Quick
- City
- Region
- Zone
- Category
- Product

Example:

```text
Hazaribagh Quick
Free above ₹299

Ranchi Quick
Free above ₹399
```

---

# 19. COUPON SYSTEM

Coupons should be rule-driven rather than simple discount codes.

Coupon:

```text
Coupon
├── Code
├── Type
├── Value
├── Conditions
├── Eligibility
├── Usage limits
├── Dates
├── Commerce mode
└── Priority
```

---

# 20. COUPON TYPES

Support:

### Percentage

```text
10% OFF
```

### Flat

```text
₹100 OFF
```

### Free delivery

```text
FREE DELIVERY
```

### Buy X Get Y

```text
Buy 2
Get 1
```

### Category discount

```text
20% off Pots
```

### Product discount

```text
₹100 off Snake Plant
```

### Quick-specific

```text
₹50 off Peace Quick
```

---

# 21. COUPON CONDITIONS

Possible conditions:

- Minimum cart value
- Maximum discount
- Product
- Variant
- Category
- Collection
- Brand
- Commerce mode
- Region
- City
- Pincode
- Service zone
- New users
- Existing users
- First order
- User segment
- Payment method
- Specific dates
- Time window
- Usage count
- Per-user limit

---

# 22. COUPON TARGETING

Example:

```text
Coupon:
QUICK50

Mode:
Peace Quick

Region:
Hazaribagh

Category:
Plant Care

Minimum:
₹299

Discount:
₹50
```

Only qualifying carts can apply it.

---

# 23. DYNAMIC OFFERS

Separate **Coupons** from **Offers**.

Coupon:

> User enters code.

Offer:

> System automatically applies/displays promotion.

Example:

```text
₹100 OFF
on orders above ₹999
```

No code required.

---

# 24. PROMOTION ENGINE

Promotion can target:

```text
Product
Variant
Category
Collection
Brand
User
Segment
Region
Pincode
Service Zone
Commerce Mode
Cart
Payment method
Date/time
```

---

# 25. FLIPKART-MINUTES-STYLE LOCAL PROMOTIONS

For Quick:

```text
Hazaribagh
+
Quick
+
Plant Care
+
Today
=
₹50 OFF
```

Another:

```text
Zone A
+
Fertilizers
+
Order > ₹399
=
15% OFF
```

Admin should be able to create these without deploying code.

---

# 26. PROMOTION PRIORITY

If multiple offers qualify:

```text
Priority 100
↓
Priority 80
↓
Priority 50
↓
Default
```

Need a clear rule for:

- Stackable promotions
- Non-stackable promotions
- Coupon + automatic offer
- Multiple coupons

My recommendation:

**Default: one coupon + compatible automatic promotions.**

Admin explicitly controls stacking.

---

# 27. FLASH OFFERS

Support:

```text
Start time
End time
Stock limit
Usage limit
User limit
```

Example:

```text
⚡ Quick Flash

Snake Plant
₹299 → ₹249

Available:
12
```

---

# 28. DYNAMIC PRICING

We should distinguish:

### Base price

Normal product price.

### Channel price

```text
Standard
Quick
```

### Location price

```text
Hazaribagh
Ranchi
```

### Promotional price

Temporary offer.

---

# 29. PRICE ARCHITECTURE

Conceptually:

```text
Product
 ↓
Variant
 ↓
Offer
 ↓
Commerce Mode
 ↓
Location
 ↓
Price Rules
 ↓
Effective Price
```

Example:

```text
Snake Plant

Base:
₹399

Quick Hazaribagh:
₹449

Quick campaign:
₹419

Effective:
₹419
```

---

# 30. PRICE RULE ENGINE

Conditions could include:

- Product
- Variant
- Category
- Location
- Region
- Commerce mode
- Customer segment
- Date
- Time
- Quantity
- Inventory level
- Campaign

For example:

```text
IF
mode = QUICK
AND
zone = HAZARIBAGH_A
AND
stock > 20

THEN
price = ₹379
```

---

# 31. IMPORTANT PRICING RULE

Do **not** implement arbitrary real-time price fluctuation initially.

Dynamic pricing should initially mean:

> **Rule-based configurable pricing**

not:

> "AI changes price every five minutes."

That would create unnecessary complexity and potentially damage customer trust.

---

# 32. PRODUCT CATALOGUE

The entire catalogue is **dynamic and admin-managed**. Nothing in the product hierarchy is hardcoded in application code.

Product hierarchy:

```text
Product
 ↓
Product Type
 ↓
Category
 ↓
Subcategory
 ↓
Variant
 ↓
SKU
```

### Admin catalogue operations

Admins can:

- Create, edit, publish, unpublish, archive, and delete products
- Duplicate an existing product as a starting point
- Assign or change product type, category, subcategory, and collections
- Add, edit, reorder, and remove variants and SKUs
- Upload and manage product media
- Enable or disable Standard and Quick commerce per product
- Bulk publish, unpublish, archive, and delete products

### Product lifecycle

```text
Draft
 ↓
Published
 ↓
Unpublished / Archived
 ↓
Deleted (soft delete with audit trail)
```

Products should not be permanently removed if they have order history. Use archive or soft delete instead.

---

# 33. PRODUCT TYPES

Product types are **fully dynamic**. Admins create and manage them from the admin panel — they are not fixed enums in code.

### Admin product type operations

Admins can:

- Create a new product type
- Edit name, slug, description, icon, and display order
- Enable or disable a product type
- Delete a product type only when no products are assigned to it

### Example seed types (not hardcoded)

These are suggested defaults for first launch only:

```text
PLANT
POT
GARDENING_SUPPLY
PLANT_CARE
DECOR
GIFT
BUNDLE
SERVICE
```

New types can be added at any time without a code change.

---

# 34. CATEGORIES

Categories are taxonomy and are **fully dynamic**. Admins build and maintain the full category tree from the admin panel.

### Admin category operations

Admins can:

- Create, edit, reorder, enable, disable, and delete categories
- Create nested subcategories to any depth
- Move a category under a different parent
- Assign category images, icons, SEO metadata, and display order
- Bulk assign products to a category
- Delete a category only when it has no child categories and no assigned products

### Example structure (illustrative only)

```text
Plants
├── Indoor Plants
│   ├── Low Light
│   ├── Air Purifying
│   └── Desk Plants
│
├── Outdoor Plants
├── Flowering Plants
├── Succulents
└── Bonsai
```

A product can belong to one primary category and optionally additional categories.

---

# 35. COLLECTIONS

Collections are merchandising groups and are **fully dynamic**. Admins create, edit, and delete collections without code changes.

### Admin collection operations

Admins can:

- Create, edit, publish, unpublish, and delete collections
- Add and remove products from a collection
- Reorder products within a collection
- Set collection image, banner, slug, SEO, and display order
- Schedule collection visibility with start and end dates
- Target collections by commerce mode (Standard, Quick, or both)

### Example collections (illustrative only)

```text
Bedroom Plants
Beginner Picks
Plants Under ₹500
Monsoon Essentials
Desk Setup
Urban Jungle
```

A product can belong to many collections.

---

# 36. QUICK COLLECTIONS

Quick collections are Quick-commerce merchandising groups. They are **fully dynamic and admin-managed**, separate from Standard collections.

### Admin quick collection operations

Admins can:

- Create, edit, publish, unpublish, and delete quick collections
- Add and remove products from a quick collection
- Reorder products within a quick collection
- Scope a quick collection to one or more fulfilment locations or service zones
- Set quick-specific imagery, copy, ranking, and display order
- Schedule quick collection visibility with start and end dates

### Example quick collections (illustrative only)

```text
Need It Now
Plant Rescue
Last-Minute Gifts
Popular Near You
Back in Stock
Under ₹299
```

Quick collections can be location-specific and time-bound.

---

# 37. PRODUCT AVAILABILITY

Availability is **dynamic and computed at runtime** — never a single hardcoded flag.

Never use only:

```text
isAvailable
```

Instead:

```text
Product
 ↓
Offer
 ↓
Fulfilment Location
 ↓
Inventory
 ↓
Availability
```

### Admin availability controls

Admins can:

- Enable or disable a product for Standard and/or Quick per location
- Set availability rules per variant, location, and commerce mode
- Override availability temporarily (e.g. out of season, maintenance)
- View computed availability across all locations from the product editor

Availability should reflect inventory, fulfilment location, commerce mode, and any active overrides.

---

# 38. INVENTORY

Inventory is **dynamic and location-specific**. Admins manage stock per variant per fulfilment location from the admin panel.

```text
Inventory
├── Product Variant
├── Location
├── Available
├── Reserved
├── Damaged
└── Threshold
```

### Admin inventory operations

Admins can:

- Add, remove, and adjust stock for any variant at any location
- Set low-stock and out-of-stock thresholds
- Transfer stock between locations
- Mark stock as damaged or reconcile discrepancies
- View reserved, available, and total stock in real time
- Bulk update inventory via import or admin tools

Every inventory change must create an audit record (see section 39).

---

# 39. INVENTORY OPERATIONS

Admin can:

- Add stock
- Remove stock
- Adjust stock
- Reserve
- Release
- Transfer
- Mark damaged
- Reconcile

Every adjustment should create an audit record.

---

# 40. INVENTORY RESERVATION

At checkout/order placement:

```text
Available
 ↓
Reserve
 ↓
Payment
 ↓
Confirmed
 ↓
Deduct
```

If payment fails:

```text
Reservation
 ↓
Release
```

This is critical for Quick.

---

# 41. QUICK ASSORTMENT

Separate:

```text
Product
```

from:

```text
QuickAssortment
```

Quick assortment determines:

- Quick enabled
- Location
- Active dates
- Quick price
- Inventory source
- Category
- Ranking
- Priority

---

# 42. QUICK RANKING

Quick products can be ranked by:

1. Availability
2. Stock
3. Relevance
4. Delivery speed
5. Popularity
6. Promotion
7. Admin priority

---

# 43. STANDARD PRODUCT LISTING

Standard PLP should prioritize:

```text
Relevance
Rating
Price
Popularity
Newness
```

with filters.

---

# 44. QUICK PRODUCT LISTING

Quick PLP should prioritize:

```text
Available now
↓
Fastest fulfilment
↓
Relevance
↓
Popularity
↓
Promotion
```

---

# 45. PRODUCT PAGE

Shared product data but mode-aware presentation.

Standard:

```text
Product
Price
Size
Care
Reviews
Delivery 2–4 days
```

Quick:

```text
Product
Price
⚡ 25–35 min
Stock
Add to Cart
```

---

# 46. CART ARCHITECTURE

Cart should support fulfilment groups.

```text
Cart
├── Standard Fulfilment
│   └── Items
│
└── Quick Fulfilment
    └── Items
```

For MVP we can restrict checkout to one fulfilment mode at a time while preserving the backend's ability to support mixed fulfilment later.

This is consistent with the existing architecture.

---

# 47. CART PRICE CALCULATION

Cart total should be calculated server-side.

```text
Subtotal
+
Delivery fee
+
Handling fee
+
Tax
-
Product discounts
-
Automatic offers
-
Coupon
=
Grand Total
```

Never trust the frontend's final amount.

---

# 48. CHECKOUT

Checkout should revalidate:

- Product price
- Inventory
- Location
- Delivery eligibility
- Coupon
- Promotion
- Delivery fee
- Taxes
- Payment amount

Immediately before payment/order creation.

---

# 49. RAZORPAY

Payment flow:

```text
Checkout
 ↓
Create server-side order
 ↓
Razorpay
 ↓
Customer payment
 ↓
Razorpay callback/webhook
 ↓
Verify signature
 ↓
Mark payment
 ↓
Confirm order
```

The order should not be considered paid based solely on frontend success.

---

# 50. PAYMENT STATES

```text
PENDING
AUTHORIZED
CAPTURED
FAILED
REFUNDED
PARTIALLY_REFUNDED
CANCELLED
```

---

# 51. REFUNDS

Support:

- Full refund
- Partial refund
- Item refund
- Delivery refund
- Coupon adjustment
- Payment reconciliation

Refunds should be linked to:

```text
Order
Payment
Order Item
Reason
Admin
Timestamp
```

---

# 52. ORDER ARCHITECTURE

Use:

```text
Order
 ↓
Fulfilments
 ↓
Fulfilment Items
 ↓
Shipment / Delivery
```

Example:

```text
Order #PN1001

├── Quick Fulfilment
│   ├── Snake Plant
│   └── Fertilizer
│
└── Standard Fulfilment
    └── Large Planter
```

---

# 53. ORDER STATUS

Parent order:

```text
PENDING
CONFIRMED
PROCESSING
PARTIALLY_FULFILLED
FULFILLED
CANCELLED
COMPLETED
```

Fulfilment has its own state.

---

# 54. QUICK FULFILMENT STATUS

```text
RESERVED
PICKING
PACKING
READY
RIDER_ASSIGNED
PICKED_UP
IN_TRANSIT
ARRIVING
DELIVERED
```

---

# 55. STANDARD FULFILMENT STATUS

```text
CONFIRMED
PROCESSING
PACKED
SHIPPED
IN_TRANSIT
OUT_FOR_DELIVERY
DELIVERED
```

---

# 56. CANCELLATION

Cancellation rules should depend on state.

Example:

```text
Order Placed
✓ Cancel

Picking
⚠ Possibly cancel

Packed
⚠ Restricted

Out for Delivery
✕ Usually unavailable
```

Admin can configure cancellation policy.

---

# 57. REPLACEMENT

Especially important for plants.

Reasons:

- Damaged
- Dead on arrival
- Wrong product
- Missing product
- Incorrect size
- Quality issue

Customer can:

```text
Select issue
 ↓
Upload images
 ↓
Submit
 ↓
Review
 ↓
Replacement/refund
```

---

# 58. DELIVERY TRACKING

## Standard

- Shipment status
- Courier
- Tracking number
- Expected date

## Quick

- Fulfilment status
- Rider
- ETA
- Map
- Live location where available

---

# 59. GOOGLE MAPS

Use Google Maps for:

- Address selection
- Geocoding
- Reverse geocoding
- Pincode resolution
- Distance calculation
- Service zone validation
- Delivery route
- Rider/customer map
- ETA support

Do not store only textual addresses.

---

# 60. QUICK ETA

Initial formula:

```text
ETA =
Picking estimate
+
Packing estimate
+
Rider assignment
+
Travel estimate
+
Buffer
```

Future:

```text
Traffic
+
Order density
+
Rider availability
+
Store workload
```

---

# 61. CHAT SYSTEM

Use Firebase for realtime chat.

Chat types:

### Customer Support

```text
Customer ↔ Support Agent
```

### Order Support

```text
Customer ↔ Support
     │
     └── Order #PN1234
```

### Future

```text
Customer ↔ Delivery Rider
```

---

# 62. CHAT FEATURES

- Realtime messages
- Typing indicator
- Online status
- Read status
- Message timestamps
- Image upload
- Attachments
- Message reactions if useful
- Conversation history
- Order linking
- Agent assignment
- Close/reopen conversation

---

# 63. CHAT STRUCTURE

Firebase:

```text
conversations
 └── conversationId
      ├── participants
      ├── orderId
      ├── status
      └── messages
           ├── senderId
           ├── message
           ├── type
           ├── attachment
           ├── timestamp
           └── readBy
```

Commerce-critical metadata can remain in Prisma.

---

# 64. SUPPORT TICKETS

Chat and ticket should not be the same thing.

```text
Conversation
=
Realtime communication

Ticket
=
Issue lifecycle
```

Ticket:

```text
OPEN
ASSIGNED
IN_PROGRESS
WAITING_CUSTOMER
RESOLVED
CLOSED
```

---

# 65. REALTIME NOTIFICATIONS

Firebase can power realtime in-app notifications.

Examples:

```text
Order packed
↓
Realtime notification

Rider assigned
↓
Realtime notification

New support reply
↓
Realtime notification
```

---

# 66. NOTIFICATION TYPES

### Transactional

- Order confirmed
- Payment successful
- Payment failed
- Order packed
- Shipped
- Out for delivery
- Delivered
- Refund

### Marketing

- Coupon
- Offer
- New product
- Flash sale

### Engagement

- Back in stock
- Price drop
- Reorder
- Plant care

---

# 67. EMAIL NOTIFICATIONS

Transactional emails:

- Welcome
- Order confirmation
- Payment receipt
- Shipment
- Delivery
- Cancellation
- Refund
- Replacement
- Password/authentication where applicable

Marketing email should be separately consent-managed.

---

# 68. NOTIFICATION PREFERENCES

Customer can control:

```text
Email
SMS
WhatsApp
Push
Marketing
Plant Care
Offers
```

But mandatory transactional notifications should remain appropriately enabled.

---

# 69. ADMIN DASHBOARD

Dashboard should be role-aware.

Example Super Admin:

```text
Revenue
Orders
Quick Orders
Standard Orders
AOV
Customers
Inventory
Low Stock
Delivery SLA
Refunds
Support
```

Quick Operations:

```text
Orders Waiting
Picking
Packing
Ready
Riders
Delayed Orders
SLA
```

Inventory Manager:

```text
Stock
Low Stock
Transfers
Damaged
Adjustments
```

---

# 70. ADMIN PRODUCT MANAGEMENT

Product table:

```text
Product
SKU
Category
Standard
Quick
Price
Stock
Status
Updated
```

Actions:

- Edit
- Duplicate
- Publish
- Unpublish
- Archive
- Assign category
- Assign Quick
- Manage inventory

---

# 71. ADMIN PRODUCT EDITOR

Tabs:

```text
General
Variants
Media
Attributes
Pricing
Inventory
Fulfilment
SEO
Shipping
Advanced
```

---

# 72. ADMIN PRICING UI

Should allow:

```text
Base Price

Standard
₹399

Quick
₹449

Location overrides
Hazaribagh ₹449
Ranchi ₹459

Promotions
Campaign price
```

---

# 73. ADMIN COUPON UI

Fields:

```text
Coupon Code
Discount Type
Discount Value
Minimum Cart
Maximum Discount

Applies To
□ Products
□ Categories
□ Collections

Commerce Mode
□ Standard
□ Quick
□ Both

Location
□ All
□ Region
□ City
□ Pincode
□ Zone

User Eligibility
□ Everyone
□ New Users
□ Existing Users
□ Segment

Usage
Total limit
Per-user limit

Start
End

Stacking
□ Allow
```

---

# 74. ADMIN PROMOTION BUILDER

This should eventually be a visual rule builder.

Example:

```text
WHEN

Commerce Mode = Quick

AND

Zone = Hazaribagh A

AND

Category = Plant Care

AND

Cart ≥ ₹499

THEN

15% OFF

Maximum ₹150

Priority = 80
```

This is much more scalable than creating custom fields for every promotion imaginable.

---

# 75. ADMIN DELIVERY RULE BUILDER

Similar concept:

```text
WHEN

Mode = Quick

AND

Zone = Hazaribagh A

AND

Cart ≥ ₹299

THEN

Delivery Fee = ₹0
```

or:

```text
WHEN

Product Category = Large Planter

THEN

Delivery Fee = ₹99
```

---

# 76. ADMIN QUICK COMMERCE

Dedicated section:

```text
Quick Overview

Service Zones
Fulfilment Centres
Quick Assortment
Quick Inventory
Orders
Picking
Packing
Riders
Delivery
SLA
Promotions
```

---

# 77. QUICK ASSORTMENT MANAGEMENT

Admin can bulk select:

```text
Products
✓ Snake Plant
✓ Money Plant
✓ ZZ Plant
✓ Cocopeat
```

Then:

```text
Enable Quick
 ↓
Select Location
 ↓
Set Quick Price
 ↓
Set Inventory
 ↓
Set Priority
 ↓
Publish
```

---

# 78. FULFILMENT CENTRE

Fields:

```text
Name
Type
Address
Coordinates
City
Operating Hours
Capacity
Service Zones
Inventory
Status
```

Types:

```text
NURSERY
STORE
WAREHOUSE
DARK_STORE
```

---

# 79. QUICK STORE OPERATIONS

Order queue:

```text
NEW
 ↓
PICKING
 ↓
PACKING
 ↓
READY
```

Show:

- Time since order
- SLA deadline
- Items
- Picker
- Priority
- Missing inventory

---

# 80. RIDER MANAGEMENT

Admin:

- Rider profile
- Phone
- Status
- Availability
- Assigned orders
- Location
- Delivery performance
- Active/inactive

---

# 81. USER MANAGEMENT ADMIN

Admin should be able to:

- Search users
- View profile
- View orders
- View addresses
- View support
- Suspend
- Reactivate
- Assign roles
- View permissions
- View activity

Sensitive actions need audit logs.

---

# 82. AUDIT LOG

Record:

```text
Actor
Action
Resource
Old Value
New Value
Timestamp
IP/device if appropriate
Reason
```

Examples:

```text
Amit changed:
Quick price ₹399 → ₹449

Admin refunded:
Order #PN1004
₹799
```

---

# 83. ANALYTICS

### Commerce

- GMV
- Revenue
- Orders
- Conversion
- AOV
- Discount
- Delivery revenue

### Quick

- Quick orders
- Average delivery time
- SLA %
- Cancellation
- Stockout
- Rider utilization
- Order density

### Customer

- New customers
- Repeat customers
- Retention
- LTV
- Purchase frequency

---

# 84. SEARCH ANALYTICS

Track:

- Search query
- Results
- No results
- Click
- Add to cart
- Purchase

This will later power better search.

---

# 85. PRODUCT ANALYTICS

Per product:

```text
Views
Add to Cart
Purchases
Conversion
Revenue
Returns
Replacement
Reviews
```

---

# 86. COUPON ANALYTICS

Track:

```text
Coupon
Views
Applications
Successful uses
Revenue
Discount given
AOV
New customers
Repeat customers
```

---

# 87. DELIVERY ANALYTICS

Track:

```text
Promised ETA
Actual ETA
Difference
Zone
Fulfilment centre
Rider
Product type
Time
```

This becomes essential for improving Quick.

---

# 88. CUSTOMER PROFILE — "MY PEACE"

Customer-facing:

```text
My Peace

Profile
Orders
Wishlist
Addresses
Payments
Coupons
Notifications
Support
Reviews
Settings
```

Future:

```text
My Plants
Peace Points
Plant Care
Services
```

---

# 89. WISHLIST

Features:

- Add
- Remove
- Move to cart
- Price-drop notification
- Back-in-stock notification

---

# 90. RECENTLY VIEWED

Track products.

Useful for:

- Standard
- Quick
- Personalization

---

# 91. RECENTLY BOUGHT

Especially important for Quick.

```text
Buy Again

Neem Cake
Last bought 12 days ago
[Add]
```

---

# 92. REVIEWS

Features:

- Star rating
- Text
- Photo
- Video
- Verified purchase
- Helpful
- Report
- Admin moderation

---

# 93. PLANT-SPECIFIC REVIEWS

Potential fields:

```text
Plant health
Packaging
Size accuracy
Product accuracy
Value
```

---

# 94. CMS

Admin should be able to manage:

- Homepage
- Hero
- Banners
- Collections
- Editorial blocks
- Quick sections
- Blog
- Guides
- Landing pages

Use structured content rather than hardcoding every homepage section.

---

# 95. SEO

Per product:

- SEO title
- Meta description
- Slug
- Canonical
- Structured data

Per category:

- SEO title
- Description
- Content
- FAQ

---

# 96. MEDIA

Product media:

```text
Image
Video
Thumbnail
Gallery
```

Admin should support:

- Upload
- Reorder
- Delete
- Set primary
- Alt text

---

# 97. FILE/STORAGE ARCHITECTURE

Avoid storing large media directly in PostgreSQL.

Database stores:

```text
URL
Storage Key
Type
Metadata
```

Actual file lives in object storage.

---

# 98. SECURITY

Minimum:

- Secure sessions
- CSRF protection where applicable
- Server-side authorization
- Input validation
- Rate limiting
- Secure webhooks
- Razorpay signature verification
- Admin audit logging
- Secure Firebase rules
- Signed upload URLs
- PII protection
- Secrets in environment variables

---

# 99. IMPORTANT SERVER-SIDE RULE

Never trust:

```text
price from browser
discount from browser
delivery fee from browser
coupon validity from browser
inventory from browser
payment success from browser
role from browser
```

All critical calculations happen server-side.

---

# 100. CHECKOUT CALCULATION ENGINE

The eventual central service should conceptually be:

```text
calculateCheckout(cart, user, location)
```

It returns:

```text
Items
Subtotal

Product discounts
Automatic promotions
Coupon discount

Delivery fee
Handling fee
Taxes

Grand total

Eligible coupons
Applied promotions

Fulfilment groups

Estimated delivery
```

The same engine should be used by:

- Cart
- Checkout
- Order creation
- Admin order preview

---

# 101. RULE ENGINE

Because you're specifically asking for dynamic:

- Pricing
- Coupons
- Delivery
- Regional promotions
- Product promotions
- Category promotions

I strongly recommend creating a generic conceptual:

```text
Rule Engine
```

instead of implementing each separately.

```text
RULE ENGINE
│
├── Pricing Rules
├── Coupon Rules
├── Promotion Rules
├── Delivery Rules
├── Availability Rules
└── Eligibility Rules
```

Each rule has:

```text
IF conditions
THEN action
```

---

# 102. RULE PRIORITY

Every rule should have:

```text
priority
```

and:

```text
startAt
endAt
active
```

Potential:

```text
100 = highest
80
50
10
0 = default
```

---

# 103. RULE CONFLICTS

We need deterministic behaviour.

Example:

```text
₹50 coupon
+
10% category offer
+
free delivery
```

The system needs to know:

- Which stack?
- Which doesn't?
- Discount order?
- Maximum discount?
- Delivery after discount or before?

We'll explicitly define this during the **promotion engine deep dive**.

---

# 104. ADMIN FEATURE TREE

The eventual sidebar:

```text
Dashboard

CATALOGUE
├── Products
├── Categories
├── Collections
├── Bundles
├── Attributes
└── Media

COMMERCE
├── Orders
├── Cart/Abandonment
├── Pricing
├── Coupons
├── Promotions
└── Gift Cards

INVENTORY
├── Locations
├── Stock
├── Transfers
├── Adjustments
└── Low Stock

QUICK
├── Overview
├── Zones
├── Fulfilment Centres
├── Assortment
├── Inventory
├── Picking
├── Packing
├── Riders
├── Delivery
└── SLA

CUSTOMERS
├── Customers
├── Segments
├── Reviews
└── Loyalty

SUPPORT
├── Tickets
├── Chat
└── Knowledge Base

CONTENT
├── Homepage
├── Banners
├── Collections
├── Blog
└── Pages

SERVICES

ANALYTICS

USERS & ACCESS
├── Admin Users
├── Roles
├── Permissions
└── Audit Logs

SETTINGS
```

---

# 105. CUSTOMER NAVIGATION

## Standard

Potential:

```text
Home
Shop
Search
Orders
Profile
```

## Quick

Potential:

```text
Quick Home
Categories
Search
Cart
Profile
```

The final navigation should be validated through UX rather than blindly implemented.

---

# 106. STANDARD VS QUICK — FEATURE DIFFERENCE

| Feature      | Standard          | Quick               |
| ------------ | ----------------- | ------------------- |
| Catalogue    | Full              | Local assortment    |
| Location     | Useful            | Critical            |
| Pincode      | Delivery          | Eligibility         |
| Inventory    | Fulfilment-aware  | Real-time/local     |
| Search       | Discovery         | Speed               |
| Product card | Informative       | Compact             |
| PDP          | Detailed          | Purchase-focused    |
| Cart         | Standard          | Fast                |
| Delivery     | Multi-day         | Dynamic ETA         |
| Shipping     | Courier           | Local rider         |
| Fulfilment   | Warehouse/nursery | Store/dark store    |
| Promotions   | Broad             | Highly targeted     |
| Pricing      | Standard          | Location/mode-aware |
| Checkout     | Detailed          | Minimal             |
| Tracking     | Shipment          | Realtime            |
| Reorder      | Useful            | Very important      |

---

# 107. MVP VS FUTURE

## Phase 1 — Foundation

Build:

- Auth
- Users
- Roles
- Permissions
- Addresses
- Google Maps
- Products
- Categories
- Variants
- Inventory
- Standard commerce
- Quick commerce
- Cart
- Checkout
- Razorpay
- Orders
- Delivery
- Coupons
- Basic promotions
- Admin

## Phase 2

- Advanced rule engine
- Dynamic pricing
- Advanced Quick promotions
- Firebase chat
- Realtime notifications
- Better tracking
- Reviews
- Reorder
- Segmentation

## Phase 3

- Services
- Loyalty
- My Plants
- Plant care
- AI
- Community
- Advanced personalization

---

# 108. ARCHITECTURE PRINCIPLE

The most important distinction I would lock now is:

```text
                 PRODUCT
                    │
                  VARIANT
                    │
                   SKU
                    │
                  OFFER
                    │
          ┌─────────┴─────────┐
          │                   │
       STANDARD             QUICK
          │                   │
      Fulfilment           Location
          │                   │
       Shipping            Inventory
                              │
                              ETA
```

Then independently:

```text
              RULE ENGINE
                   │
       ┌───────────┼────────────┐
       │           │            │
    Pricing     Promotion    Delivery
       │           │            │
       └───────────┼────────────┘
                   │
              CHECKOUT
```

This is the architecture that will let Peace Nursery grow without turning the codebase into hundreds of special cases.

---

# 109. THE MASTER SYSTEM WE ARE BUILDING

Ultimately:

```text
                         PEACE NURSERY
                              │
 ┌────────────────────────────┼─────────────────────────────┐
 │                            │                             │
IDENTITY                  COMMERCE                    OPERATIONS
 │                            │                             │
Auth                       Catalogue                    Inventory
Users                      Pricing                      Fulfilment
Roles                      Promotions                   Delivery
Permissions                Coupons                      Riders
Addresses                  Cart                         Quick Ops
Location                   Checkout
                           Payments
                           Orders
                              │
             ┌────────────────┴────────────────┐
             │                                 │
        🌿 STANDARD                         ⚡ QUICK
        Multi-day                           Local Fast
             │                                 │
        Shipping                           Service Zone
        Warehouse                          Store
        Courier                            Inventory
        Shipment                           Rider
                                             ETA

             └────────────────┬────────────────┘
                              │
                       CUSTOMER EXPERIENCE
                              │
       ┌──────────┬───────────┼───────────┬──────────┐
       │          │           │           │          │
     Search     Wishlist    Support      Chat     Notifications
       │                                      │
       └──────────────────────────────────────┘

                              │
                         ADMIN PLATFORM
                              │
      Catalogue | Inventory | Orders | Quick | Marketing
      Customers | Support | Analytics | Access | CMS
```

## The next deep-dive should **not** be all 109 sections at once.

We now have enough to start locking the actual system.

I recommend we go in this order:

**1. User + Auth + Roles + Permissions**
**2. Location + Address + Pincode + Google Maps**
**3. Product + Variant + SKU + Category + Collection**
**4. Inventory + Fulfilment Locations**
**5. Standard vs Quick Offer architecture**
**6. Pricing engine**
**7. Coupon + Promotion + Rule engine**
**8. Delivery-fee engine**
**9. Cart + Checkout calculation engine**
**10. Razorpay + payment lifecycle**
**11. Order + Fulfilment + Shipment architecture**
**12. Quick ETA + Rider + delivery operations**
**13. Firebase Chat + realtime notifications**
**14. Admin panel information architecture + permissions**
**15. Analytics + audit logs**

After those are locked, we can turn everything into the **Peace Nursery Master Build Specification** containing the Prisma schema, Firebase structure, API contracts, Next.js route structure, admin permissions, state machines, UI pages, component architecture, and implementation rules.
