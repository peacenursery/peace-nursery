# PEACE NURSERY
## Complete App Development Requirements Document (PRD)

**Document Type:** Product Requirements Document  
**Version:** 1.0  
**Prepared For:** App and Website Development Team  
**Business:** Peace Nursery, Hazaribagh, Jharkhand, India  
**Website:** peacenursery.in

> Stored in the repo on 15 October 2026 as received from the owner. The
> developer's answers — architecture, schema, routing, money, phases and the
> defaults chosen for §21 — are in [`MARKETPLACE_PLAN.md`](MARKETPLACE_PLAN.md).
> Section 19 was absent from the received document.

---

# 1. Business Concept and Overview

Peace Nursery aims to build a plant-selling business that combines its own inventory with products from local partner nurseries.

The goal is not simply to build a standard e-commerce website. We want to create a **centralized plant marketplace and nursery partner network** where customers can purchase plants, pots, gardening supplies, and related products under a single brand.

The platform will have two primary inventory sources:

1. **Peace Nursery Inventory:** Plants and products owned by Peace Nursery.
2. **Partner Nursery Inventory:** Plants and products available at verified partner nurseries across different locations.

Customers should experience a consistent shopping journey under the Peace Nursery brand. Behind the scenes, the system must know which nursery owns each product, where it is available, what its approved selling price is, and which nursery should fulfil the order.

### Business Model Example

Customer places an order through the Peace Nursery app or website.

The platform checks:

- Customer delivery location.
- Product and variant availability.
- Inventory source.
- Approved selling price.
- Delivery availability and cost.
- Partner eligibility and reliability.

The order is then assigned to either Peace Nursery or an eligible partner nursery.

The selected nursery prepares the order and fulfils the delivery according to the agreed operational process.

**Important:** Peace Nursery will remain the primary customer-facing brand, but the actual inventory and fulfilment source may be Peace Nursery itself or a partner nursery. Therefore, brand ownership and inventory ownership must be tracked separately.

---

# 2. Application Panels and User Roles

The application must support separate user roles and permissions.

| Panel | Purpose |
|---|---|
| Customer App / Website | Product browsing, shopping cart, checkout, payments, and order tracking |
| Super Admin Panel | Centralized business and platform management |
| Partner Nursery Panel | Product availability, inventory, order management, and fulfilment |
| Delivery Panel | Delivery assignments and delivery status tracking |
| Support / Operations Panel | Complaints, cancellations, returns, refunds, and customer support |

For the initial release, prioritize the customer-facing application, Super Admin Panel, and Partner Nursery Panel. The delivery and support panels can initially have simpler functionality if the development budget is limited.

## 2.1 Customer App / Website

The customer application must support:

- Mobile-friendly website and app-compatible interfaces.
- Location selection through city, PIN code, and delivery address.
- Homepage featuring categories, featured products, new arrivals, and offers.
- Categories for plants, pots, gardening supplies, fertilizers, soil, and combos.
- Product search, filters, and sorting.
- Product details, including plant size, pot size, images, price, and availability.
- Shopping cart and checkout.
- Online payments and supported payment alternatives.
- Order confirmation and delivery tracking.
- Customer accounts, saved addresses, and order history.
- Cancellation, return/refund requests, and customer support.
- Location-specific delivery availability and charges.

**Location rule:** The customer's selected delivery address must determine serviceability and product availability. The system must not rely exclusively on the customer's current GPS location.

## 2.2 Super Admin Panel

The Super Admin Panel will be the central control system for the entire business.

It must support:

1. Dashboard showing orders, revenue, pending orders, active partners, and low-stock products.
2. Central product catalogue creation and management.
3. Category and subcategory management.
4. Product variant and plant-size standardization.
5. Partner nursery approval, rejection, suspension, and activation.
6. City-wise and partner-wise pricing management.
7. Inventory monitoring and stock updates.
8. Order assignment and manual reassignment.
9. Commission, partner payable, and platform margin calculations.
10. Payment settlement reports.
11. Coupon, discount, and promotional campaign management.
12. Delivery zones, delivery charges, and estimated delivery settings.
13. Customer complaints, cancellations, refunds, and returns.
14. Partner performance and order fulfilment reports.
15. Role-based permissions for administrative staff.
16. Audit logs recording who changed a price, stock quantity, order, or payment-related detail.

Routine business settings should be configurable through the admin panel without requiring code changes.

## 2.3 Partner Nursery Panel

Each partner nursery must have its own secure account.

Partners should be able to:

- Manage their nursery profile and contact information.
- View and manage approved service locations and delivery radius.
- Select products from the centrally managed catalogue.
- Update stock quantities for approved products and variants.
- Submit proposed supply prices or local prices where permitted by the business rules.
- View assigned orders.
- Accept or reject orders within the configured response time.
- Update product preparation and packing status.
- Update dispatch and delivery status.
- View sales, commissions, adjustments, and payable amounts.
- Access settlement history and complaints.
- Update opening hours, temporary closures, delivery radius, and daily order capacity.

**Permission rule:** A partner must not be able to view another partner's private inventory, purchase costs, sales data, or customer lists. Each partner must only access its own business records and assigned orders.

Admin approval must be required for sensitive changes, including product approvals, pricing changes where applicable, and service-area changes.

## 2.4 Delivery Panel

If Peace Nursery uses its own delivery team or third-party delivery providers, the delivery panel should support:

- Assigned deliveries.
- Pickup nursery and customer address.
- Delivery instructions and permitted customer contact information.
- Pickup, in-transit, and delivered statuses.
- Delivery proof, such as OTP or photographs where appropriate.
- Failed delivery reasons.
- Delivery charges and settlement records.

When the partner nursery handles delivery directly, these actions may be managed through the Partner Nursery Panel.

The delivery responsibility must be recorded against each order.

---

# 3. Product Catalogue and Plant Size Standardization

Plants with the same name can differ significantly in size, maturity, quality, and pot dimensions across nurseries. Therefore, the catalogue must not be implemented as a simple list of product names.

## 3.1 Central Product Master

Every product must have a unique internal Product ID.

Example:

- Product ID: `PN-PLANT-001`
- Product Name: Mango Plant
- Category: Fruit Plants
- Variants: Small, Medium, Large
- Attributes: Plant height, variety where known, root condition, pot or grow-bag size

Each variant must have its own Variant ID, size specification, stock records, and pricing.

The product data model must support:

- Product ID and Variant ID.
- Product name, category, and description.
- Common name and botanical name, where available.
- Plant variety or cultivar, where relevant.
- Plant height range.
- Pot or grow-bag dimensions.
- Product images.
- Care instructions, sunlight requirements, and watering guidance.
- Inventory by nursery and location.
- Selling price and applicable tax fields.
- Delivery restrictions.
- Active/inactive status.
- Inventory source: own nursery or partner nursery.
- Last-updated timestamp and updated-by record.

## 3.2 Standardizing Plant Sizes

Peace Nursery must define standard product variants, but each plant category may require different specifications.

For example:

| Standard Size | Illustrative Height Range |
|---|---|
| Small | 20–35 cm |
| Medium | 35–60 cm |
| Large | 60–100 cm |

These measurements are illustrative only. Final ranges must be defined for individual plant categories and varieties.

The system must distinguish between:

1. **Standard Variant:** The size and quality specification defined by Peace Nursery.
2. **Actual Partner Offering:** The specific plant available at a partner nursery and whether it meets the standard variant requirements.

The system must support different specifications for:

- Regular plants.
- Fruit plants and saplings.
- Bonsai.
- Hanging or spreading plants.
- Decorative pots and planters.
- Fertilizers and growing media.

Plant height should follow a consistent measurement method. For example, measure from the soil surface to the highest point of the plant, excluding the pot.

If a partner's plant does not meet the required specification, it must not automatically be listed or fulfilled under that variant.

Customers must be informed that natural plants can vary, but the delivered plant must remain within the declared specifications.

Partners may submit requests for new products or variants. These requests must be reviewed and approved by the admin before becoming publicly available.

---

# 4. Location-Based Pricing System

Peace Nursery must support different prices across cities and local markets.

For example, a plant may have different sourcing costs in Hazaribagh, Ranchi, Dhanbad, Patna, or other cities.

Therefore, the system must support a **central catalogue with location-specific pricing and availability**.

A single universal price must not be hard-coded for every product.

## 4.1 Pricing Inputs

The pricing system must support:

- Product and variant.
- Customer delivery location.
- Selected fulfilment nursery.
- Partner's agreed supply price or quoted price.
- Packaging cost.
- Delivery cost.
- Platform commission or margin.
- Applicable taxes.
- Promotional discounts.

## 4.2 Example Pricing

The following figures are illustrative only.

| Component | Hazaribagh | Ranchi |
|---|---:|---:|
| Supply cost | ₹100 | ₹110 |
| Packaging cost | ₹10 | ₹10 |
| Delivery cost | ₹30 | ₹40 |
| Target platform margin | ₹25 | ₹30 |
| Example selling price | ₹165 | ₹190 |

These examples exclude taxes and discounts.

The final pricing calculation must be configurable. The business owner must approve the pricing rules before development.

## 4.3 Pricing Configuration

The admin must be able to manage:

- Global base prices.
- City- or zone-specific prices.
- Partner-specific supply prices.
- Variant-specific prices.
- Minimum allowed selling prices, if required.
- Minimum or maximum margin rules, if required.
- Price effective dates.
- Promotional prices with start and end dates.
- Price change history.
- Final price snapshots for placed orders.

Changing a product's current price must not alter the price of an already placed order.

## 4.4 Pricing Conflict Rules

If multiple partners can fulfil the same product in the same area, the system must select an eligible source using configurable business rules.

It must not choose solely on the basis of the lowest price. Product quality, stock accuracy, delivery cost, and delivery reliability must also be considered.

If a partner's quoted price makes the final customer price uncompetitive or unprofitable, the admin must be able to:

- Hide the offer in that area.
- Select another eligible partner.
- Fulfil the order using Peace Nursery's own inventory.
- Reject the quote.

The customer must see the applicable price and delivery charges before checkout.

---

# 5. Inventory and Stock Management

Plants are living products, and inventory may change daily. The inventory system must therefore be reliable and nursery-specific.

Each nursery must maintain separate stock records for every product variant.

Example:

| Inventory Source | Product Variant | Available Stock |
|---|---|---:|
| Peace Nursery | Mango Medium | 50 |
| Partner Nursery A | Mango Medium | 20 |
| Partner Nursery B | Mango Medium | 0 |

The numbers above are illustrative.

## 5.1 Stock Rules

1. Stock quantities must be maintained separately for every nursery and variant.
2. Customers must not be allowed to order unavailable variants.
3. Stock must be revalidated during checkout.
4. Stock must be reserved or locked during order confirmation to prevent overselling.
5. Cancelled orders must release reserved stock according to the cancellation rules.
6. Delivered orders must permanently deduct the relevant quantity from sellable stock.
7. Damaged, dead, rejected, or quality-hold plants must be excluded from sellable inventory.
8. Admin users must be able to configure low-stock thresholds.
9. Partner inventory updates must include timestamps and change history.
10. If stock has not been recently confirmed, the system must be able to mark it as requiring confirmation or temporarily make it ineligible for allocation.

**Technical requirement:** The backend must use reliable stock reservation and concurrency controls so that two customers cannot successfully purchase the same last available plant.

---

# 6. Order Routing and Nursery Assignment

This is one of the most important business features.

After a customer places an order, the system must select an eligible nursery. Orders must not be assigned randomly.

## 6.1 Eligibility Checks

Before assigning an order, the system must verify:

- The nursery serves the customer's delivery PIN code or zone.
- The requested product variant is available in sufficient quantity.
- The nursery is approved and active.
- The product meets the required size and quality standards.
- The nursery can fulfil the requested delivery timeframe.
- Delivery cost and total fulfilment cost meet the configured business rules.
- The nursery has not exceeded its configured order capacity.

## 6.2 Recommended Routing Process

1. Identify all eligible inventory sources.
2. Verify stock and variant compliance.
3. Check delivery area and estimated delivery time.
4. Calculate the total fulfilment cost.
5. Apply configured reliability, service-quality, and capacity rules.
6. Select the best eligible source.
7. If the selected partner rejects the order or fails to respond, try the next eligible source where possible.
8. If no eligible source exists, show the product as unavailable or place the order on hold for admin review.

The admin must be able to override automatic assignments.

## 6.3 Example

A customer in Ranchi orders a plant.

- Peace Nursery in Hazaribagh has stock, but delivery is expensive.
- Partner Nursery A in Ranchi has the correct stock and serves the customer's location.
- Partner Nursery B in Ranchi is out of stock.

The system may select Partner Nursery A if it meets the required pricing, quality, and service rules.

## 6.4 Assignment Safeguards

- The same order item must not be fulfilled by multiple nurseries accidentally.
- Partner rejection reasons must be recorded.
- Reassignments must be logged.
- Customers do not need to see the internal partner-selection process, but they must see an accurate delivery commitment.
- Availability must be confirmed before the customer receives a final fulfilment commitment.

**Decision required before development:** If a cart contains products available only at different nurseries, should the platform allow multiple deliveries, or should the MVP require a single fulfilment source per order?

This decision affects order routing, delivery charges, customer experience, and refunds.

---

# 7. Order Lifecycle and Status Management

Every order must have a clearly defined status flow.

Recommended lifecycle:

1. **Order Placed:** The customer completes checkout.
2. **Payment/COD Verification:** Payment mode and status are verified.
3. **Nursery Assignment:** An eligible own or partner inventory source is selected.
4. **Accepted:** The nursery accepts the order.
5. **Preparing:** The nursery checks product quality and prepares packaging.
6. **Ready for Dispatch:** The order is ready for pickup or delivery.
7. **Shipped / Out for Delivery:** The delivery process begins.
8. **Delivered:** The order is completed with delivery proof.

Additional exception statuses must include:

- Assignment Failed.
- Rejected by Partner.
- On Hold.
- Cancellation Requested.
- Cancelled.
- Delivery Failed.
- Return Requested.
- Refund Pending.
- Refunded.
- Partially Refunded, if supported.

**Important:** Order status and payment status must be stored separately.

For example, an order may be delivered while the financial settlement or refund accounting remains pending.

The system must also record timestamps and responsible users for important status changes.

---

# 8. Revenue, Commission, and Profit Calculation

The platform must not report only total sales. Peace Nursery must be able to calculate how much money remains from each order.

The system must separately record:

- Customer selling price.
- Product supply cost.
- Packaging cost.
- Delivery cost.
- Payment gateway fees.
- Discounts funded by Peace Nursery.
- Discounts funded by the partner, where applicable.
- Taxes and applicable tax treatment.
- Platform commission.
- Partner payable amount.
- Refund and cancellation adjustments.
- Actual contribution margin.

## 8.1 Example Calculation

The following example is illustrative.

| Component | Amount |
|---|---:|
| Customer product revenue | ₹500 |
| Payment to partner for product | −₹300 |
| Packaging cost | −₹20 |
| Delivery cost | −₹50 |
| Payment gateway fee | −₹10 |
| **Estimated contribution before tax/accounting adjustments** | **₹120** |

This is not the same as net profit. Fixed costs, salaries, marketing, hosting, taxes, and other overheads must also be considered.

The final tax treatment, invoicing structure, discount allocation, and settlement model must be confirmed with a qualified accountant and legal adviser.

## 8.2 Two Possible Commercial Models

### Model A — Commission Marketplace

The partner supplies the product, and Peace Nursery earns an agreed commission. Partner settlement follows the approved commission and adjustment rules.

### Model B — Reseller / Buy-Sell Model

Peace Nursery purchases or agrees to purchase products from the partner at an agreed supply price and sells them to customers at its own selling price.

These models can have different invoicing, tax, refund-liability, and settlement requirements.

**The business owner must select the applicable model before development. The developer must not mix the two models without explicit approval.**

## 8.3 Admin Financial Reports

The admin panel must provide:

- Gross order value.
- Product revenue.
- Discounts and refunds.
- Partner-wise payable amounts.
- Peace Nursery commission or margin.
- Delivery expenses.
- Payment processing fees.
- Net settlement amount.
- Pending and unpaid settlements.
- Date-wise, city-wise, and partner-wise financial reports.

Every financial calculation must have an audit trail. Manual adjustments must record the responsible user and reason.

---

# 9. Payment System

The application must support payment methods approved by the business.

Potential payment options include:

- UPI.
- Debit and credit cards.
- Net banking, if supported by the selected provider.
- Cash on Delivery, if enabled.
- Partner settlement through an approved payout process.

## 9.1 Payment Requirements

1. Payment success and failure must be verified server-side.
2. Payment gateway webhooks must be verified.
3. Duplicate callbacks must not create duplicate orders or settlements.
4. Pending payments must have a clear status.
5. Refunds must be tracked against the payment provider's status.
6. COD orders must support collection, remittance, and reconciliation records.
7. Partner nurseries must never receive customers' raw card or banking credentials.
8. The payment collection and partner payout flow must comply with the chosen business and legal structure.

**Important:** Integrating a payment gateway and collecting/distributing funds on behalf of marketplace partners are not necessarily the same thing. The selected payment provider and business structure must be validated before implementation.

---

# 10. Delivery and Logistics

Plant delivery differs from ordinary parcel delivery because plants may be delicate, bulky, or perishable.

The delivery system must support:

- Serviceable PIN codes.
- City- and zone-specific delivery charges.
- Nursery-specific delivery radius.
- Product-specific delivery restrictions.
- Estimated delivery time.
- Same-day delivery eligibility, if offered.
- Separate charges for heavy or bulky products.
- Order pickup and handover tracking.
- Failed delivery reasons.
- Damage-on-delivery complaints.
- Delivery proof.

## 10.1 Delivery Responsibility

Every order must clearly record who is responsible for delivery:

- Partner nursery.
- Peace Nursery delivery team.
- Third-party logistics provider.

Delivery costs and responsibilities must not be changed after order placement without a recorded, authorized adjustment.

## 10.2 Plant Damage Policy

Customers must be able to report damaged plants after delivery.

A complaint may include:

- Order ID.
- Delivery date.
- Photos of the product.
- Description of the issue.

The admin must decide whether to provide a replacement, refund, partial refund, or rejection according to the approved policy.

The developer must implement the policy approved by the business owner rather than inventing refund rules.

---

# 11. Product Quality Control

Because products will be sold under the Peace Nursery brand, quality control across partner nurseries is essential.

The system must support:

- Product- and variant-specific quality standards.
- Partner onboarding quality checklists.
- Plant size and condition guidelines.
- Approved product images and photo requirements.
- Pre-dispatch quality-check status.
- Customer complaints categorized by product and partner.
- Damage and quality rejection reasons.
- Partner quality scores.
- Admin review or suspension for repeated quality failures.

Partners should be able to upload actual product photos, especially for high-value plants, bonsai, and unique planters.

**Brand rule:** A partner's product being listed on Peace Nursery does not give the partner unrestricted control over product details, branding, or customer-facing prices.

---

# 12. Discounts, Coupons, and Combo Products

The admin must be able to create and manage promotional offers.

Supported offer types may include:

- Percentage discounts.
- Fixed-amount discounts.
- Minimum order value offers.
- Category-specific offers.
- Selected product or variant offers.
- Plant-and-pot combo offers.
- First-order coupons.
- Limited-time campaigns.
- Location-specific offers.

For every discount, the system must record who funds it:

- Peace Nursery.
- The partner nursery.
- Both parties under an agreed arrangement.

## 12.1 Combo Products

The system should support two approaches.

**Approach 1 — Fixed Combo SKU**

The combo has its own product ID, price, stock rules, and product description.

**Approach 2 — Bundle of Components**

The plant and pot are separate inventory items, but the customer purchases them as a combined offer.

For bundled products, the system must reserve stock for every required component. A combo must not be confirmed if the plant is available but the required pot or other component is unavailable.

---

# 13. Search, SEO, and Customer Acquisition

The website must be search-engine friendly so customers can discover Peace Nursery through Google and other search engines.

Requirements include:

- SEO-friendly product URLs.
- Product names, descriptions, and image metadata.
- Category landing pages.
- Location landing pages where service is genuinely available.
- Product sitemap.
- Canonical URL handling.
- Structured product data where appropriate.
- Fast mobile performance.
- Search suggestions.
- Filters by price, plant type, size, availability, and delivery location.
- Analytics events for product views, cart additions, checkout, and purchases.

**Important:** The platform must not create misleading location pages or advertise unavailable inventory. Location pages should only be published when the business genuinely serves those areas.

---

# 14. Notifications and Communication

Customers and partners must receive important order updates.

Notification events may include:

- Order placed.
- Payment confirmed or failed.
- Nursery accepted or rejected the order.
- Order packed.
- Order dispatched.
- Out for delivery.
- Delivered.
- Cancellation approved or rejected.
- Refund initiated or completed.
- Partner settlement generated.

Supported channels may include:

- In-app notifications.
- Email.
- SMS.
- WhatsApp, subject to provider availability and applicable consent requirements.

The admin must be able to manage notification templates and view notification logs.

Sensitive information, such as OTPs, must not be unnecessarily stored in normal notification logs.

---

# 15. Customer Support, Cancellation, and Returns

Customers must have an order-specific support system.

Required features:

- Complaint ticket linked to an order ID.
- Complaint categories: wrong product, damaged plant, missing item, delivery delay, payment issue, and others.
- Photo uploads where relevant.
- Ticket status and resolution tracking.
- Admin or support-agent responses.
- Recorded resolution reason.
- Refund and replacement tracking.
- Customer communication history.

Cancellation and refund rules must be configurable.

For example, cancellation before dispatch may be handled differently from cancellation after dispatch. The final rules must be defined by the business owner.

The developer must correctly handle:

- Stock restoration.
- Partner payable adjustments.
- Payment refunds.
- Delivery fee treatment.
- Commission reversals.
- Partial refunds, if supported.

All actions must maintain consistent order and financial records.

---

# 16. Security, Permissions, and Audit Logs

Customer and business data must be protected.

The application must include:

- Role-based access control.
- Secure authentication.
- Separate admin and partner permissions.
- Secure password reset.
- Confirmation for sensitive actions.
- Server-side authorization checks.
- Rate limiting and abuse protection.
- Database backups and a recovery plan.
- Personal data minimization.
- Audit logs for price, stock, partner, and payment changes.
- Privacy policies and applicable data-protection compliance.
- Secure storage of API keys and credentials.

A partner must not be able to access another partner's records by changing a URL or manipulating an API request.

Every backend request must independently verify the user's permissions.

---

# 17. Technical Architecture and Database Requirements

The developer should propose a scalable and maintainable architecture.

## 17.1 Suggested Logical Modules

1. Authentication and user roles.
2. Product catalogue and variants.
3. Partner management.
4. Location and serviceability.
5. Pricing engine.
6. Inventory and stock reservation.
7. Cart and checkout.
8. Order management and routing.
9. Payment and refund integration.
10. Delivery management.
11. Commission and settlement ledger.
12. Notifications.
13. Customer support.
14. Analytics and reporting.
15. Audit logging.

These are logical modules, not a requirement to create separate microservices. The developer should choose the architecture appropriate for the initial scale and future expansion.

## 17.2 Core Database Entities

The database should support at least the following entities:

- Users.
- Roles and permissions.
- Customers and addresses.
- Partners and nursery locations.
- Products and categories.
- Product variants.
- Partner product listings.
- Inventory by location.
- Pricing rules.
- Serviceable areas.
- Carts and cart items.
- Orders and order items.
- Payment transactions.
- Refunds.
- Delivery assignments.
- Commissions and settlement ledger.
- Coupons and promotions.
- Support tickets.
- Audit logs.

Each order item must store a snapshot of relevant information, including product name, selected variant, selling price, quantity, assigned nursery, and applicable cost values.

This ensures that future catalogue or price changes do not alter historical orders.

## 17.3 Order Processing Requirements

The backend must handle stock reservation, duplicate requests, payment callbacks, and order status transitions reliably.

Automated tests must cover:

- Two customers attempting to purchase the last available plant.
- A partner rejecting an order.
- A payment callback arriving twice.
- A product price changing after it is added to a cart.
- Cancellation after payment.
- Partial fulfilment.
- Failed delivery and refund.
- Partner settlement after commission and adjustments.

---

# 18. Admin Dashboard and Analytics

The admin dashboard must show more than total sales.

Useful metrics include:

- Today's orders.
- Pending partner acceptance.
- Orders awaiting dispatch.
- Delivered and cancelled orders.
- Gross sales and net revenue.
- Estimated contribution margin.
- Partner-wise order volume.
- Location-wise demand.
- Low-stock and unavailable products.
- Failed order assignments.
- Customer complaints.
- Pending refunds.
- Pending partner payments.

Reports must support filtering by:

- Date range.
- City or location.
- Partner.
- Product category.
- Order status.

CSV or Excel export should be available for important reports.

Financial reports must clearly distinguish gross order value, revenue, partner payables, expenses, and estimated contribution.

---

# 20. Developer Deliverables

The project scope and contract must clearly specify the following deliverables:

- Approved requirements document.
- UI/UX designs and interactive prototype.
- Customer-facing app/website.
- Super Admin Panel.
- Partner Nursery Panel.
- Backend APIs and database.
- Payment and delivery integrations, as agreed.
- Testing report.
- Deployment and production setup.
- Source code repository access.
- Database schema and API documentation.
- Admin user guide.
- Backup and recovery setup.
- Agreed bug-fix or warranty period.
- Maintenance and future-change pricing.
- Breakdown of third-party subscriptions and hosting costs.

## Ownership and Access

The contract must clearly define ownership and access rights for:

- Source code.
- Domain.
- Hosting.
- Production credentials.
- Database and business data.
- Third-party service accounts.
- Design files and documentation.

The developer must not retain exclusive control over the business's essential systems simply because they developed the software.

---

# 21. Business Decisions to Confirm Before Development

The following decisions must be finalized before the developer begins implementing the corresponding features.

## Decision 1: Commercial Model

Which model will Peace Nursery use?

- **Commission Marketplace:** Partner sells through the platform and Peace Nursery earns an agreed commission.
- **Reseller / Buy-Sell Model:** Peace Nursery buys products at agreed supply prices and resells them.
- **Hybrid Model:** Different models are used for different products or inventory sources under clearly defined rules.

The selected model affects invoicing, tax treatment, refund liability, and settlement calculations.

## Decision 2: Cart Fulfilment

Can a customer order products from multiple nurseries in one cart?

- Yes, with multiple deliveries and clearly disclosed delivery charges.
- No, one nursery must fulfil the entire order.
- To be decided before development.

Recommended consideration for the MVP: avoid confusing multi-partner split orders unless the customer experience, delivery charges, and fulfilment process are clearly defined.

## Decision 3: Pricing Control

Who controls the final customer-facing price?

- Admin sets all final prices.
- Partners propose prices, and the admin approves them.
- Partners set prices within approved business rules.

Recommended starting approach: partners can provide cost and stock information, but prices must be approved before becoming publicly available.

## Decision 4: Delivery Responsibility

Who will deliver orders during the initial launch?

- Partner nursery delivers.
- Peace Nursery or a separate delivery team delivers.
- Responsibility depends on the location or order.

The delivery model affects delivery charges, order assignment, tracking, and liability.

## Decision 5: Payment Methods

Which payment methods will be enabled initially?

- Online payments only.
- Online payments plus Cash on Delivery.
- To be decided before development.

COD should only be enabled after collection, failed-delivery, remittance, and reconciliation processes have been defined.

## Decision 6: Initial Rollout

Where should the application launch?

- Hazaribagh first.
- Hazaribagh and Ranchi.
- Multiple cities from day one.

Recommended approach: start with Hazaribagh and a small number of reliable partner nurseries, validate the model, and then expand.

## Additional Business Rules to Confirm

The business owner must also finalize:

- Commission rates and calculation base.
- Partner settlement frequency.
- Stock confirmation and expiry rules.
- Customer cancellation and refund policy.
- Plant damage and replacement policy.
- Delivery fee and subsidy rules.
- Partner order acceptance deadlines.
- Customer-approved substitution policy.
- Minimum margin and price-competitiveness rules.
- Tax, invoicing, and marketplace payment structure.

The developer must not silently assume these rules.

---

# 22. Final Instructions to the Developer

We want to build Peace Nursery as a scalable plant marketplace with a centralized product catalogue and a network of partner nurseries.

The platform must support our own inventory as well as partner inventory, multiple locations, variant-based plant sizes, location-specific pricing, stock validation, configurable order routing, partner-specific permissions, delivery tracking, commission or margin calculations, payment reconciliation, and settlement reporting.

The customer experience should remain consistent under the Peace Nursery brand, while the backend must maintain clear ownership of each product, inventory source, fulfilment responsibility, and financial transaction.

The system should be configurable through the admin panel wherever practical, without requiring code changes for routine updates to prices, stock, service areas, commissions, or promotions.

Before development begins, please provide:

1. Proposed technical architecture and technology stack.
2. Screen-by-screen UI/UX designs and user flows.
3. Database schema and entity relationships.
4. Order-allocation and fallback logic.
5. Pricing, commission, and settlement calculation examples.
6. Milestone-wise development scope and timeline.
7. Development cost and third-party service costs.
8. Payment, delivery, and other integration requirements.
9. Security, backup, and recovery plan.
10. A list of unresolved business decisions requiring owner approval.

The final delivery must include tested source code, deployment, documentation, secure role-based access, backups, and ownership/access handover as agreed in the contract.

## Core Business Principle

**Peace Nursery controls the brand and master catalogue. Partner nurseries provide local inventory and fulfilment. The platform must protect customer trust while keeping partner economics viable.**

If a product cannot be offered at a competitive and commercially viable price in a particular location, the platform must not force that product to go live there.

The ultimate objective is to build a reliable, location-aware nursery network that can expand across cities without requiring Peace Nursery to own a physical shop in every location.

---

**End of Document**
