/**
 * The brand's own words, in one place.
 *
 * Home's founder teaser and /our-story both read from here so the two cannot
 * drift into telling different stories. Everything below is copy, not data —
 * it is edited by hand, not by an admin, because it changes about once a year.
 *
 * ── Before launch, replace the marked placeholders ──
 * FOUNDER.name, FOUNDER.role and FOUNDER.portrait are placeholders. The
 * repo holds no founder record and none was invented here: a made-up name
 * and photograph on an About page is a lie a customer can catch. Everything
 * else is grounded in what the business actually is — a working nursery in
 * Hazaribagh, Jharkhand, growing what it sells, with standard delivery across
 * India and Quick delivery coming next for its own city.
 */

export const FOUNDER = {
  /** PLACEHOLDER — set to the real founder's name before launch. */
  name: "Our founder",
  /** PLACEHOLDER — e.g. "Founder, Peace Nursery". */
  role: "Founder, Peace Nursery",
  /**
   * PLACEHOLDER — path to a real portrait in /public, or null. Null renders
   * the Sage field the rest of the site uses for missing photography, which
   * is honest; a stock photo of a stranger is not.
   */
  portrait: null as string | null,
} as const;

export const STORY_HEADLINE = {
  lead: "Anyone can be a",
  emphasis: "plant parent",
} as const;

export const STORY_BODY = [
  "Peace Nursery grows in Hazaribagh, Jharkhand. Not a warehouse with a plant section — a nursery, where the stock is potted, hardened off and watered by the same people who pack it.",
  "That is the whole reason this shop is small. We list about ten things properly rather than ten thousand badly, because we can only vouch for what we have actually grown.",
] as const;

/**
 * Numbers a customer can check against the site itself. Nothing here is a
 * vanity metric, and nothing claims a scale the nursery does not have.
 */
export const STORY_STATS = [
  {
    value: "Hazaribagh",
    label: "Grown and packed at our nursery",
  },
  {
    value: "Grown, not resold",
    label: "Potted and hardened off on site",
  },
  {
    value: "3-step care",
    label: "Water, light, air — the whole method",
  },
] as const;

export const STORY_PRINCIPLES = [
  {
    title: "We sell what survives",
    body: "A plant that dies in three weeks is not a sale, it is a refund and a customer who decides they have a black thumb. We stock the ones that forgive a missed watering.",
  },
  {
    title: "The care does not stop at the door",
    body: "Every plant you buy can be added to My Plants, which remembers when it was last watered and tells you when it is due. Free, and it works for plants you bought elsewhere too.",
  },
  {
    title: "Local first, honestly",
    body: "We pack from our own nursery in Hazaribagh and give a straight answer about when your order will arrive — no invented same-day promises outside where we can keep them.",
  },
] as const;
