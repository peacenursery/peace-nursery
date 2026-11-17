import "dotenv/config";
import { existsSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { cellForPoint, cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "../lib/h3";
import { mergeHomeContent, type HomeContent } from "../lib/home-content";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

/**
 * Demo data on top of prisma/seed.ts: three partner nurseries in cities the
 * scenario world doesn't use (so §15 scenarios and smoke tests are
 * untouched), their own products, and a photo on every catalogue product.
 *
 * Photos live in public/demo (Wikimedia Commons, for local testing only).
 * Run after the main seed: `bun prisma/seed-demo.ts`. Re-running converges.
 */

type DemoProduct = {
  slug: string;
  name: string;
  category: string;
  type: string;
  short: string;
  description: string;
  variants: Array<{ name: string; sku: string; price: number; stock: number }>;
};

type Nursery = {
  id: string;
  slug: string;
  name: string;
  about: string;
  address: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  hours: string;
  /** Platform SKUs this nursery also stocks, at its supply price. */
  listings: Array<{ sku: string; stock: number; supplyPrice: number }>;
  products: DemoProduct[];
};

const nurseries: Nursery[] = [
  {
    id: "demo-steel-city",
    slug: "steel-city-greens",
    name: "Steel City Greens",
    about: "Big indoor foliage and statement plants, grown under shade nets in Sonari since 2009.",
    address: "Sonari Main Road",
    city: "Jamshedpur",
    pincode: "831001",
    lat: 22.8046,
    lng: 86.2029,
    hours: "8:00 AM - 7:00 PM",
    listings: [
      { sku: "SNK-PLT-6", stock: 12, supplyPrice: 320 },
      { sku: "MNY-PLT-6", stock: 20, supplyPrice: 160 },
      { sku: "PCE-LLY-6", stock: 8, supplyPrice: 290 },
    ],
    products: [
      {
        slug: "steel-city-rubber-plant",
        name: "Rubber Plant Burgundy",
        category: "indoor-plants",
        type: "plant",
        short: "Glossy dark leaves, easy indoors",
        description: "Ficus elastica with deep burgundy leaves. Wipe the leaves now and then and it rewards you with a new one every few weeks.",
        variants: [
          { name: "Medium (6 inch)", sku: "SCG-RUB-6", price: 549, stock: 10 },
          { name: "Large (10 inch)", sku: "SCG-RUB-10", price: 1299, stock: 4 },
        ],
      },
      {
        slug: "steel-city-fiddle-leaf-fig",
        name: "Fiddle Leaf Fig",
        category: "indoor-plants",
        type: "plant",
        short: "The big-leaf living room tree",
        description: "Ficus lyrata, about 3 feet tall. Wants a bright spot near a window and the same spot every day.",
        variants: [{ name: "Large (10 inch)", sku: "SCG-FIG-10", price: 1899, stock: 3 }],
      },
      {
        slug: "steel-city-aloe-vera",
        name: "Aloe Vera",
        category: "succulents",
        type: "plant",
        short: "Sunny-window succulent",
        description: "A healthy aloe in a 5 inch pot. Water once the soil is completely dry.",
        variants: [{ name: "Small (5 inch)", sku: "SCG-ALOE-5", price: 229, stock: 25 }],
      },
    ],
  },
  {
    id: "demo-coal-town",
    slug: "coal-town-nursery",
    name: "Coal Town Nursery",
    about: "Kitchen-garden and puja plants from Hirapur. Family run, three generations.",
    address: "Hirapur",
    city: "Dhanbad",
    pincode: "826001",
    lat: 23.7957,
    lng: 86.4304,
    hours: "7:00 AM - 6:00 PM",
    listings: [
      { sku: "HBS-RED-6", stock: 15, supplyPrice: 220 },
      { sku: "BOU-PNK-8", stock: 10, supplyPrice: 310 },
      { sku: "NEEM-1K", stock: 30, supplyPrice: 150 },
    ],
    products: [
      {
        slug: "coal-town-tulsi",
        name: "Rama Tulsi",
        category: "outdoor-plants",
        type: "plant",
        short: "Holy basil for the courtyard",
        description: "Ocimum tenuiflorum grown from our own seed. Loves morning sun; pinch the flower spikes to keep it bushy.",
        variants: [
          { name: "Small (5 inch)", sku: "CTN-TULSI-5", price: 149, stock: 40 },
          { name: "Medium (8 inch)", sku: "CTN-TULSI-8", price: 299, stock: 15 },
        ],
      },
      {
        slug: "coal-town-marigold",
        name: "African Marigold",
        category: "flowering-plants",
        type: "plant",
        short: "Orange blooms, festival ready",
        description: "Tagetes erecta already in bud. Full sun, water every other day.",
        variants: [{ name: "Pack of 4", sku: "CTN-MARI-4", price: 199, stock: 30 }],
      },
      {
        slug: "coal-town-curry-leaf",
        name: "Curry Leaf Plant",
        category: "outdoor-plants",
        type: "plant",
        short: "Fresh kadi patta at home",
        description: "Murraya koenigii, about a foot tall. Feed it monthly and harvest from the top.",
        variants: [{ name: "Medium (8 inch)", sku: "CTN-CURRY-8", price: 249, stock: 20 }],
      },
    ],
  },
  {
    id: "demo-bokaro",
    slug: "bokaro-plant-house",
    name: "Bokaro Plant House",
    about: "Cacti, roses and easy houseplants near City Park, Sector 4.",
    address: "Sector 4, near City Park",
    city: "Bokaro Steel City",
    pincode: "827001",
    lat: 23.6693,
    lng: 86.1511,
    hours: "9:00 AM - 8:00 PM",
    listings: [
      { sku: "JDE-PLT-4", stock: 18, supplyPrice: 160 },
      { sku: "ZZ-PLT-6", stock: 6, supplyPrice: 390 },
      { sku: "CER-GRN-6", stock: 12, supplyPrice: 210 },
    ],
    products: [
      {
        slug: "bokaro-cactus-trio",
        name: "Cactus Trio Bowl",
        category: "succulents",
        type: "plant",
        short: "Three cacti in one bowl",
        description: "Three slow-growing cacti planted together in a ceramic bowl. Water once a fortnight.",
        variants: [{ name: "One bowl", sku: "BPH-CACTUS-3", price: 499, stock: 12 }],
      },
      {
        slug: "bokaro-spider-plant",
        name: "Spider Plant",
        category: "indoor-plants",
        type: "plant",
        short: "Variegated, throws babies",
        description: "Chlorophytum comosum. Hang it or shelf it; it sends out baby plants you can pot up.",
        variants: [{ name: "Small (5 inch)", sku: "BPH-SPIDER-5", price: 199, stock: 20 }],
      },
      {
        slug: "bokaro-rose-plant",
        name: "Desi Red Rose",
        category: "flowering-plants",
        type: "plant",
        short: "Fragrant, flowers all year",
        description: "A grafted desi rose in a 10 inch pot, already flowering. Six hours of sun and a monthly feed.",
        variants: [{ name: "Large (10 inch)", sku: "BPH-ROSE-10", price: 449, stock: 10 }],
      },
    ],
  },
];

/** Products seeded by prisma/seed.ts that get a demo photo. */
const seededSlugs = [
  "snake-plant", "money-plant-golden", "peace-lily", "zz-plant", "jade-plant", "hibiscus",
  "areca-palm", "ceramic-planter-botanical-green", "cocopeat-block", "neem-cake-fertilizer",
  "bougainvillea", "green-leaf-juniper-bonsai", "green-leaf-terracotta-pot",
  "bloom-garden-phalaenopsis-orchid",
];

async function setPhoto(productId: string, slug: string, alt: string) {
  // Seed owns its photos (slug.jpg, then slug-2.jpg, slug-3.jpg… when
  // present); uploads made in admin are kept.
  const files = [`${slug}.jpg`, `${slug}-2.jpg`, `${slug}-3.jpg`, `${slug}-4.jpg`].filter((f) =>
    existsSync(`public/demo/products/${f}`)
  );
  await prisma.productMedia.deleteMany({ where: { productId, storageKey: "demo" } });
  await prisma.productMedia.createMany({
    data: files.map((f, sortOrder) => ({
      productId,
      url: `/demo/products/${f}`,
      storageKey: "demo",
      alt,
      sortOrder,
      isPrimary: sortOrder === 0,
    })),
  });
}

async function main() {
  const [plantType, categories] = await Promise.all([
    prisma.productType.findMany({ select: { id: true, slug: true } }),
    prisma.category.findMany({ where: { ownerOutletId: null }, select: { id: true, slug: true } }),
  ]);
  const typeId = (slug: string) => plantType.find((t) => t.slug === slug)!.id;
  const categoryId = (slug: string) => categories.find((c) => c.slug === slug)!.id;

  for (const n of nurseries) {
    const geo = { lat: n.lat, lng: n.lng, city: n.city, state: "Jharkhand", h3Cell: cellForPoint(n.lat, n.lng, DEFAULT_H3_RESOLUTION) };
    await prisma.pincodeGeo.upsert({ where: { pincode: n.pincode }, update: geo, create: { pincode: n.pincode, ...geo } });

    const marketSlug = n.city.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    await prisma.market.upsert({
      where: { slug: marketSlug },
      update: { name: n.city, pincodes: [n.pincode] },
      create: { slug: marketSlug, name: n.city, pincodes: [n.pincode], sortOrder: 10 },
    });

    const image = `/demo/outlets/${n.slug}.jpg`;
    const outlet = {
      slug: n.slug,
      name: n.name,
      type: "PARTNER",
      status: "ACTIVE",
      legalName: n.name,
      about: n.about,
      logo: image,
      banner: image,
      addressLine1: n.address,
      city: n.city,
      state: "Jharkhand",
      pincode: n.pincode,
      latitude: n.lat,
      longitude: n.lng,
      operatingHours: n.hours,
      email: `hello@${n.slug}.example`,
    };
    await prisma.outlet.upsert({ where: { id: n.id }, update: outlet, create: { id: n.id, ...outlet } });

    const area = {
      outletId: n.id,
      name: `${n.city} town`,
      mode: "RADIUS",
      pincodes: [n.pincode],
      radiusKm: 10,
      centerLat: n.lat,
      centerLng: n.lng,
      h3Cells: cellsCoveringDisk(n.lat, n.lng, 10, DEFAULT_H3_RESOLUTION),
      h3Resolution: DEFAULT_H3_RESOLUTION,
      etaDaysMin: 1,
      etaDaysMax: 2,
    };
    await prisma.serviceArea.upsert({ where: { id: `area-${n.id}` }, update: area, create: { id: `area-${n.id}`, ...area } });

    const stock = async (variantId: string, available: number, supplyPrice: number | null) => {
      const data = { available, reserved: 0, listingStatus: "APPROVED", supplyPrice, confirmedAt: new Date() };
      await prisma.inventory.upsert({
        where: { variantId_outletId: { variantId, outletId: n.id } },
        update: data,
        create: { variantId, outletId: n.id, ...data },
      });
    };

    for (const p of n.products) {
      const data = {
        name: p.name,
        slug: p.slug,
        kind: "OUTLET",
        ownerOutletId: n.id,
        description: p.description,
        shortDescription: p.short,
        status: "PUBLISHED",
        productTypeId: typeId(p.type),
      };
      const product = await prisma.product.upsert({ where: { slug: p.slug }, update: data, create: data });
      await prisma.productCategory.upsert({
        where: { productId_categoryId: { productId: product.id, categoryId: categoryId(p.category) } },
        update: {},
        create: { productId: product.id, categoryId: categoryId(p.category), isPrimary: true },
      });
      for (const [sortOrder, v] of p.variants.entries()) {
        const fields = { productId: product.id, name: v.name, price: v.price, comparePrice: Math.round(v.price * 1.2), sortOrder };
        const variant = await prisma.productVariant.upsert({ where: { sku: v.sku }, update: fields, create: { sku: v.sku, ...fields } });
        await stock(variant.id, v.stock, null);
      }
      await setPhoto(product.id, p.slug, p.name);
    }

    for (const l of n.listings) {
      const variant = await prisma.productVariant.findUnique({ where: { sku: l.sku }, select: { id: true } });
      if (!variant) throw new Error(`Run prisma/seed.ts first: ${l.sku} is missing`);
      await stock(variant.id, l.stock, l.supplyPrice);
    }
  }

  for (const slug of seededSlugs) {
    const product = await prisma.product.findUnique({ where: { slug }, select: { id: true, name: true } });
    if (product) await setPhoto(product.id, slug, product.name);
  }

  // Home page photos. They're admin content (/admin/content/home), so they
  // go into the stored block, merged over whatever is already there.
  const block = await prisma.contentBlock.findFirst({ where: { type: "HOME_PAGE", page: "home-settings" } });
  const stored = (block?.content ?? {}) as Partial<HomeContent>;
  const home = mergeHomeContent(stored);
  const tileImages = ["bedroom", "products/snake-plant", "budget", "products/ceramic-planter-botanical-green", "products/cocopeat-block"];
  const content: HomeContent = {
    ...home,
    hero: { ...home.hero, image: "/demo/scenes/hero.jpg" },
    vibes: {
      ...home.vibes,
      tiles: home.vibes.tiles.map((t, i) =>
        tileImages[i] ? { ...t, image: `/demo/${tileImages[i].includes("/") ? tileImages[i] : `scenes/${tileImages[i]}`}.jpg` } : t
      ),
    },
    quiz: { ...home.quiz, image: "/demo/scenes/quiz.jpg" },
    // A place, not a person: a stranger's face can't stand in for the founder.
    story: { ...home.story, portrait: "/demo/scenes/nursery.jpg" },
  };
  if (block) await prisma.contentBlock.update({ where: { id: block.id }, data: { content } });
  else await prisma.contentBlock.create({ data: { type: "HOME_PAGE", page: "home-settings", title: "Home page", content } });

  const collectionImages: Record<string, string> = {
    "bedroom-plants": "peace-lily",
    "beginner-picks": "zz-plant",
    "under-500": "jade-plant",
  };
  for (const [slug, photo] of Object.entries(collectionImages)) {
    await prisma.collection.updateMany({ where: { slug }, data: { image: `/demo/products/${photo}.jpg` } });
  }

  console.log(`Demo: ${nurseries.length} nurseries, ${nurseries.reduce((s, n) => s + n.products.length, 0)} of their products, photos on ${seededSlugs.length} catalogue products`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
