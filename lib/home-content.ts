import { z } from "zod";
import { FOUNDER, STORY_BODY, STORY_HEADLINE, STORY_STATS } from "@/lib/brand-story";

/**
 * Every word and image on the home page, editable from /admin/content/home.
 *
 * Stored as one ContentBlock (type HOME_PAGE, page "home-settings") whose
 * `content` JSON is a partial HomeContent. Each section is merged over these
 * defaults, so a missing or older saved shape still renders a whole page.
 * Product rows, prices, collections and delivery promises stay live data —
 * this holds the copy around them.
 */

export const HOME_SECTIONS = [
  "hero",
  "categories",
  "beginners",
  "near",
  "gallery",
  "story",
  "vibes",
  "reviews",
  "quiz",
  "care",
  "sizes",
  "trust",
  "collections",
] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

export const HOME_SECTION_LABELS: Record<HomeSection, string> = {
  hero: "Hero",
  categories: "Category rail",
  vibes: "Shop by vibe",
  collections: "Curated collections",
  beginners: "Beginner picks",
  near: "Near you",
  story: "Our story",
  reviews: "Customer reviews",
  quiz: "Plant match band",
  care: "Care guide",
  sizes: "Pot size guide",
  gallery: "From the nursery (photo strip)",
  trust: "After you order",
};

const text = (max: number) => z.string().trim().max(max);
// Relative paths or http(s) only — never `javascript:` from a CMS field.
const href = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || v.startsWith("/") || /^https?:\/\//i.test(v), "Links must start with / or https://");
const image = href;
const titleBody = z.object({ title: text(120), body: text(600) });

/** Parts of every page, not just this one: edited here, never hidden or moved. */
export const SITE_PARTS = { contact: "Phone, email and address", footer: "Top line and footer", seo: "Google and shared links" } as const;
export type SitePart = keyof typeof SITE_PARTS;

export const homeContentSchema = z.object({
  order: z.array(z.enum(HOME_SECTIONS)).max(HOME_SECTIONS.length),
  hidden: z.array(z.enum(HOME_SECTIONS)).max(HOME_SECTIONS.length),
  hero: z.object({
    badge: text(80),
    brand: text(60),
    headline: text(120),
    lede: text(400),
    image,
    /** Transparent plant cutouts standing on the hero's sage panel (R2 URLs). */
    plants: z.object({ main: image, hanging: image, side: image }),
    /** The words around the slowly turning seal beside the plants. */
    seal: text(60),
    primaryLabel: text(60),
    primaryHref: href,
    secondaryLabel: text(60),
    secondaryHref: href,
    promiseValue: text(30),
    promiseLabel: text(80),
    /** In place of an arrival date, until a pincode is set. */
    courierValue: text(30),
    courierLabel: text(80),
    pincodePrompt: text(80),
    /** Words under the counted numbers. Empty hides that number. */
    statProducts: text(60),
    statNurseries: text(60),
    statCities: text(60),
    /** Slug of the product on the card; empty picks a featured one. */
    spotlight: text(200),
  }),
  categories: z.object({
    title: text(120),
    /** Each keeps the drawing of its place in the row, unless it has an image. */
    tiles: z.array(z.object({ label: text(40), href, image })).max(8),
  }),
  near: z.object({
    title: text(120),
    /** `{nurseries}` becomes the names of the ones near the visitor. */
    localDescription: text(300),
    description: text(300),
    actionLabel: text(60),
  }),
  vibes: z.object({
    title: text(120),
    description: text(300),
    actionLabel: text(60),
    tileLabel: text(30),
    tiles: z
      .array(z.object({ eyebrow: text(60), title: text(80), href, image }))
      .max(5),
  }),
  collections: z.object({ title: text(120), actionLabel: text(60) }),
  beginners: z.object({
    title: text(120),
    description: text(300),
    collection: text(80),
    actionLabel: text(60),
  }),
  story: z.object({
    eyebrow: text(60),
    name: text(80),
    role: text(80),
    portrait: image,
    headlineLead: text(80),
    headlineEmphasis: text(60),
    body: text(2000),
    stats: z.array(z.object({ value: text(40), label: text(100) })).max(3),
    ctaLabel: text(60),
    ctaHref: href,
  }),
  quiz: z.object({
    title: text(120),
    body: text(400),
    ctaLabel: text(60),
    ctaHref: href,
    image,
    /** The little answers over the drawing; gone once there's an image. */
    answers: z.array(text(40)).max(3),
  }),
  care: z.object({
    eyebrow: text(60),
    title: text(120),
    description: text(300),
    pillars: z.array(titleBody).max(3),
    actionLabel: text(100),
    actionHref: href,
  }),
  sizes: z.object({
    title: text(120),
    lede: text(300),
    items: z
      .array(z.object({ name: text(30), range: text(30), summary: text(160), detail: text(500) }))
      .max(3),
  }),
  trust: z.object({ title: text(120), items: z.array(titleBody).max(3) }),
  reviews: z.object({ title: text(120), description: text(300) }),
  gallery: z.object({
    title: text(120),
    description: text(300),
    actionLabel: text(60),
    /** Our own photos. With none, the newest products' photos show. */
    photos: z.array(z.object({ image, caption: text(80), href })).max(6),
  }),
  contact: z.object({
    email: z.union([z.literal(""), z.email("Enter a full email address").max(200)]),
    phone: z.string().trim().regex(/^(\+?[\d\s-]{7,20})?$/, "Enter the phone number with digits only, like +91 98765 43210"),
    address: text(300),
  }),
  footer: z.object({
    topLine: text(60),
    tagline: text(120),
    blurb: text(300),
    note: text(120),
    columns: z
      .array(z.object({ heading: text(40), links: z.array(z.object({ label: text(40), href })).max(8) }))
      .max(3),
  }),
  seo: z.object({ title: text(80), description: text(200), image }),
});

export type HomeContent = z.infer<typeof homeContentSchema>;

export const HOME_DEFAULTS: HomeContent = {
  order: [...HOME_SECTIONS],
  // Off the page by default; one click in Content → Home brings it back.
  hidden: ["collections", "sizes"],
  hero: {
    badge: "Grown in Hazaribagh, Jharkhand",
    brand: "Peace Nursery",
    // *Stars* mark the words set in green.
    headline: "Your corner, but *quieter and greener*.",
    lede: "Plants, pots and the small things that make a room feel alive. Potted, packed and checked by the people who grew them.",
    image: "",
    plants: {
      main: "/assets/nature/peace-lily-potted-v2.png",
      hanging: "/assets/nature/pothos-vine-trailing.png",
      side: "/assets/nature/snake-plant-potted.png",
    },
    seal: "Grown in Hazaribagh · packed by hand · ",
    primaryLabel: "Find a plant for your corner",
    primaryHref: "/shop",
    secondaryLabel: "Not sure? Take the plant match",
    secondaryHref: "/plant-match",
    promiseValue: "Healthy",
    promiseLabel: "on arrival, or we replace it",
    courierValue: "Pan-India",
    courierLabel: "courier from our own nursery",
    pincodePrompt: "Set your pincode for a delivery date",
    statProducts: "plants, pots and care things",
    statNurseries: "nurseries growing them",
    statCities: "cities with local delivery",
    spotlight: "",
  },
  categories: {
    title: "What are you here for?",
    tiles: [
      { label: "Indoor plants", href: "/shop?category=indoor-plants", image: "" },
      { label: "Flowering", href: "/shop?category=flowering-plants", image: "" },
      { label: "Succulents", href: "/shop?category=succulents", image: "" },
      { label: "Outdoor", href: "/shop?category=outdoor-plants", image: "" },
      { label: "Pots", href: "/shop?category=pots-planters", image: "" },
      { label: "Ceramic", href: "/shop?category=ceramic-pots", image: "" },
      { label: "Soil & feed", href: "/shop?category=plant-care", image: "" },
      { label: "Tools", href: "/shop?category=gardening-supplies", image: "" },
    ],
  },
  near: {
    title: "Paas ki nursery se, *seedha ghar*.",
    localDescription: "From {nurseries}, delivered by their own people.",
    description: "Local nurseries deliver what they grow, usually within a day or two.",
    actionLabel: "See all near you",
  },
  vibes: {
    title: "Shop by vibe, not by botanical name",
    description: "Pick the corner you are trying to fix and we will name the plant.",
    actionLabel: "See everything",
    tileLabel: "Browse",
    tiles: [
      { eyebrow: "For the bedroom", title: "Quiet, leafy, low light", href: "/shop?collection=bedroom-plants", image: "" },
      { eyebrow: "First plant", title: "Hard to kill", href: "/shop?collection=beginner-picks", image: "" },
      { eyebrow: "Under ₹500", title: "Small spend, big change", href: "/shop?collection=under-500", image: "" },
      { eyebrow: "Pots & planters", title: "Give it a good home", href: "/shop?category=pots-planters", image: "" },
      { eyebrow: "Plant care", title: "Soil, feed, first aid", href: "/shop?category=plant-care", image: "" },
    ],
  },
  collections: { title: "Curated collections", actionLabel: "View all" },
  beginners: {
    title: "No thoughts, just leaves",
    description: "Every one of these survives a fortnight of neglect and a north-facing window.",
    collection: "beginner-picks",
    actionLabel: "All beginner picks",
  },
  story: {
    eyebrow: "Our story",
    name: FOUNDER.name,
    role: FOUNDER.role,
    portrait: FOUNDER.portrait ?? "",
    headlineLead: STORY_HEADLINE.lead,
    headlineEmphasis: STORY_HEADLINE.emphasis,
    body: STORY_BODY.join("\n\n"),
    stats: STORY_STATS.map((s) => ({ value: s.value, label: s.label })),
    ctaLabel: "Read our story",
    ctaHref: "/our-story",
  },
  quiz: {
    title: "Plant lene aaye, confuse ho gaye?",
    body: "Three questions about your light, your routine and whether a cat shares the room. We turn the answers into a shortlist you can buy from — no email required.",
    ctaLabel: "Take the plant match",
    ctaHref: "/plant-match",
    image: "",
    answers: ["Bright, no direct sun", "Waters on weekends", "A cat lives here"],
  },
  care: {
    eyebrow: "Plant care",
    title: "Keeping it alive: a guide",
    description: "Three things to get right. Everything else is detail.",
    pillars: [
      { title: "Water", body: "More plants die of kindness than neglect. Wait until the top inch of soil is dry, then water until it runs out of the bottom." },
      { title: "Light", body: "Bright but indirect suits nearly everything indoors. A north window in Hazaribagh still beats the middle of a room." },
      { title: "Air", body: "Still, dry air is what browns the leaf tips. Keep pots off the path of a cooler or a fan, and group them so they hold their own humidity." },
    ],
    actionLabel: "Something already going wrong? Ask Dr. Green",
    actionHref: "/services/diagnosis",
  },
  sizes: {
    title: "Size matters (for pots)",
    lede: "The right pot is the cheapest thing you can do for a plant’s health. Pick a size to see what it suits.",
    items: [
      { name: "Small", range: '4"–6"', summary: "Succulents, trailing vines and young plants.", detail: "Holds roughly half a litre of mix. Dries out fast, which suits anything that hates wet feet — and makes it the wrong home for a thirsty fern." },
      { name: "Medium", range: '6"–10"', summary: "Monstera, calathea, ferns and most shelf plants.", detail: "The size most indoor plants ship in and stay in for a year or two. Repot one step up, never three: a plant swimming in soil sits in water it cannot drink." },
      { name: "Large", range: '10" and up', summary: "Floor plants, statement palms and mature specimens.", detail: "Heavy once wet — put it where it will live before you fill it. Needs drainage and a saucer, and appreciates a stand so the floor stays dry." },
    ],
  },
  reviews: {
    title: "What our *customers* say",
    description: "Straight from the reviews on our product pages, unedited.",
  },
  gallery: {
    title: "A closer look at the *greenery*",
    description: "Straight from our catalogue, each one the way into its product page.",
    actionLabel: "Shop all plants",
    photos: [],
  },
  // Empty: the address and numbers set for the whole site (lib/contact-info.ts).
  contact: { email: "", phone: "", address: "" },
  footer: {
    topLine: "Grown in Hazaribagh",
    tagline: "Build your space with nature.",
    blurb: "A working nursery in Hazaribagh, Jharkhand, delivering plants, pots and the small things that make a room feel lived in.",
    note: "All prices in Indian rupees.",
    columns: [
      {
        heading: "Shop",
        links: [
          { href: "/shop", label: "All plants & pots" },
          { href: "/search", label: "Search" },
        ],
      },
      {
        heading: "Explore",
        links: [
          { href: "/our-story", label: "Our story" },
          { href: "/stores", label: "Our nurseries" },
          { href: "/plant-match", label: "Plant match" },
          { href: "/services/diagnosis", label: "Dr. Green diagnosis" },
          { href: "/contact", label: "Contact us" },
        ],
      },
      {
        heading: "Your account",
        links: [
          { href: "/account/orders", label: "Orders" },
          { href: "/account/wishlist", label: "Wishlist" },
          { href: "/account/plants", label: "My plants" },
          { href: "/account/points", label: "Peace Points" },
        ],
      },
    ],
  },
  seo: {
    title: "Peace Nursery — Modern Green Lifestyle",
    description: "Plants, pots and little things that make home feel more like yours. From Hazaribagh to your doorstep.",
    image: "",
  },
  trust: {
    title: "Order ke baad kya hota hai",
    items: [
      { title: "Packed by hand", body: "Everything is wrapped at the nursery in Hazaribagh, not pulled off a warehouse shelf." },
      { title: "Arrives sad? We sort it", body: "Open the order, send photos, and we will sort out a replacement or a refund." },
      { title: "We remind, you water", body: "Add a plant to My Plants and it tracks when that one is next due a drink." },
    ],
  },
};

/** Merge whatever is stored over the defaults, section by section. */
export function mergeHomeContent(raw: unknown): HomeContent {
  const stored = (raw && typeof raw === "object" ? raw : {}) as Partial<HomeContent>;
  const out = { ...HOME_DEFAULTS } as Record<string, unknown>;
  for (const key of Object.keys(HOME_DEFAULTS) as (keyof HomeContent)[]) {
    const value = stored[key];
    if (value === undefined) continue;
    out[key] = Array.isArray(value)
      ? value
      : { ...(HOME_DEFAULTS[key] as object), ...(value as object) };
  }
  const merged = out as HomeContent;
  // A section added after the content was saved still gets a place in line.
  // It goes in after the section it follows by default, not at the end.
  const order = merged.order.filter((s) => HOME_SECTIONS.includes(s));
  HOME_SECTIONS.forEach((s, i) => {
    if (order.includes(s)) return;
    const prev = HOME_SECTIONS.slice(0, i).reverse().find((p) => order.includes(p));
    order.splice(prev ? order.indexOf(prev) + 1 : 0, 0, s);
  });
  merged.order = order;
  return merged;
}
