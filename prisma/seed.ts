import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../generated/prisma/client";
import { cellForPoint, cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "../lib/h3";
import { SEGMENT_SLUGS, SEGMENT_THRESHOLDS } from "../lib/constants";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

/**
 * Peace Nursery's starting data: roles and permissions, categories, the four
 * shops and their delivery areas, the catalogue, prices, stock and offers.
 *
 *   Peace Nursery Hazaribag   ours      local 15 km + courier nationwide
 *   Peace Nursery Ranchi      ours      local 12 km
 *   Green Leaf Nursery        partner   Hazaribagh 8 km
 *   Bloom Garden              partner   Ranchi (Kanke) 10 km
 *
 * Roles, permissions, product types and customer segments are brought up to
 * date on every run: the code depends on them. Everything else is written once
 * per database (see SEEDED), so running this again never undoes or brings back
 * something changed or removed in /admin. To start over locally, reset the
 * database first (`bunx prisma migrate reset`).
 *
 * The first accounts come from the environment, so no address lives in the
 * code. They get no password: each person signs in with a code sent to them.
 *
 *   SEED_SUPER_ADMINS        comma-separated emails
 *   SEED_SHOP_OWNER          owner of Peace Nursery Hazaribag
 *   SEED_OTHER_SHOPS_OWNER   owner of the other three until they're handed over
 */
const SEEDED = { actor: "seed", action: "SEEDED", resource: "database", resourceId: "starting-data" };

type SeedRuleFields = Omit<
  Prisma.CommerceRuleUncheckedCreateInput,
  "slug" | "createdBy" | "scopes"
>;

/**
 * Upsert a commerce rule from a single field definition. When `scopes` is
 * passed, seed owns them: they are replaced on every run. Do not hang
 * operator-only scopes on these seeded slugs — re-seed will wipe them.
 */
async function upsertRule(
  slug: string,
  fields: SeedRuleFields,
  scopes?: Array<{ scopeType: string; scopeId: string; isExclusion?: boolean }>
) {
  const rule = await prisma.commerceRule.upsert({
    where: { slug },
    update: fields,
    create: { slug, createdBy: "seed", ...fields },
  });

  if (scopes) {
    await prisma.ruleScope.deleteMany({ where: { ruleId: rule.id } });
    await prisma.ruleScope.createMany({
      data: scopes.map((s) => ({
        ruleId: rule.id,
        scopeType: s.scopeType,
        scopeId: s.scopeId,
        isExclusion: s.isExclusion ?? false,
      })),
    });
  }

  return rule;
}

/** The account for this email, created without a password if it's new. */
async function giveRole(email: string, roleSlug: string, outletIds: (string | null)[]) {
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: roleSlug } });
  const user = await prisma.user.upsert({ where: { email }, update: {}, create: { email } });
  for (const outletId of outletIds) {
    // findFirst, not upsert: the unique index can't match a NULL outletId.
    const has = await prisma.membership.findFirst({ where: { userId: user.id, roleId: role.id, outletId } });
    if (!has) await prisma.membership.create({ data: { userId: user.id, roleId: role.id, outletId } });
  }
}

const emails = (name: string) =>
  (process.env[name] ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

async function main() {
  console.log("Seeding database...");

  // ── Roles ──
  // PLATFORM roles open /admin. OUTLET roles are held per outlet; their
  // permissions arrive with the outlet panel (Phase 2).
  const roleDefs = [
    { name: "Super Admin", slug: "SUPER_ADMIN", scope: "PLATFORM", description: "Full system access" },
    { name: "Admin", slug: "ADMIN", scope: "PLATFORM", description: "Administrative access" },
    { name: "Catalogue Manager", slug: "CATALOGUE_MANAGER", scope: "PLATFORM", description: "Platform catalogue, city prices, product review" },
    { name: "Inventory Manager", slug: "INVENTORY_MANAGER", scope: "PLATFORM", description: "Stock across outlets" },
    { name: "Order Manager", slug: "ORDER_MANAGER", scope: "PLATFORM", description: "Orders and fulfilment" },
    { name: "Delivery Manager", slug: "DELIVERY_MANAGER", scope: "PLATFORM", description: "Outlets' delivery areas and deliveries" },
    { name: "Customer Support", slug: "CUSTOMER_SUPPORT", scope: "PLATFORM", description: "Support tickets and chat" },
    { name: "Marketing Manager", slug: "MARKETING_MANAGER", scope: "PLATFORM", description: "Coupons, promotions, campaigns" },
    { name: "Content Manager", slug: "CONTENT_MANAGER", scope: "PLATFORM", description: "CMS and content" },
    { name: "Finance Manager", slug: "FINANCE_MANAGER", scope: "PLATFORM", description: "Payments, refunds, reconciliation" },
    { name: "Analyst", slug: "ANALYST", scope: "PLATFORM", description: "Read-only analytics" },
    { name: "Outlet Owner", slug: "OUTLET_OWNER", scope: "OUTLET", description: "Runs one outlet" },
    { name: "Outlet Manager", slug: "OUTLET_MANAGER", scope: "OUTLET", description: "Day-to-day outlet operations" },
    { name: "Outlet Staff", slug: "OUTLET_STAFF", scope: "OUTLET", description: "Packing and stock" },
    { name: "Delivery person", slug: "RIDER", scope: "OUTLET", description: "Delivers for one outlet" },
  ];
  const roles = await Promise.all(
    roleDefs.map((role) =>
      prisma.role.upsert({
        where: { slug: role.slug },
        update: { name: role.name, scope: role.scope, description: role.description },
        create: role,
      })
    )
  );
  console.log(`  Seeded ${roles.length} roles`);

  // ── Permissions ──
  const permissionDefs = [
    { resource: "product", action: "create" },
    { resource: "product", action: "read" },
    { resource: "product", action: "update" },
    { resource: "product", action: "delete" },
    { resource: "product", action: "publish" },
    { resource: "category", action: "create" },
    { resource: "category", action: "read" },
    { resource: "category", action: "update" },
    { resource: "category", action: "delete" },
    { resource: "inventory", action: "read" },
    { resource: "inventory", action: "update" },
    { resource: "inventory", action: "adjust" },
    { resource: "inventory", action: "transfer" },
    { resource: "order", action: "read" },
    { resource: "order", action: "update" },
    { resource: "order", action: "cancel" },
    { resource: "order", action: "refund" },
    // Give a delivery to another outlet, or one nobody could take (plan §6.5).
    { resource: "order", action: "reassign" },
    // `coupon:read` backs every /admin/rules page and action.
    { resource: "coupon", action: "read" },
    { resource: "coupon", action: "create" },
    { resource: "coupon", action: "update" },
    { resource: "coupon", action: "delete" },
    { resource: "user", action: "read" },
    { resource: "user", action: "update" },
    { resource: "user", action: "suspend" },
    // Outlets and their delivery areas. `suspend` is separate because it
    // takes an outlet off every customer's shelf at once.
    { resource: "outlet", action: "read" },
    { resource: "outlet", action: "create" },
    { resource: "outlet", action: "update" },
    { resource: "outlet", action: "suspend" },
    // Markets and city prices for platform products.
    { resource: "price", action: "read" },
    { resource: "price", action: "update" },
    { resource: "support", action: "read" },
    { resource: "support", action: "reply" },
    { resource: "content", action: "read" },
    { resource: "content", action: "update" },
    { resource: "analytics", action: "read" },
    { resource: "settings", action: "read" },
    { resource: "settings", action: "update" },
    // Money with partner outlets: ledger, payouts, commission (plan §8).
    { resource: "finance", action: "read" },
    { resource: "finance", action: "update" },
    // Outlet-scoped: only ever checked against a membership AT the outlet in
    // question (lib/outlet-guard.ts), never platform-wide.
    { resource: "outlet_dashboard", action: "read" },
    { resource: "outlet_profile", action: "update" },
    { resource: "outlet_product", action: "create" },
    { resource: "outlet_product", action: "update" },
    { resource: "outlet_listing", action: "update" },
    { resource: "outlet_stock", action: "update" },
    { resource: "outlet_delivery", action: "update" },
    { resource: "outlet_team", action: "manage" },
    { resource: "outlet_order", action: "read" },
    { resource: "outlet_order", action: "accept" },
    { resource: "outlet_order", action: "update" },
    { resource: "outlet_rider", action: "deliver" },
    { resource: "outlet_earnings", action: "read" },
    { resource: "outlet_earnings", action: "withdraw" },
    { resource: "outlet_coupon", action: "manage" },
  ];

  const permissions = await Promise.all(
    permissionDefs.map((p) =>
      prisma.permission.upsert({
        where: { resource_action: { resource: p.resource, action: p.action } },
        update: {},
        create: { ...p, description: `${p.action} ${p.resource}` },
      })
    )
  );
  console.log(`  Seeded ${permissions.length} permissions`);

  // ── Role-Permission mappings ──
  //
  // Each role gets what its own name says it does, and nothing else. `"*"`
  // means every permission on that resource. A starting policy for the owner
  // to review, not a final one.
  const ROLE_PERMISSIONS: Record<string, Record<string, string[] | "*">> = {
    SUPER_ADMIN: {
      product: "*", category: "*", inventory: "*", order: "*", coupon: "*",
      user: "*", outlet: "*", price: "*", support: "*", analytics: "*",
      settings: "*", content: "*", finance: "*",
    },
    ADMIN: {
      product: "*", category: "*", inventory: "*", order: "*", coupon: "*",
      user: ["read", "update"], outlet: "*", price: "*", support: "*",
      analytics: "*", settings: ["read"], content: "*", finance: ["read"],
    },
    CATALOGUE_MANAGER: {
      product: "*", category: "*", inventory: ["read"], price: "*",
      outlet: ["read"], analytics: ["read"],
    },
    INVENTORY_MANAGER: {
      product: ["read"], inventory: "*", outlet: ["read"], order: ["read"],
      analytics: ["read"],
    },
    ORDER_MANAGER: {
      order: ["read", "update", "cancel", "reassign"], product: ["read"],
      inventory: ["read"], user: ["read"], outlet: ["read"], analytics: ["read"],
    },
    DELIVERY_MANAGER: {
      order: ["read", "update", "reassign"], outlet: ["read", "update"], analytics: ["read"],
    },
    CUSTOMER_SUPPORT: {
      support: "*", order: ["read", "cancel"], user: ["read"],
      product: ["read"],
    },
    MARKETING_MANAGER: {
      coupon: "*", product: ["read", "update"], category: ["read"],
      price: ["read"], analytics: ["read"], content: "*",
    },
    CONTENT_MANAGER: {
      product: ["read", "update"], category: ["read", "update"],
      analytics: ["read"], content: "*",
    },
    // Refunds are money leaving the business, so `order:refund` lives here
    // and in the two admin roles above it — nowhere else.
    FINANCE_MANAGER: {
      order: ["read", "refund"], coupon: ["read"], price: ["read"],
      analytics: "*", settings: ["read"], finance: "*",
    },
    ANALYST: {
      analytics: "*", product: ["read"], order: ["read"], inventory: ["read"],
      user: ["read"], outlet: ["read"], price: ["read"],
    },
    OUTLET_OWNER: {
      outlet_dashboard: "*", outlet_profile: "*", outlet_product: "*",
      outlet_listing: "*", outlet_stock: "*", outlet_delivery: "*",
      outlet_team: "*", outlet_order: "*", outlet_rider: "*", outlet_earnings: "*", outlet_coupon: "*",
    },
    // Runs the outlet day to day; only the owner changes who works there.
    OUTLET_MANAGER: {
      outlet_dashboard: "*", outlet_profile: "*", outlet_product: "*",
      outlet_listing: "*", outlet_stock: "*", outlet_delivery: "*",
      outlet_order: "*", outlet_rider: "*", outlet_earnings: "*", outlet_coupon: "*",
    },
    // Staff pack and move orders along; accepting or turning one down is a
    // manager's call.
    OUTLET_STAFF: { outlet_dashboard: "*", outlet_stock: "*", outlet_order: ["read", "update"] },
    // Riders work from /rider and see only the deliveries given to them.
    RIDER: { outlet_rider: ["deliver"] },
  };

  let mappingCount = 0;
  for (const role of roles) {
    const grants = ROLE_PERMISSIONS[role.slug] ?? {};
    const isGranted = (perm: (typeof permissions)[number]) => {
      const allowed = grants[perm.resource];
      return allowed === "*" || (Array.isArray(allowed) && allowed.includes(perm.action));
    };
    // A reseed also takes away what a role no longer has.
    await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permissionId: { in: permissions.filter((p) => !isGranted(p)).map((p) => p.id) } },
    });

    for (const perm of permissions) {
      if (!isGranted(perm)) continue;

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: perm.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: perm.id },
      });
      mappingCount++;
    }
  }
  console.log(`  Mapped ${mappingCount} role permissions across ${roles.length} roles`);

  // ── Product Types ──
  const productTypes = await Promise.all(
    [
      { name: "Plant", slug: "plant", icon: "🌿", sortOrder: 1 },
      { name: "Pot & Planter", slug: "pot", icon: "🪴", sortOrder: 2 },
      { name: "Gardening Supply", slug: "gardening-supply", icon: "🧑‍🌾", sortOrder: 3 },
      { name: "Plant Care", slug: "plant-care", icon: "💧", sortOrder: 4 },
      { name: "Decor", slug: "decor", icon: "🏡", sortOrder: 5 },
      { name: "Gift", slug: "gift", icon: "🎁", sortOrder: 6 },
      { name: "Bundle", slug: "bundle", icon: "📦", sortOrder: 7 },
      { name: "Service", slug: "service", icon: "🔧", sortOrder: 8 },
    ].map((pt) =>
      prisma.productType.upsert({
        where: { slug: pt.slug },
        update: {},
        create: pt,
      })
    )
  );
  console.log(`  Seeded ${productTypes.length} product types`);
  const typeId = (slug: string) => productTypes.find((pt) => pt.slug === slug)!.id;

  // ── Customer Segments ──
  // These describe the segments lib/segments.ts computes. The slug is the
  // contract the rule engine matches on.
  const customerSegments = [
    { slug: SEGMENT_SLUGS.NEW_USER, name: "New Customer", description: "Has not completed an order yet" },
    { slug: SEGMENT_SLUGS.FIRST_ORDER, name: "First Order", description: "Exactly one completed order" },
    {
      slug: SEGMENT_SLUGS.REPEAT_CUSTOMER,
      name: "Repeat Customer",
      description: `${SEGMENT_THRESHOLDS.REPEAT_CUSTOMER_ORDERS} or more completed orders`,
    },
    {
      slug: SEGMENT_SLUGS.HIGH_VALUE,
      name: "High Value",
      description: `Lifetime spend of ₹${SEGMENT_THRESHOLDS.HIGH_VALUE_RUPEES.toLocaleString("en-IN")} or more`,
    },
    {
      slug: SEGMENT_SLUGS.VIP,
      name: "VIP",
      description: `Lifetime spend of ₹${SEGMENT_THRESHOLDS.VIP_RUPEES.toLocaleString("en-IN")} or more`,
    },
  ];

  for (const segment of customerSegments) {
    const fields = { name: segment.name, description: segment.description, segmentType: segment.slug };
    await prisma.customerSegment.upsert({
      where: { slug: segment.slug },
      update: fields,
      create: { slug: segment.slug, ...fields },
    });
  }
  console.log("  Seeded customer segments");

  if (await prisma.auditLog.findFirst({ where: SEEDED })) {
    console.log("Starting data is already in this database: left as it is.");
    return;
  }

  // ── Categories ──
  const category = (
    slug: string,
    name: string,
    sortOrder: number,
    parentId?: string
  ) =>
    prisma.category.upsert({
      where: { slug },
      update: {},
      create: { name, slug, sortOrder, parentId },
    });

  const plants = await category("plants", "Plants", 1);
  const indoorPlants = await category("indoor-plants", "Indoor Plants", 1, plants.id);
  const outdoorPlants = await category("outdoor-plants", "Outdoor Plants", 2, plants.id);
  const floweringPlants = await category("flowering-plants", "Flowering Plants", 3, plants.id);
  const succulents = await category("succulents", "Succulents & Cacti", 4, plants.id);
  const palms = await category("palms", "Palms", 5, plants.id);
  const bonsai = await category("bonsai", "Bonsai", 6, plants.id);
  const pots = await category("pots-planters", "Pots & Planters", 2);
  const ceramicPots = await category("ceramic-pots", "Ceramic Pots", 1, pots.id);
  await category("plastic-pots", "Plastic Pots", 2, pots.id);
  await category("gardening-supplies", "Gardening Supplies", 3);
  const plantCare = await category("plant-care", "Plant Care", 4);
  console.log("  Seeded categories");

  // ── Size standards (PRD §3.2) ──
  // Illustrative bands from the PRD; the owner sets the real ones per
  // category. Height is soil surface to highest point, pot excluded.
  const MEASURE = "Soil surface to the tallest point, pot excluded";
  const band = (categoryId: string, label: string, heightMinCm: number, heightMaxCm: number) =>
    prisma.sizeStandard.upsert({
      where: { categoryId_label: { categoryId, label } },
      update: { heightMinCm, heightMaxCm },
      create: { categoryId, label, heightMinCm, heightMaxCm, measurementNote: MEASURE },
    });
  const indoorSmall = await band(indoorPlants.id, "Small", 20, 35);
  const indoorMedium = await band(indoorPlants.id, "Medium", 35, 60);
  const indoorLarge = await band(indoorPlants.id, "Large", 60, 100);
  const palmLarge = await band(palms.id, "Large", 120, 160);
  const sizeBands: Record<string, { id: string; heightMinCm: number; heightMaxCm: number }> = {
    "indoor:Small": indoorSmall,
    "indoor:Medium": indoorMedium,
    "indoor:Large": indoorLarge,
    "palm:Large": palmLarge,
  };
  console.log("  Seeded size standards");

  // ── Courier delivery fee ──
  // The unscoped global rule: applies when no nursery delivers locally.
  await upsertRule("courier-delivery-fee", {
    name: "Courier delivery fee",
    description: "₹99 when no nursery delivers locally and the order goes by courier",
    type: "DELIVERY_RULE",
    status: "ACTIVE",
    conditions: {},
    actions: { type: "SET_DELIVERY_FEE", value: 99 },
    priority: 10,
    stackingStrategy: "STACK",
    visibility: "HIDDEN",
    updatedBy: "seed",
  });

  // ── Geocodes ──
  // So coverage works before (or without) a Maps lookup: H3 matching needs a
  // point for the pincode.
  const pins: Array<[string, number, number, string, string]> = [
    ["825301", 23.9925, 85.3637, "Hazaribagh", "Jharkhand"],
    ["825302", 23.9700, 85.3500, "Hazaribagh", "Jharkhand"],
    ["834001", 23.3441, 85.3096, "Ranchi", "Jharkhand"],
    ["834008", 23.4300, 85.3300, "Ranchi", "Jharkhand"],
    ["560001", 12.9716, 77.5946, "Bengaluru", "Karnataka"],
    ["744301", 9.1500, 92.8200, "Car Nicobar", "Andaman and Nicobar Islands"],
  ];
  for (const [pincode, lat, lng, city, state] of pins) {
    const fields = { lat, lng, city, state, h3Cell: cellForPoint(lat, lng, DEFAULT_H3_RESOLUTION) };
    await prisma.pincodeGeo.upsert({ where: { pincode }, update: fields, create: { pincode, ...fields } });
  }

  // ── Markets ──
  const market = (slug: string, name: string, pincodes: string[], sortOrder: number) =>
    prisma.market.upsert({
      where: { slug },
      update: { name, pincodes },
      create: { slug, name, pincodes, sortOrder },
    });
  const hazaribagh = await market("hazaribagh", "Hazaribagh", ["825301", "825302", "825303"], 1);
  const ranchi = await market("ranchi", "Ranchi", ["834001", "834002", "834006", "834008"], 2);
  console.log("  Seeded markets (Hazaribagh, Ranchi)");

  // ── Outlets ──
  type OutletSeed = Omit<Prisma.OutletCreateInput, "id"> & { id: string };
  const outlet = (data: OutletSeed) =>
    prisma.outlet.upsert({ where: { id: data.id }, update: data, create: data });

  const pnHazaribagh = await outlet({
    id: "pn-hazaribagh",
    slug: "peace-nursery-hazaribag",
    name: "Peace Nursery Hazaribag",
    type: "OWN",
    status: "ACTIVE",
    legalName: "Peace Nursery",
    addressLine1: "Near Canary Hill",
    city: "Hazaribagh",
    state: "Jharkhand",
    pincode: "825301",
    latitude: 23.9925,
    longitude: 85.3637,
    operatingHours: "9:00 AM - 7:00 PM",
    codEnabled: true,
    courierEnabled: true,
    courierEtaDaysMin: 4,
    courierEtaDaysMax: 6,
    // Andaman & Nicobar, and Lakshadweep: no courier service for live plants.
    courierExcludedPrefixes: ["744", "68255"],
  });
  const pnRanchi = await outlet({
    id: "pn-ranchi",
    slug: "peace-nursery-ranchi",
    name: "Peace Nursery Ranchi",
    type: "OWN",
    status: "ACTIVE",
    legalName: "Peace Nursery",
    addressLine1: "Main Road",
    city: "Ranchi",
    state: "Jharkhand",
    pincode: "834001",
    latitude: 23.3441,
    longitude: 85.3096,
    operatingHours: "9:00 AM - 7:00 PM",
    codEnabled: true,
  });
  const greenLeaf = await outlet({
    id: "green-leaf",
    slug: "green-leaf-nursery",
    name: "Green Leaf Nursery",
    type: "PARTNER",
    status: "ACTIVE",
    legalName: "Green Leaf Nursery",
    addressLine1: "Korra Chowk",
    city: "Hazaribagh",
    state: "Jharkhand",
    pincode: "825301",
    latitude: 24.0100,
    longitude: 85.3800,
    operatingHours: "8:00 AM - 6:00 PM",
  });
  const bloomGarden = await outlet({
    id: "bloom-garden",
    slug: "bloom-garden",
    name: "Bloom Garden",
    type: "PARTNER",
    status: "ACTIVE",
    legalName: "Bloom Garden",
    addressLine1: "Kanke Road",
    city: "Ranchi",
    state: "Jharkhand",
    pincode: "834008",
    latitude: 23.4300,
    longitude: 85.3300,
    operatingHours: "8:00 AM - 7:00 PM",
  });
  console.log("  Seeded outlets (Hazaribag, Ranchi, Green Leaf, Bloom Garden)");

  // ── Service areas ──
  const area = async (
    id: string,
    outletId: string,
    name: string,
    centre: { lat: number; lng: number },
    radiusKm: number,
    pincodes: string[],
    etaDaysMin: number,
    etaDaysMax: number
  ) => {
    const data = {
      outletId,
      name,
      mode: "RADIUS",
      pincodes,
      radiusKm,
      centerLat: centre.lat,
      centerLng: centre.lng,
      h3Cells: cellsCoveringDisk(centre.lat, centre.lng, radiusKm, DEFAULT_H3_RESOLUTION),
      h3Resolution: DEFAULT_H3_RESOLUTION,
      etaDaysMin,
      etaDaysMax,
    };
    await prisma.serviceArea.upsert({ where: { id }, update: data, create: { id, ...data } });
  };
  await area("area-pn-hzb", pnHazaribagh.id, "Hazaribagh town", { lat: 23.9925, lng: 85.3637 }, 15, ["825301", "825302", "825303"], 1, 2);
  await area("area-pn-ranchi", pnRanchi.id, "Ranchi city", { lat: 23.3441, lng: 85.3096 }, 12, ["834001", "834002"], 1, 2);
  await area("area-green-leaf", greenLeaf.id, "Hazaribagh north", { lat: 24.0100, lng: 85.3800 }, 8, ["825301", "825302"], 2, 3);
  await area("area-bloom", bloomGarden.id, "Kanke and around", { lat: 23.4300, lng: 85.3300 }, 10, ["834008", "834006"], 2, 3);
  console.log("  Seeded service areas");

  // ── Platform products ──
  // `price` is the national price; `markets` are the city prices. `bands`
  // ties a variant to its size standard.
  type VariantSeed = {
    name: string;
    sku: string;
    price: number;
    band?: keyof typeof sizeBands;
    markets?: { hazaribagh?: number; ranchi?: number };
  };
  type ProductSeed = Omit<Prisma.ProductUncheckedCreateInput, "variants"> & {
    variants: VariantSeed[];
    categoryId: string;
  };

  const platformProducts: ProductSeed[] = [
    {
      name: "Snake Plant",
      slug: "snake-plant",
      wateringIntervalDays: 18,
      // petSafe follows the ASPCA toxic-plant list: sansevieria is toxic to
      // cats and dogs, and that is a claim worth getting right.
      lightNeed: "LOW",
      waterNeed: "LOW",
      environment: "INDOOR",
      difficulty: "BEGINNER",
      petSafe: false,
      description: "One of the most popular and hardy indoor plants. The Snake Plant (Sansevieria) is known for its striking vertical leaves and air-purifying qualities. Perfect for beginners and experienced plant parents alike.",
      shortDescription: "Hardy air-purifying indoor plant",
      careGuide: "Light: Low to bright indirect light\nWater: Every 2-3 weeks, let soil dry completely\nTemperature: 15-30°C\nHumidity: Average household humidity",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      isFeatured: true,
      variants: [
        { name: "Small (4 inch)", sku: "SNK-PLT-4", price: 299, band: "indoor:Small" },
        { name: "Medium (6 inch)", sku: "SNK-PLT-6", price: 499, band: "indoor:Medium" },
        { name: "Large (8 inch)", sku: "SNK-PLT-8", price: 799, band: "indoor:Large" },
      ],
      categoryId: indoorPlants.id,
    },
    {
      name: "Money Plant Golden",
      slug: "money-plant-golden",
      wateringIntervalDays: 7,
      lightNeed: "LOW",
      waterNeed: "MODERATE",
      environment: "INDOOR",
      difficulty: "BEGINNER",
      petSafe: false,
      description: "The Money Plant (Epipremnum aureum) is a fast-growing vine with heart-shaped leaves. Its golden-green foliage brings warmth to any space. Believed to bring prosperity and good fortune.",
      shortDescription: "Golden trailing vine for prosperity",
      careGuide: "Light: Indirect light to low light\nWater: Weekly, keep soil moist\nTemperature: 15-30°C\nHumidity: Average to high",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      isFeatured: true,
      variants: [
        { name: "Small (4 inch)", sku: "MNY-PLT-4", price: 199, band: "indoor:Small" },
        // ₹249 Hazaribagh, ₹269 Ranchi, ₹299 everywhere else.
        { name: "Medium (6 inch)", sku: "MNY-PLT-6", price: 299, band: "indoor:Medium", markets: { hazaribagh: 249, ranchi: 269 } },
      ],
      categoryId: indoorPlants.id,
    },
    {
      name: "Peace Lily",
      slug: "peace-lily",
      wateringIntervalDays: 5,
      lightNeed: "MEDIUM",
      waterNeed: "HIGH",
      environment: "INDOOR",
      difficulty: "BEGINNER",
      petSafe: false,
      description: "The Peace Lily (Spathiphyllum) is an elegant indoor plant with glossy dark green leaves and beautiful white blooms. One of the best air-purifying plants recommended by NASA.",
      shortDescription: "Elegant blooming air purifier",
      careGuide: "Light: Low to medium indirect light\nWater: Keep soil consistently moist\nTemperature: 18-27°C\nHumidity: High humidity preferred",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      isFeatured: true,
      variants: [
        { name: "Medium (6 inch)", sku: "PCE-LLY-6", price: 449, band: "indoor:Medium" },
        { name: "Large (8 inch)", sku: "PCE-LLY-8", price: 699, band: "indoor:Large" },
      ],
      categoryId: indoorPlants.id,
    },
    {
      name: "ZZ Plant",
      slug: "zz-plant",
      wateringIntervalDays: 18,
      lightNeed: "LOW",
      waterNeed: "LOW",
      environment: "INDOOR",
      difficulty: "BEGINNER",
      petSafe: false,
      description: "The ZZ Plant (Zamioculcas zamiifolia) is virtually indestructible with its thick, waxy dark green leaves. Perfect for low-light offices and rooms where other plants struggle.",
      shortDescription: "Low-maintenance office plant",
      careGuide: "Light: Low to bright indirect light\nWater: Every 2-3 weeks\nTemperature: 15-28°C\nHumidity: Tolerates dry air",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      variants: [{ name: "Medium (6 inch)", sku: "ZZ-PLT-6", price: 599, band: "indoor:Medium" }],
      categoryId: indoorPlants.id,
    },
    {
      name: "Jade Plant",
      slug: "jade-plant",
      wateringIntervalDays: 18,
      lightNeed: "BRIGHT_INDIRECT",
      waterNeed: "LOW",
      environment: "INDOOR",
      difficulty: "BEGINNER",
      petSafe: false,
      description: "The Jade Plant (Crassula ovata) is a beautiful succulent with thick, fleshy, oval-shaped leaves. Often called the 'money tree' or 'lucky plant', it symbolizes growth and renewal.",
      shortDescription: "Lucky succulent for your desk",
      careGuide: "Light: Bright direct or indirect light\nWater: Every 2-3 weeks, let soil dry\nTemperature: 15-25°C\nHumidity: Low to average",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      variants: [
        { name: "Small (4 inch)", sku: "JDE-PLT-4", price: 249 },
        { name: "Medium (6 inch)", sku: "JDE-PLT-6", price: 449 },
      ],
      categoryId: succulents.id,
    },
    {
      name: "Hibiscus",
      slug: "hibiscus",
      wateringIntervalDays: 3,
      lightNeed: "FULL_SUN",
      waterNeed: "HIGH",
      environment: "FULL_SUN",
      difficulty: "INTERMEDIATE",
      // Left unstated rather than guessed: sources disagree on hibiscus.
      petSafe: null,
      description: "The Hibiscus plant produces stunning trumpet-shaped flowers in vibrant colours. A popular outdoor plant that attracts butterflies and hummingbirds to your garden.",
      shortDescription: "Vibrant flowering garden plant",
      careGuide: "Light: Full sun (6+ hours)\nWater: Regular watering, keep soil moist\nTemperature: 20-35°C\nHumidity: High humidity preferred",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      variants: [
        { name: "Red (6 inch)", sku: "HBS-RED-6", price: 349 },
        { name: "Pink (6 inch)", sku: "HBS-PNK-6", price: 349 },
        { name: "Yellow (6 inch)", sku: "HBS-YLW-6", price: 399 },
      ],
      categoryId: floweringPlants.id,
    },
    {
      name: "Areca Palm",
      slug: "areca-palm",
      wateringIntervalDays: 4,
      lightNeed: "BRIGHT_INDIRECT",
      waterNeed: "MODERATE",
      environment: "INDOOR",
      difficulty: "INTERMEDIATE",
      // The ASPCA lists areca palm as non-toxic to cats and dogs.
      petSafe: true,
      description: "A tall, feathery indoor palm that softens a bare corner. Delivered potted and staked by a nursery near you — too tall and too easily bruised to travel by courier.",
      shortDescription: "Tall feathery palm for a bright corner",
      careGuide: "Light: Bright indirect light\nWater: When the top 2 cm of soil is dry\nTemperature: 18-30°C\nHumidity: Average to high",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      // Local delivery only.
      deliveryRestriction: "LOCAL_ONLY",
      variants: [
        { name: "Large (in 10 inch pot)", sku: "ARC-PLM-L", price: 1199, band: "palm:Large", markets: { hazaribagh: 1099, ranchi: 1149 } },
      ],
      categoryId: palms.id,
    },
    {
      name: "Ceramic Planter — Botanical Green",
      slug: "ceramic-planter-botanical-green",
      description: "A handcrafted ceramic planter in our signature Botanical Green colour. Features a drainage hole and matching saucer. Perfect for showcasing your favourite plants.",
      shortDescription: "Handcrafted planter in brand green",
      status: "PUBLISHED",
      productTypeId: typeId("pot"),
      isFeatured: true,
      variants: [
        { name: "Small (4 inch)", sku: "CER-GRN-4", price: 249 },
        { name: "Medium (6 inch)", sku: "CER-GRN-6", price: 349 },
        { name: "Large (8 inch)", sku: "CER-GRN-8", price: 599 },
      ],
      categoryId: ceramicPots.id,
    },
    {
      name: "Cocopeat Block",
      slug: "cocopeat-block",
      description: "Premium compressed cocopeat block that expands to 7-8 litres of growing medium. Excellent water retention, good aeration, and naturally antifungal.",
      shortDescription: "Premium growing medium",
      careGuide: "Soak in water for 30 minutes to expand. Mix with perlite for best results.",
      status: "PUBLISHED",
      productTypeId: typeId("plant-care"),
      variants: [
        { name: "1 Block (650g)", sku: "COCO-1", price: 99 },
        { name: "5 Blocks", sku: "COCO-5", price: 449 },
      ],
      categoryId: plantCare.id,
    },
    {
      name: "Neem Cake Fertilizer",
      slug: "neem-cake-fertilizer",
      description: "Organic neem cake fertilizer enriches soil with essential nutrients and acts as a natural pest repellent. Perfect for all types of plants.",
      shortDescription: "Organic fertilizer & pest repellent",
      status: "PUBLISHED",
      productTypeId: typeId("plant-care"),
      variants: [
        { name: "500g", sku: "NEEM-500", price: 149 },
        { name: "1kg", sku: "NEEM-1K", price: 249 },
      ],
      categoryId: plantCare.id,
    },
    {
      name: "Bougainvillea",
      slug: "bougainvillea",
      wateringIntervalDays: 10,
      lightNeed: "FULL_SUN",
      waterNeed: "MODERATE",
      environment: "FULL_SUN",
      difficulty: "INTERMEDIATE",
      petSafe: null,
      description: "The Bougainvillea is a showstopper outdoor plant known for cascades of colourful papery bracts. Drought-tolerant and perfect for Indian gardens and balconies.",
      shortDescription: "Colourful cascading outdoor beauty",
      careGuide: "Light: Full sun (6+ hours)\nWater: Moderate, drought-tolerant once established\nTemperature: 20-35°C\nSoil: Well-draining",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      variants: [
        { name: "Pink (8 inch)", sku: "BOU-PNK-8", price: 499 },
        { name: "Purple (8 inch)", sku: "BOU-PRP-8", price: 499 },
        { name: "Orange (8 inch)", sku: "BOU-ORG-8", price: 549 },
      ],
      categoryId: outdoorPlants.id,
    },
  ];

  // ── Outlet products ──
  const outletProducts: Array<ProductSeed & { ownerOutletId: string }> = [
    {
      name: "Juniper Bonsai",
      slug: "green-leaf-juniper-bonsai",
      kind: "OUTLET",
      ownerOutletId: greenLeaf.id,
      description: "A six-year-old juniper trained by the Green Leaf team, in a glazed bonsai tray.",
      shortDescription: "Six-year-old trained juniper",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      variants: [{ name: "One tree", sku: "GL-BONSAI-JUN", price: 1200 }],
      categoryId: bonsai.id,
    },
    {
      name: "Hand-painted Terracotta Pot",
      slug: "green-leaf-terracotta-pot",
      kind: "OUTLET",
      ownerOutletId: greenLeaf.id,
      description: "Terracotta pots painted by hand at Green Leaf. Each one is different.",
      shortDescription: "Painted by hand, one of a kind",
      status: "PUBLISHED",
      productTypeId: typeId("pot"),
      variants: [{ name: "6 inch", sku: "GL-TERRA-6", price: 450 }],
      categoryId: pots.id,
    },
    {
      name: "Phalaenopsis Orchid",
      slug: "bloom-garden-phalaenopsis-orchid",
      kind: "OUTLET",
      ownerOutletId: bloomGarden.id,
      description: "A flowering moth orchid in a clear pot, grown at Bloom Garden in Kanke.",
      shortDescription: "Flowering moth orchid",
      status: "PUBLISHED",
      productTypeId: typeId("plant"),
      variants: [{ name: "Two spikes", sku: "BG-ORCHID-2", price: 899 }],
      categoryId: floweringPlants.id,
    },
  ];

  const variantIds = new Map<string, string>();
  for (const productData of [...platformProducts, ...outletProducts]) {
    const { variants, categoryId, ...data } = productData;

    // Converge the copy and the commercial flags the seed owns; prices are
    // set below on the variants.
    const product = await prisma.product.upsert({
      where: { slug: data.slug },
      update: data,
      create: data,
    });

    await prisma.productCategory.upsert({
      where: { productId_categoryId: { productId: product.id, categoryId } },
      update: {},
      create: { productId: product.id, categoryId, isPrimary: true },
    });

    for (const [sortOrder, v] of variants.entries()) {
      const bandRow = v.band ? sizeBands[v.band] : undefined;
      const fields = {
        productId: product.id,
        name: v.name,
        price: v.price,
        comparePrice: null,
        sortOrder,
        sizeStandardId: bandRow?.id ?? null,
        heightMinCm: bandRow?.heightMinCm ?? null,
        heightMaxCm: bandRow?.heightMaxCm ?? null,
      };
      const variant = await prisma.productVariant.upsert({
        where: { sku: v.sku },
        update: fields,
        create: { sku: v.sku, ...fields },
      });
      variantIds.set(v.sku, variant.id);

      // City prices: one open row per market, replaced on re-seed.
      for (const [slug, price] of Object.entries(v.markets ?? {})) {
        const marketId = slug === "hazaribagh" ? hazaribagh.id : ranchi.id;
        await prisma.marketPrice.deleteMany({ where: { variantId: variant.id, marketId } });
        await prisma.marketPrice.create({
          data: { variantId: variant.id, marketId, price: price!, createdBy: "seed" },
        });
      }
    }
  }
  console.log(`  Seeded ${platformProducts.length} platform and ${outletProducts.length} outlet products`);

  // ── Stock ──
  // Own outlets and outlet products are APPROVED on creation; a partner
  // listing a platform product carries its supply price and review state.
  type StockSeed = {
    available: number;
    listingStatus?: string;
    supplyPrice?: number;
    actualHeightCm?: number;
  };
  const stock = async (outletId: string, sku: string, s: StockSeed) => {
    const variantId = variantIds.get(sku)!;
    const data = {
      available: s.available,
      reserved: 0,
      listingStatus: s.listingStatus ?? "APPROVED",
      supplyPrice: s.supplyPrice ?? null,
      actualHeightCm: s.actualHeightCm ?? null,
      confirmedAt: new Date(),
    };
    await prisma.inventory.upsert({
      where: { variantId_outletId: { variantId, outletId } },
      update: data,
      create: { variantId, outletId, ...data },
    });
  };

  // Hazaribag holds the whole platform catalogue.
  for (const p of platformProducts) {
    for (const v of p.variants) {
      await stock(pnHazaribagh.id, v.sku, { available: v.sku === "ARC-PLM-L" ? 1 : 25 });
    }
  }
  await stock(pnHazaribagh.id, "MNY-PLT-6", { available: 40 });

  // Ranchi: some pots and palms; Bloom Garden covers Money Plant there.
  await stock(pnRanchi.id, "MNY-PLT-6", { available: 0 });
  await stock(pnRanchi.id, "CER-GRN-6", { available: 10 });
  await stock(pnRanchi.id, "ARC-PLM-L", { available: 3 });
  await stock(pnRanchi.id, "SNK-PLT-4", { available: 5 });

  // Green Leaf: Money Plant at an approved supply price, its own products.
  await stock(greenLeaf.id, "MNY-PLT-6", { available: 10, supplyPrice: 150 });
  await stock(greenLeaf.id, "GL-BONSAI-JUN", { available: 3 });
  await stock(greenLeaf.id, "GL-TERRA-6", { available: 5 });

  // Bloom Garden: Money Plant approved; Areca Palm waiting for our review.
  await stock(bloomGarden.id, "MNY-PLT-6", { available: 8, supplyPrice: 165 });
  await stock(bloomGarden.id, "BG-ORCHID-2", { available: 6 });
  await stock(bloomGarden.id, "ARC-PLM-L", {
    available: 4,
    listingStatus: "PENDING",
    supplyPrice: 650,
    actualHeightCm: 140,
  });
  console.log("  Seeded stock and listings");

  // ── Collections ──
  const collection = (slug: string, name: string, description: string, sortOrder: number) =>
    prisma.collection.upsert({
      where: { slug },
      update: {},
      create: { name, slug, description, sortOrder },
    });
  const bedroomPlants = await collection("bedroom-plants", "Bedroom Plants", "Plants perfect for your bedroom — air purifying and low maintenance.", 1);
  const beginnerPicks = await collection("beginner-picks", "Beginner Picks", "Easy-to-care-for plants perfect for first-time plant parents.", 2);
  const under500 = await collection("under-500", "Plants Under ₹500", "Beautiful plants that don't break the bank.", 3);

  // Curated by hand, because at this size a human ordering beats any rule.
  const collectionMembership: { collection: { id: string }; slugs: string[] }[] = [
    { collection: bedroomPlants, slugs: ["snake-plant", "peace-lily", "zz-plant", "money-plant-golden"] },
    { collection: beginnerPicks, slugs: ["snake-plant", "zz-plant", "money-plant-golden", "jade-plant"] },
    { collection: under500, slugs: ["money-plant-golden", "jade-plant", "snake-plant", "hibiscus", "peace-lily", "bougainvillea"] },
  ];

  for (const { collection: c, slugs } of collectionMembership) {
    for (const [index, slug] of slugs.entries()) {
      const product = await prisma.product.findUnique({ where: { slug } });
      if (!product) continue;
      await prisma.collectionProduct.upsert({
        where: { collectionId_productId: { collectionId: c.id, productId: product.id } },
        update: { sortOrder: index },
        create: { collectionId: c.id, productId: product.id, sortOrder: index },
      });
    }
  }
  console.log("  Seeded collections and their products");

  // ── Commerce Rules ──
  //
  // Delivery fees belong to whoever delivers (plan §5): each outlet's local
  // fee is a DELIVERY_RULE scoped to that OUTLET, which matches when it is
  // the nearest outlet delivering to the customer. With no local outlet the
  // courier fee — the unscoped global rule — applies.
  const localFee = (slug: string, name: string, outletId: string, fee: number) =>
    upsertRule(
      slug,
      {
        name,
        description: `₹${fee} local delivery`,
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        conditions: {},
        actions: { type: "SET_DELIVERY_FEE", value: fee },
        priority: 100,
        stackingStrategy: "STACK",
        visibility: "HIDDEN",
        updatedBy: "seed",
      },
      [{ scopeType: "OUTLET", scopeId: outletId }]
    );
  await localFee("pn-hazaribagh-delivery-fee", "Peace Nursery Hazaribag delivery fee", pnHazaribagh.id, 40);
  await localFee("pn-ranchi-delivery-fee", "Peace Nursery Ranchi delivery fee", pnRanchi.id, 40);
  await localFee("green-leaf-delivery-fee", "Green Leaf delivery fee", greenLeaf.id, 30);
  await localFee("bloom-garden-delivery-fee", "Bloom Garden delivery fee", bloomGarden.id, 35);

  // Free-delivery thresholds (OVERRIDE so they beat SET_DELIVERY_FEE when met).
  // cart.subtotal condition values are paise.
  const freeAbove = (slug: string, name: string, outletId: string, rupees: number) =>
    upsertRule(
      slug,
      {
        name,
        description: `Free local delivery on orders ≥ ₹${rupees}`,
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        conditions: {
          operator: "AND",
          rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: rupees * 100 }],
        },
        actions: { type: "FREE_DELIVERY", value: 0 },
        priority: 110,
        stackingStrategy: "OVERRIDE",
        visibility: "AUTO_APPLIED",
        updatedBy: "seed",
      },
      [{ scopeType: "OUTLET", scopeId: outletId }]
    );
  await freeAbove("pn-hazaribagh-free-999", "Peace Nursery Hazaribag free delivery over 999", pnHazaribagh.id, 999);
  await freeAbove("green-leaf-free-1500", "Green Leaf free delivery over 1500", greenLeaf.id, 1500);

  // COUPON_RULE: Welcome Offer (platform-funded)
  const welcomeRule = await upsertRule("welcome-offer", {
    name: "Welcome Offer",
    description: "10% off for new customers (max ₹200), min cart ₹499",
    type: "COUPON_RULE",
    status: "ACTIVE",
    conditions: {
      operator: "AND",
      rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 49900 }],
    },
    actions: { type: "PERCENT_DISCOUNT", value: 10 },
    priority: 50,
    stackingStrategy: "STACK",
    visibility: "COUPON_REQUIRED",
    maximumDiscount: 200,
    usageLimit: 1000,
    perUserLimit: 1,
    updatedBy: "seed",
  });
  await prisma.couponCode.upsert({
    where: { code: "WELCOME10" },
    update: {},
    create: { code: "WELCOME10", ruleId: welcomeRule.id, caseInsensitive: true },
  });

  console.log("  Seeded commerce rules");

  // ── First accounts ──
  const admins = emails("SEED_SUPER_ADMINS");
  for (const email of admins) await giveRole(email, "SUPER_ADMIN", [null]);
  for (const email of emails("SEED_SHOP_OWNER")) await giveRole(email, "OUTLET_OWNER", [pnHazaribagh.id]);
  for (const email of emails("SEED_OTHER_SHOPS_OWNER")) {
    await giveRole(email, "OUTLET_OWNER", [pnRanchi.id, greenLeaf.id, bloomGarden.id]);
  }
  console.log(admins.length ? `  ${admins.length} Super Admins can now sign in with an email code` : "  No SEED_SUPER_ADMINS set: nobody can open /admin yet");

  // Last, so a run that failed halfway picks up where it stopped.
  await prisma.auditLog.create({ data: SEEDED });
  console.log("Database seeded successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
