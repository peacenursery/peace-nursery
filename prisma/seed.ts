import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../generated/prisma/client";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "../lib/h3";
import { SEGMENT_SLUGS, SEGMENT_THRESHOLDS } from "../lib/constants";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

type SeedRuleFields = Omit<
  Prisma.CommerceRuleUncheckedCreateInput,
  "slug" | "createdBy" | "scopes"
>;

/**
 * Upsert a commerce rule from a single field definition.
 *
 * Every rule used to list its fields twice — once under `update`, once under
 * `create` — and the `update` branch carried only `conditions` and `actions`.
 * Two problems followed: the duplicated literals could drift apart, and
 * re-seeding reset a rule's conditions while leaving its priority, status,
 * visibility and stacking strategy at whatever they had drifted to. That
 * half-updated state is worse than either fully reseeding or not touching
 * the row at all.
 *
 * When `scopes` is passed, seed owns them: they are replaced on every run so
 * SERVICE_ZONE delivery fees cannot silently lose their scope after the first
 * create (relation create-only left that gap). Do not hang operator-only
 * scopes on these seeded slugs — re-seed will wipe them.
 */
async function upsertRule(
  slug: string,
  fields: SeedRuleFields,
  scopes?: Array<{ scopeType: string; scopeId: string; isExclusion?: boolean }>
) {
  const rule = await prisma.commerceRule.upsert({
    where: { slug },
    update: fields,
    create: {
      slug,
      createdBy: "seed",
      ...fields,
      ...(scopes
        ? {
            scopes: {
              create: scopes.map((s) => ({
                scopeType: s.scopeType,
                scopeId: s.scopeId,
                isExclusion: s.isExclusion ?? false,
              })),
            },
          }
        : {}),
    },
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

async function main() {
  console.log("Seeding database...");

  // ── Roles ──
  const roles = await Promise.all(
    [
      { name: "Super Admin", slug: "SUPER_ADMIN", description: "Full system access" },
      { name: "Admin", slug: "ADMIN", description: "Administrative access" },
      { name: "Catalogue Manager", slug: "CATALOGUE_MANAGER", description: "Manage products and categories" },
      { name: "Inventory Manager", slug: "INVENTORY_MANAGER", description: "Manage stock and fulfilment" },
      { name: "Order Manager", slug: "ORDER_MANAGER", description: "Manage orders and fulfilment" },
      { name: "Quick Operations", slug: "QUICK_OPERATIONS", description: "Quick commerce operations" },
      { name: "Delivery Manager", slug: "DELIVERY_MANAGER", description: "Manage delivery and riders" },
      { name: "Customer Support", slug: "CUSTOMER_SUPPORT", description: "Handle support tickets and chat" },
      { name: "Marketing Manager", slug: "MARKETING_MANAGER", description: "Coupons, promotions, campaigns" },
      { name: "Content Manager", slug: "CONTENT_MANAGER", description: "CMS and content management" },
      { name: "Finance Manager", slug: "FINANCE_MANAGER", description: "Payments, refunds, reconciliation" },
      { name: "Analyst", slug: "ANALYST", description: "Read-only analytics access" },
      { name: "Customer", slug: "CUSTOMER", description: "Default customer role" },
    ].map((role) =>
      prisma.role.upsert({
        where: { slug: role.slug },
        update: {},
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
    // `coupon:read` backs every /admin/rules page and action (getRules,
    // getRuleById, simulateCheckout, getRuleStats, …). It was never in this
    // list, so `hasPermission(_, "coupon", "read")` matched no Permission row
    // and `requirePermission("coupon", "read")` threw for everyone —
    // SUPER_ADMIN included — turning the whole rules/coupons section into a
    // 500.
    { resource: "coupon", action: "read" },
    { resource: "coupon", action: "create" },
    { resource: "coupon", action: "update" },
    { resource: "coupon", action: "delete" },
    { resource: "user", action: "read" },
    { resource: "user", action: "update" },
    { resource: "user", action: "suspend" },
    { resource: "quick", action: "zone_create" },
    { resource: "quick", action: "zone_update" },
    { resource: "quick", action: "inventory_update" },
    { resource: "support", action: "read" },
    { resource: "support", action: "reply" },
    // Content blocks are not settings — CONTENT_MANAGER needs to manage them
    // without also being handed the settings screen.
    { resource: "content", action: "read" },
    { resource: "content", action: "update" },
    { resource: "analytics", action: "read" },
    { resource: "settings", action: "read" },
    { resource: "settings", action: "update" },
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
  // Only SUPER_ADMIN was ever mapped. That was harmless while nothing read
  // these rows, but `requirePermission` now does, so every other staff role
  // would be able to reach the admin panel and do nothing inside it.
  //
  // Each role gets what its own name says it does, and nothing else. `"*"`
  // means every permission on that resource. This is a starting policy, not a
  // final one — it is the sort of thing an owner should review.
  const ROLE_PERMISSIONS: Record<string, Record<string, string[] | "*">> = {
    SUPER_ADMIN: {
      product: "*", category: "*", inventory: "*", order: "*", coupon: "*",
      user: "*", quick: "*", support: "*", analytics: "*", settings: "*",
      content: "*",
    },
    ADMIN: {
      product: "*", category: "*", inventory: "*", order: "*", coupon: "*",
      user: ["read", "update"], quick: "*", support: "*",
      analytics: "*", settings: ["read"], content: "*",
    },
    CATALOGUE_MANAGER: {
      product: "*", category: "*", inventory: ["read"], analytics: ["read"],
    },
    INVENTORY_MANAGER: {
      product: ["read"], inventory: "*", quick: ["inventory_update"],
      order: ["read"], analytics: ["read"],
    },
    ORDER_MANAGER: {
      order: ["read", "update", "cancel"], product: ["read"],
      inventory: ["read"], user: ["read"], analytics: ["read"],
    },
    QUICK_OPERATIONS: {
      quick: "*", order: ["read", "update"], inventory: ["read", "adjust"],
      product: ["read"],
    },
    DELIVERY_MANAGER: {
      order: ["read", "update"], quick: ["zone_update"], analytics: ["read"],
    },
    CUSTOMER_SUPPORT: {
      support: "*", order: ["read", "cancel"], user: ["read"],
      product: ["read"],
    },
    MARKETING_MANAGER: {
      coupon: "*", product: ["read", "update"], category: ["read"],
      analytics: ["read"], content: "*",
    },
    CONTENT_MANAGER: {
      product: ["read", "update"], category: ["read", "update"],
      analytics: ["read"], content: "*",
    },
    // Refunds are money leaving the business, so `order:refund` lives here
    // and in the two admin roles above it — nowhere else.
    FINANCE_MANAGER: {
      order: ["read", "refund"], coupon: ["read"], analytics: "*",
      settings: ["read"],
    },
    ANALYST: {
      analytics: "*", product: ["read"], order: ["read"], inventory: ["read"],
      user: ["read"],
    },
    // Not staff. Holding only this role fails `isAdminUser` anyway.
    CUSTOMER: {},
  };

  let mappingCount = 0;
  for (const role of roles) {
    const grants = ROLE_PERMISSIONS[role.slug] ?? {};

    for (const perm of permissions) {
      const allowed = grants[perm.resource];
      const granted =
        allowed === "*" || (Array.isArray(allowed) && allowed.includes(perm.action));
      if (!granted) continue;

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

  // ── Categories ──
  const plants = await prisma.category.upsert({
    where: { slug: "plants" },
    update: {},
    create: { name: "Plants", slug: "plants", sortOrder: 1 },
  });

  const indoorPlants = await prisma.category.upsert({
    where: { slug: "indoor-plants" },
    update: {},
    create: { name: "Indoor Plants", slug: "indoor-plants", parentId: plants.id, sortOrder: 1 },
  });

  const outdoorPlants = await prisma.category.upsert({
    where: { slug: "outdoor-plants" },
    update: {},
    create: { name: "Outdoor Plants", slug: "outdoor-plants", parentId: plants.id, sortOrder: 2 },
  });

  const floweringPlants = await prisma.category.upsert({
    where: { slug: "flowering-plants" },
    update: {},
    create: { name: "Flowering Plants", slug: "flowering-plants", parentId: plants.id, sortOrder: 3 },
  });

  const succulents = await prisma.category.upsert({
    where: { slug: "succulents" },
    update: {},
    create: { name: "Succulents & Cacti", slug: "succulents", parentId: plants.id, sortOrder: 4 },
  });

  const pots = await prisma.category.upsert({
    where: { slug: "pots-planters" },
    update: {},
    create: { name: "Pots & Planters", slug: "pots-planters", sortOrder: 2 },
  });

  const ceramicPots = await prisma.category.upsert({
    where: { slug: "ceramic-pots" },
    update: {},
    create: { name: "Ceramic Pots", slug: "ceramic-pots", parentId: pots.id, sortOrder: 1 },
  });

  const plasticPots = await prisma.category.upsert({
    where: { slug: "plastic-pots" },
    update: {},
    create: { name: "Plastic Pots", slug: "plastic-pots", parentId: pots.id, sortOrder: 2 },
  });

  const gardeningSup = await prisma.category.upsert({
    where: { slug: "gardening-supplies" },
    update: {},
    create: { name: "Gardening Supplies", slug: "gardening-supplies", sortOrder: 3 },
  });

  const plantCare = await prisma.category.upsert({
    where: { slug: "plant-care" },
    update: {},
    create: { name: "Plant Care", slug: "plant-care", sortOrder: 4 },
  });

  console.log("  Seeded categories");

  // ── Fulfilment Location ──
  const location = await prisma.fulfilmentLocation.upsert({
    where: { id: "peace-nursery-hzb" },
    update: {},
    create: {
      id: "peace-nursery-hzb",
      name: "Peace Nursery — Hazaribagh",
      type: "NURSERY",
      addressLine1: "Near Canary Hill",
      city: "Hazaribagh",
      state: "Jharkhand",
      pincode: "825301",
      latitude: 23.9925,
      longitude: 85.3637,
      operatingHours: "9:00 AM - 7:00 PM",
      isActive: true,
    },
  });
  console.log("  Seeded fulfilment location");

  // ── Service zones (fee ladder: HZB ₹20 → JH ₹30 → Bihar ₹35 → rest ₹50) ──
  // Coverage disks must not overlap. Hazaribagh (~10 km) sits well outside
  // Ranchi's (~40 km) and Patna's (~50 km) disks; exact HZB pincodes win
  // before H3 so city orders never fall into the Jharkhand zone.
  // Checkout fees come from DELIVERY_RULE scopes below — zone.deliveryFee is
  // the admin label / default, not a second fee engine.
  const HZB_ZONE = { lat: 23.9925, lng: 85.3637, radiusKm: 10 };
  const RANCHI_ZONE = { lat: 23.3441, lng: 85.3096, radiusKm: 40 };
  const PATNA_ZONE = { lat: 25.5941, lng: 85.1376, radiusKm: 50 };

  const hazaribaghZoneFields = {
    name: "Hazaribagh",
    city: "Hazaribagh",
    region: "Jharkhand",
    pincodes: ["825301", "825302", "825303"],
    radius: HZB_ZONE.radiusKm,
    isActive: true,
    operatingHours: "9:00 AM - 7:00 PM",
    minimumOrder: 199,
    deliveryFee: 20,
    freeDeliveryAbove: 299,
    // Quick UI is gated by QUICK_COMMERCE_ENABLED; keep the zone ready so
    // flipping the flag does not require re-seeding coverage.
    quickEnabled: true,
    fulfilmentLocationId: location.id,
    centerLat: HZB_ZONE.lat,
    centerLng: HZB_ZONE.lng,
    h3Resolution: DEFAULT_H3_RESOLUTION,
    h3Cells: cellsCoveringDisk(HZB_ZONE.lat, HZB_ZONE.lng, HZB_ZONE.radiusKm),
    coverageMode: "RADIUS",
    standardEtaDaysMin: 1,
    standardEtaDaysMax: 2,
    quickEtaMinutes: 45,
  };

  const jharkhandZoneFields = {
    name: "Jharkhand",
    city: "Ranchi",
    region: "Jharkhand",
    // Major JH pins outside Hazaribagh. Exact pins win before H3.
    pincodes: [
      "834001",
      "834002",
      "831001",
      "826001",
      "827001",
      "814112",
      "829122",
    ],
    radius: RANCHI_ZONE.radiusKm,
    isActive: true,
    operatingHours: "9:00 AM - 7:00 PM",
    minimumOrder: 199,
    deliveryFee: 30,
    freeDeliveryAbove: 499,
    quickEnabled: false,
    fulfilmentLocationId: location.id,
    centerLat: RANCHI_ZONE.lat,
    centerLng: RANCHI_ZONE.lng,
    h3Resolution: DEFAULT_H3_RESOLUTION,
    h3Cells: cellsCoveringDisk(
      RANCHI_ZONE.lat,
      RANCHI_ZONE.lng,
      RANCHI_ZONE.radiusKm
    ),
    coverageMode: "RADIUS",
    standardEtaDaysMin: 2,
    standardEtaDaysMax: 4,
    quickEtaMinutes: null as number | null,
  };

  const biharZoneFields = {
    name: "Bihar",
    city: "Patna",
    region: "Bihar",
    pincodes: ["800001", "800002", "800003", "823001", "842001"],
    radius: PATNA_ZONE.radiusKm,
    isActive: true,
    operatingHours: "9:00 AM - 7:00 PM",
    minimumOrder: 199,
    deliveryFee: 35,
    freeDeliveryAbove: 499,
    quickEnabled: false,
    fulfilmentLocationId: location.id,
    centerLat: PATNA_ZONE.lat,
    centerLng: PATNA_ZONE.lng,
    h3Resolution: DEFAULT_H3_RESOLUTION,
    h3Cells: cellsCoveringDisk(
      PATNA_ZONE.lat,
      PATNA_ZONE.lng,
      PATNA_ZONE.radiusKm
    ),
    coverageMode: "RADIUS",
    standardEtaDaysMin: 2,
    standardEtaDaysMax: 5,
    quickEtaMinutes: null as number | null,
  };

  await prisma.serviceZone.upsert({
    where: { id: "hzb-zone-a" },
    update: hazaribaghZoneFields,
    create: { id: "hzb-zone-a", ...hazaribaghZoneFields },
  });
  await prisma.serviceZone.upsert({
    where: { id: "jharkhand-zone" },
    update: jharkhandZoneFields,
    create: { id: "jharkhand-zone", ...jharkhandZoneFields },
  });
  await prisma.serviceZone.upsert({
    where: { id: "bihar-zone" },
    update: biharZoneFields,
    create: { id: "bihar-zone", ...biharZoneFields },
  });
  console.log("  Seeded service zones (Hazaribagh, Jharkhand, Bihar)");
  // ── Products ──
  const plantType = productTypes.find((pt) => pt.slug === "plant")!;
  const potType = productTypes.find((pt) => pt.slug === "pot")!;
  const careType = productTypes.find((pt) => pt.slug === "plant-care")!;

  const products = [
    {
      name: "Snake Plant",
      slug: "snake-plant",
      wateringIntervalDays: 18,
      // Care attributes are read off the careGuide text below rather than
      // invented, so the chips and the prose cannot contradict each other.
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
      productTypeId: plantType.id,
      standardEnabled: true,
      quickEnabled: true,
      isFeatured: true,
      variants: [
        { name: "Small (4 inch)", sku: "SNK-PLT-4", price: 299, quickPrice: 349 },
        { name: "Medium (6 inch)", sku: "SNK-PLT-6", price: 499, quickPrice: 549 },
        { name: "Large (8 inch)", sku: "SNK-PLT-8", price: 799, quickPrice: 899 },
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
      productTypeId: plantType.id,
      standardEnabled: true,
      quickEnabled: true,
      isFeatured: true,
      variants: [
        { name: "Small (4 inch)", sku: "MNY-PLT-4", price: 199, quickPrice: 229 },
        { name: "Medium (6 inch)", sku: "MNY-PLT-6", price: 349, quickPrice: 399 },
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
      productTypeId: plantType.id,
      standardEnabled: true,
      quickEnabled: true,
      isFeatured: true,
      variants: [
        { name: "Medium (6 inch)", sku: "PCE-LLY-6", price: 449, quickPrice: 499 },
        { name: "Large (8 inch)", sku: "PCE-LLY-8", price: 699, quickPrice: 799 },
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
      productTypeId: plantType.id,
      standardEnabled: true,
      quickEnabled: false,
      isFeatured: false,
      variants: [
        { name: "Medium (6 inch)", sku: "ZZ-PLT-6", price: 599, quickPrice: null },
      ],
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
      productTypeId: plantType.id,
      standardEnabled: true,
      quickEnabled: true,
      isFeatured: false,
      variants: [
        { name: "Small (4 inch)", sku: "JDE-PLT-4", price: 249, quickPrice: 299 },
        { name: "Medium (6 inch)", sku: "JDE-PLT-6", price: 449, quickPrice: 499 },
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
      // Left unstated rather than guessed: sources disagree on hibiscus, and
      // "not stated" is the honest answer where "safe" would be a claim.
      petSafe: null,
      description: "The Hibiscus plant produces stunning trumpet-shaped flowers in vibrant colours. A popular outdoor plant that attracts butterflies and hummingbirds to your garden.",
      shortDescription: "Vibrant flowering garden plant",
      careGuide: "Light: Full sun (6+ hours)\nWater: Regular watering, keep soil moist\nTemperature: 20-35°C\nHumidity: High humidity preferred",
      status: "PUBLISHED",
      productTypeId: plantType.id,
      standardEnabled: true,
      quickEnabled: false,
      isFeatured: false,
      variants: [
        { name: "Red (6 inch)", sku: "HBS-RED-6", price: 349, quickPrice: null },
        { name: "Pink (6 inch)", sku: "HBS-PNK-6", price: 349, quickPrice: null },
        { name: "Yellow (6 inch)", sku: "HBS-YLW-6", price: 399, quickPrice: null },
      ],
      categoryId: floweringPlants.id,
    },
    {
      name: "Ceramic Planter — Botanical Green",
      slug: "ceramic-planter-botanical-green",
      description: "A handcrafted ceramic planter in our signature Botanical Green colour. Features a drainage hole and matching saucer. Perfect for showcasing your favourite plants.",
      shortDescription: "Handcrafted planter in brand green",
      status: "PUBLISHED",
      productTypeId: potType.id,
      standardEnabled: true,
      quickEnabled: true,
      isFeatured: true,
      variants: [
        { name: "Small (4 inch)", sku: "CER-GRN-4", price: 399, quickPrice: 449 },
        { name: "Medium (6 inch)", sku: "CER-GRN-6", price: 599, quickPrice: 699 },
        { name: "Large (8 inch)", sku: "CER-GRN-8", price: 899, quickPrice: 999 },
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
      productTypeId: careType.id,
      standardEnabled: true,
      quickEnabled: true,
      isFeatured: false,
      variants: [
        { name: "1 Block (650g)", sku: "COCO-1", price: 99, quickPrice: 119 },
        { name: "5 Blocks", sku: "COCO-5", price: 449, quickPrice: 499 },
      ],
      categoryId: plantCare.id,
    },
    {
      name: "Neem Cake Fertilizer",
      slug: "neem-cake-fertilizer",
      description: "Organic neem cake fertilizer enriches soil with essential nutrients and acts as a natural pest repellent. Perfect for all types of plants.",
      shortDescription: "Organic fertilizer & pest repellent",
      status: "PUBLISHED",
      productTypeId: careType.id,
      standardEnabled: true,
      quickEnabled: true,
      isFeatured: false,
      variants: [
        { name: "500g", sku: "NEEM-500", price: 149, quickPrice: 179 },
        { name: "1kg", sku: "NEEM-1K", price: 249, quickPrice: 299 },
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
      productTypeId: plantType.id,
      standardEnabled: true,
      quickEnabled: false,
      isFeatured: false,
      variants: [
        { name: "Pink (8 inch)", sku: "BOU-PNK-8", price: 499, quickPrice: null },
        { name: "Purple (8 inch)", sku: "BOU-PRP-8", price: 499, quickPrice: null },
        { name: "Orange (8 inch)", sku: "BOU-ORG-8", price: 549, quickPrice: null },
      ],
      categoryId: outdoorPlants.id,
    },
  ];

  for (const productData of products) {
    const { variants, categoryId, ...data } = productData;

    const product = await prisma.product.upsert({
      where: { slug: data.slug },
      // Converge the catalogue copy the seed owns, rather than `update: {}`.
      // With an empty update, a column added after a database was first
      // seeded never lands on the existing rows — wateringIntervalDays was
      // silently null on all ten products until this was fixed. Pricing,
      // status and the Quick flags are deliberately NOT touched here: those
      // are operational settings an admin may have changed on purpose.
      update: {
        description: data.description,
        shortDescription: data.shortDescription,
        careGuide: data.careGuide,
        wateringIntervalDays:
          "wateringIntervalDays" in data ? data.wateringIntervalDays : null,
        // Same convergence rule as above: a pot or a bag of cocopeat has none
        // of these keys, and must end up with null rather than keeping a
        // value from an earlier run.
        lightNeed: "lightNeed" in data ? data.lightNeed : null,
        waterNeed: "waterNeed" in data ? data.waterNeed : null,
        environment: "environment" in data ? data.environment : null,
        difficulty: "difficulty" in data ? data.difficulty : null,
        petSafe: "petSafe" in data ? data.petSafe : null,
      },
      create: data,
    });

    // Create category mapping
    await prisma.productCategory.upsert({
      where: { productId_categoryId: { productId: product.id, categoryId } },
      update: {},
      create: { productId: product.id, categoryId, isPrimary: true },
    });

    // Create variants + inventory
    for (const v of variants) {
      const variant = await prisma.productVariant.upsert({
        where: { sku: v.sku },
        update: {},
        create: {
          productId: product.id,
          name: v.name,
          sku: v.sku,
          price: v.price,
          quickPrice: v.quickPrice ?? null,
          comparePrice: Math.round(v.price * 1.2),
        },
      });

      await prisma.inventory.upsert({
        where: {
          variantId_fulfilmentLocationId: {
            variantId: variant.id,
            fulfilmentLocationId: location.id,
          },
        },
        update: {},
        create: {
          variantId: variant.id,
          fulfilmentLocationId: location.id,
          available: Math.floor(Math.random() * 50) + 5,
          lowStockThreshold: 5,
        },
      });
    }
  }
  console.log(`  Seeded ${products.length} products with variants and inventory`);

  // ── Quick assortment ──
  // `Product.quickEnabled` is only the master switch. A product also has to be
  // in a zone's assortment (ProductQuickZone) before it can show a Quick badge
  // or be bought on the Quick path — see resolveQuickBadgeAvailability.
  //
  // The seed created a Quick-enabled zone and seven Quick-enabled products but
  // never linked them, so a freshly seeded install had Quick switched on
  // everywhere and available nowhere: every gate passed except the assortment,
  // and every product reported "not stocked in your area".
  const quickProducts = await prisma.product.findMany({
    where: { quickEnabled: true, status: "PUBLISHED" },
    select: { id: true },
  });

  for (const { id } of quickProducts) {
    await prisma.productQuickZone.upsert({
      where: {
        productId_serviceZoneId: { productId: id, serviceZoneId: "hzb-zone-a" },
      },
      update: {},
      create: { productId: id, serviceZoneId: "hzb-zone-a" },
    });
  }
  console.log(
    `  Assorted ${quickProducts.length} products into Hazaribagh Zone A for Quick`
  );

  // ── Collections ──
  const bedroomPlants = await prisma.collection.upsert({
    where: { slug: "bedroom-plants" },
    update: {},
    create: {
      name: "Bedroom Plants",
      slug: "bedroom-plants",
      description: "Plants perfect for your bedroom — air purifying and low maintenance.",
      sortOrder: 1,
      commerceMode: "BOTH",
    },
  });

  const beginnerPicks = await prisma.collection.upsert({
    where: { slug: "beginner-picks" },
    update: {},
    create: {
      name: "Beginner Picks",
      slug: "beginner-picks",
      description: "Easy-to-care-for plants perfect for first-time plant parents.",
      sortOrder: 2,
      commerceMode: "BOTH",
    },
  });

  const under500 = await prisma.collection.upsert({
    where: { slug: "under-500" },
    update: {},
    create: {
      name: "Plants Under ₹500",
      slug: "under-500",
      description: "Beautiful plants that don't break the bank.",
      sortOrder: 3,
      commerceMode: "BOTH",
    },
  });
  // Membership. Without this the three collections shipped empty — created,
  // active, and containing nothing — which is why `bedroomPlants`,
  // `beginnerPicks` and `under500` were assigned and never read. Each list is
  // curated to match the collection's own description rather than generated,
  // because at ten products a human ordering beats any rule.
  const collectionMembership: { collection: { id: string }; slugs: string[] }[] =
    [
      {
        collection: bedroomPlants,
        // Air-purifying and content in low light.
        slugs: ["snake-plant", "peace-lily", "zz-plant", "money-plant-golden"],
      },
      {
        collection: beginnerPicks,
        // Hardy, forgiving of a missed watering.
        slugs: ["snake-plant", "zz-plant", "money-plant-golden", "jade-plant"],
      },
      {
        collection: under500,
        // Verified against the seeded variant prices above: each of these has
        // a variant below ₹500.
        slugs: [
          "money-plant-golden",
          "jade-plant",
          "snake-plant",
          "hibiscus",
          "peace-lily",
          "bougainvillea",
        ],
      },
    ];

  for (const { collection, slugs } of collectionMembership) {
    for (const [index, slug] of slugs.entries()) {
      const product = await prisma.product.findUnique({ where: { slug } });
      if (!product) continue;

      await prisma.collectionProduct.upsert({
        where: {
          collectionId_productId: {
            collectionId: collection.id,
            productId: product.id,
          },
        },
        update: { sortOrder: index },
        create: {
          collectionId: collection.id,
          productId: product.id,
          sortOrder: index,
        },
      });
    }
  }

  console.log("  Seeded collections and their products");

  // ── Customer Segments ──
  // These describe the segments lib/segments.ts computes, so an admin
  // building a rule can see and pick them. The slug is the contract: the rule
  // engine matches `user.segments` against these exact values, so they come
  // from SEGMENT_SLUGS rather than being retyped here.
  const customerSegments = [
    {
      slug: SEGMENT_SLUGS.NEW_USER,
      name: "New Customer",
      description: "Has not completed an order yet",
    },
    {
      slug: SEGMENT_SLUGS.FIRST_ORDER,
      name: "First Order",
      description: "Exactly one completed order",
    },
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
    {
      slug: SEGMENT_SLUGS.QUICK_CUSTOMER,
      name: "Quick Customer",
      description: "Has placed at least one Peace Quick order",
    },
  ];

  for (const segment of customerSegments) {
    const fields = {
      name: segment.name,
      description: segment.description,
      segmentType: segment.slug,
    };
    await prisma.customerSegment.upsert({
      where: { slug: segment.slug },
      update: fields,
      create: { slug: segment.slug, ...fields },
    });
  }
  console.log("  Seeded customer segments");

  // ── Commerce Rules ──
  // Coupons live here too: a COUPON_RULE plus a CouponCode row. WELCOME10 and
  // QUICK50 are seeded at the bottom of this section.

  // PRICE_RULE: Quick Price Premium
  // ADJUST_PRICE is subtracted from the price by lib/commerce/pricing.ts, so
  // a NEGATIVE value is a surcharge. -50 therefore adds ₹50, which is what
  // "premium" means here. The admin builder surfaces this direction
  // explicitly so nobody "corrects" the sign and turns it into a giveaway.
  await upsertRule("quick-price-premium", {
    name: "Quick Price Premium",
    description: "Add ₹50 premium for Quick commerce in Hazaribagh",
    type: "PRICE_RULE",
    status: "ACTIVE",
    conditions: {
      operator: "AND",
      rules: [
        { field: "commerceMode", operator: "EQUALS", value: "QUICK" },
        { field: "location.city", operator: "EQUALS", value: "Hazaribagh" },
      ],
    },
    actions: { type: "ADJUST_PRICE", value: -50 },
    priority: 50,
    stackingStrategy: "STACK",
    commerceMode: "QUICK",
    visibility: "HIDDEN",
    updatedBy: "seed",
  });

  // DELIVERY_RULE fee ladder (checkout reads these, not zone.deliveryFee alone):
  //   Hazaribagh ₹20 → Jharkhand ₹30 → Bihar ₹35 → rest of India ₹50
  await upsertRule("global-default-delivery-fee", {
    name: "Rest of India delivery fee",
    description:
      "Base delivery fee (₹50) when no service zone matches the customer pincode",
    type: "DELIVERY_RULE",
    status: "ACTIVE",
    conditions: {},
    actions: { type: "SET_DELIVERY_FEE", value: 50 },
    priority: 10,
    stackingStrategy: "STACK",
    visibility: "HIDDEN",
    updatedBy: "seed",
  });

  await upsertRule(
    "hazaribagh-delivery-fee",
    {
      name: "Hazaribagh delivery fee",
      description: "₹20 delivery inside the Hazaribagh service zone",
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      conditions: {},
      actions: { type: "SET_DELIVERY_FEE", value: 20 },
      priority: 100,
      stackingStrategy: "STACK",
      visibility: "HIDDEN",
      updatedBy: "seed",
    },
    [{ scopeType: "SERVICE_ZONE", scopeId: "hzb-zone-a" }]
  );

  await upsertRule(
    "jharkhand-delivery-fee",
    {
      name: "Jharkhand delivery fee",
      description: "₹30 delivery inside the Jharkhand service zone",
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      conditions: {},
      actions: { type: "SET_DELIVERY_FEE", value: 30 },
      priority: 80,
      stackingStrategy: "STACK",
      visibility: "HIDDEN",
      updatedBy: "seed",
    },
    [{ scopeType: "SERVICE_ZONE", scopeId: "jharkhand-zone" }]
  );

  await upsertRule(
    "bihar-delivery-fee",
    {
      name: "Bihar delivery fee",
      description: "₹35 delivery inside the Bihar service zone",
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      conditions: {},
      actions: { type: "SET_DELIVERY_FEE", value: 35 },
      priority: 80,
      stackingStrategy: "STACK",
      visibility: "HIDDEN",
      updatedBy: "seed",
    },
    [{ scopeType: "SERVICE_ZONE", scopeId: "bihar-zone" }]
  );

  // Free-delivery thresholds (OVERRIDE so they beat SET_DELIVERY_FEE when met)
  await upsertRule(
    "hazaribagh-free-delivery-299",
    {
      name: "Hazaribagh free delivery 299",
      description: "Free delivery on Hazaribagh orders ≥ ₹299",
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      conditions: {
        operator: "AND",
        rules: [
          {
            field: "cart.subtotal",
            operator: "GREATER_THAN_OR_EQUAL",
            value: 29900,
          },
        ],
      },
      actions: { type: "FREE_DELIVERY", value: 0 },
      priority: 110,
      stackingStrategy: "OVERRIDE",
      visibility: "AUTO_APPLIED",
      updatedBy: "seed",
    },
    [{ scopeType: "SERVICE_ZONE", scopeId: "hzb-zone-a" }]
  );

  await upsertRule("standard-free-delivery-499", {
    name: "Free delivery 499",
    description: "Free delivery on orders ≥ ₹499 (any zone / rest of India)",
    type: "DELIVERY_RULE",
    status: "ACTIVE",
    conditions: {
      operator: "AND",
      rules: [
        {
          field: "cart.subtotal",
          operator: "GREATER_THAN_OR_EQUAL",
          value: 49900,
        },
      ],
    },
    actions: { type: "FREE_DELIVERY", value: 0 },
    priority: 60,
    stackingStrategy: "OVERRIDE",
    visibility: "AUTO_APPLIED",
    updatedBy: "seed",
  });

  // Kept for when QUICK_COMMERCE_ENABLED flips on — scoped to Hazaribagh.
  await upsertRule(
    "hazaribagh-quick-free-delivery",
    {
      name: "Hazaribagh Quick Free Delivery",
      description: "Free delivery for Quick orders ≥ ₹299 in Hazaribagh",
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      conditions: {
        operator: "AND",
        rules: [
          { field: "commerceMode", operator: "EQUALS", value: "QUICK" },
          {
            field: "cart.subtotal",
            operator: "GREATER_THAN_OR_EQUAL",
            value: 29900,
          },
        ],
      },
      actions: { type: "FREE_DELIVERY", value: 0 },
      priority: 120,
      stackingStrategy: "OVERRIDE",
      commerceMode: "QUICK",
      visibility: "AUTO_APPLIED",
      updatedBy: "seed",
    },
    [{ scopeType: "SERVICE_ZONE", scopeId: "hzb-zone-a" }]
  );
  // PROMOTION_RULE: Plant Care 15% Off Quick
  await upsertRule(
    "plant-care-15-off-quick",
    {
      name: "Plant Care 15% Off Quick",
      description: "15% off Plant Care products on Quick orders (max ₹150)",
      type: "PROMOTION_RULE",
      status: "ACTIVE",
      conditions: {
        operator: "AND",
        rules: [{ field: "commerceMode", operator: "EQUALS", value: "QUICK" }],
      },
      actions: { type: "PERCENT_DISCOUNT", value: 15 },
      priority: 70,
      stackingStrategy: "STACK",
      commerceMode: "QUICK",
      visibility: "VISIBLE",
      // Caps live on the rule COLUMN in rupees — every consumer reads
      // rule.maximumDiscount, never action.maximumDiscount.
      maximumDiscount: 150,
      updatedBy: "seed",
    },
    [{ scopeType: "CATEGORY", scopeId: plantCare.id }]
  );

  // COUPON_RULE: Welcome Offer
  const welcomeRule = await upsertRule("welcome-offer", {
    name: "Welcome Offer",
    description: "10% off for new customers (max ₹200), min cart ₹499",
    type: "COUPON_RULE",
    status: "ACTIVE",
    conditions: {
      operator: "AND",
      rules: [
        { field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 49900 },
      ],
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
    create: {
      code: "WELCOME10",
      ruleId: welcomeRule.id,
      caseInsensitive: true,
    },
  });

  // COUPON_RULE: Quick 50 Off
  const quick50Rule = await upsertRule("quick-50-off", {
    name: "Quick 50 Off",
    description: "Flat ₹50 off on Quick orders ≥ ₹299",
    type: "COUPON_RULE",
    status: "ACTIVE",
    conditions: {
      operator: "AND",
      rules: [
        { field: "commerceMode", operator: "EQUALS", value: "QUICK" },
        { field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 29900 },
      ],
    },
    actions: { type: "FLAT_DISCOUNT", value: 50 },
    priority: 50,
    stackingStrategy: "STACK",
    commerceMode: "QUICK",
    visibility: "COUPON_REQUIRED",
    usageLimit: 500,
    perUserLimit: 2,
    updatedBy: "seed",
  });
  await prisma.couponCode.upsert({
    where: { code: "QUICK50" },
    update: {},
    create: {
      code: "QUICK50",
      ruleId: quick50Rule.id,
      caseInsensitive: true,
    },
  });

  console.log("  Seeded commerce rules");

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
