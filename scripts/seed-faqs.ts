import { prisma } from "../lib/prisma";

/**
 * Seeds `Product.faqs` for the whole catalogue.
 *
 * The FAQ pipeline already existed end to end — the Json column, the admin
 * field-array editor, `parseFaqs`, the `ProductFaqs` renderer — and every one
 * of the ten products had an empty array in it. This writes the content.
 *
 * Voice, per Guide §40: a question may carry the joke, an answer never does.
 * Someone reading an FAQ is looking for a fact, usually because they are
 * about to spend money or are worried they will kill the thing. Every answer
 * below is plain, and every one is true of *this* business — nothing promises
 * a policy Peace Nursery does not have.
 *
 * Run: npx tsx scripts/seed-faqs.ts
 *      npx tsx scripts/seed-faqs.ts --force   (overwrite hand-edited FAQs)
 */

type Faq = { question: string; answer: string };

/**
 * Asked of everything in the shop, so written once.
 *
 * Deliberately silent on delivery *time*: that is zone-dependent and the
 * pincode checker on the same page answers it with real data. An FAQ that
 * says "3–5 days" would be a promise the delivery engine has not made.
 */
const UNIVERSAL: Faq[] = [
  {
    question: "How do you pack and ship this?",
    answer:
      "Everything is packed by hand at our nursery in Hazaribagh, not pulled off a warehouse shelf. Plants are wrapped so the soil stays put and the pot cannot tip. We reuse and recycle packing material wherever it will survive the journey.",
  },
  {
    question: "What if it arrives damaged?",
    answer:
      "Tell us within 48 hours. Open the order in your account, send photos of what turned up, and we will arrange a replacement or a refund. You do not need to send the plant back before we decide.",
  },
  {
    question: "When will it reach me?",
    answer:
      "It depends on your pincode. Enter it in the delivery checker on this page and you will get the real estimate for your area, including whether Quick delivery runs there.",
  },
];

/** Asked of anything alive. */
const LIVING: Faq[] = [
  {
    question: "Will it look exactly like the photo?",
    answer:
      "Close, but not identical. Every plant grows differently, so height, leaf count and shape vary between individuals. We photograph real stock at the size we ship, not a mature specimen.",
  },
];

const FAQS: Record<string, Faq[]> = {
  "snake-plant": [
    {
      question: "Will it survive me?",
      answer:
        "Almost certainly. A snake plant tolerates low light, dry air and being forgotten for weeks. The one thing that kills it is overwatering — water it every two to three weeks in summer and monthly in winter, and only when the soil is dry all the way through.",
    },
    {
      question: "How little light can it actually take?",
      answer:
        "It survives in a corner with no direct sun and grows faster near a bright window. Both are fine. It will not do well in a room with no windows at all.",
    },
    {
      question: "Is it safe around cats and dogs?",
      answer:
        "No. Snake plant is toxic to cats and dogs if chewed. Keep it on a shelf or in a room your pet does not use.",
    },
    {
      question: "Does it really clean the air?",
      answer:
        "Not in any amount you would notice. The famous NASA study used sealed chambers, not living rooms. Buy it because it looks good and is hard to kill.",
    },
  ],

  "zz-plant": [
    {
      question: "How long can I ignore it?",
      answer:
        "Two to three weeks between waterings is normal, and it will forgive longer. The rhizomes under the soil store water, which is why it copes with being forgotten.",
    },
    {
      question: "The leaves are turning yellow. What went wrong?",
      answer:
        "Almost always too much water. Stop watering, check the soil is drying between waterings, and make sure the pot drains. Yellowing from underwatering is rare and much slower.",
    },
    {
      question: "Is it safe around cats and dogs?",
      answer:
        "No. ZZ plant is toxic to cats and dogs if eaten. Wash your hands after repotting — the sap irritates skin.",
    },
    {
      question: "Will it grow in a bathroom or a dim hallway?",
      answer:
        "Yes. It handles low light better than almost anything else we sell. It grows slowly there, which is normal and not a problem.",
    },
  ],

  "peace-lily": [
    {
      question: "Why is it drooping again?",
      answer:
        "It is thirsty. A peace lily wilts dramatically when the soil dries out and stands back up within a few hours of watering. It is the most honest plant we sell — it tells you exactly what it needs.",
    },
    {
      question: "How much light does it want?",
      answer:
        "Medium, indirect. A spot a metre or two from a bright window is ideal. Direct afternoon sun scorches the leaves; deep shade means it survives but stops flowering.",
    },
    {
      question: "Why has it stopped flowering?",
      answer:
        "Usually not enough light. Move it closer to a window without putting it in direct sun. Feeding once a month through the growing season helps too.",
    },
    {
      question: "Is it safe around cats and dogs?",
      answer:
        "No. Peace lily is toxic to cats and dogs if chewed, and the sap can irritate skin and mouths. Keep it out of reach.",
    },
    {
      question: "The leaf tips are brown. Is it dying?",
      answer:
        "No. Brown tips are usually dry air or minerals in tap water. Keep it away from fans and coolers, and try leaving water out overnight before using it.",
    },
  ],

  "money-plant-golden": [
    {
      question: "Can I grow it in just water?",
      answer:
        "Yes. Cut below a node, put it in a jar of water, and change the water weekly. It will root and grow indefinitely. It grows faster in soil, but water works and looks good.",
    },
    {
      question: "How do I make it bushier instead of one long vine?",
      answer:
        "Pinch off the growing tips. Each cut makes the vine branch. Put the cuttings back into the same pot and it fills out from the base.",
    },
    {
      question: "Why are the new leaves losing their yellow marbling?",
      answer:
        "Not enough light. Golden money plant keeps its variegation in bright indirect light and reverts to plain green in a dim corner. Move it nearer a window.",
    },
    {
      question: "Is it safe around cats and dogs?",
      answer:
        "No. Money plant is toxic to cats and dogs if eaten, and it is a trailing vine, which puts it within easy reach. Hang it or shelve it high.",
    },
  ],

  "jade-plant": [
    {
      question: "How often does it need water?",
      answer:
        "Every two to three weeks in summer, and roughly monthly in winter. Wait until the soil is completely dry, then water thoroughly. Jade is a succulent — it stores water in its leaves and rots if kept damp.",
    },
    {
      question: "The leaves are falling off when I touch them. Why?",
      answer:
        "Usually overwatering. Wet soil makes the stems soft and the leaves drop. Let it dry out fully and cut back the watering. Dropped leaves can be laid on soil to grow into new plants.",
    },
    {
      question: "How much sun does it need?",
      answer:
        "Bright indirect light, and it will take a few hours of direct morning sun happily. In deep shade it stretches out and the stems go leggy.",
    },
    {
      question: "Is it safe around cats and dogs?",
      answer:
        "No. Jade is toxic to cats and dogs if eaten. Keep it somewhere they cannot reach.",
    },
  ],

  hibiscus: [
    {
      question: "How much sun does it need?",
      answer:
        "Full sun — at least four to six hours of direct light a day. On a shaded balcony it will grow leaves and produce almost no flowers.",
    },
    {
      question: "Buds keep dropping before they open. Why?",
      answer:
        "Usually the soil drying out between waterings, or the plant being moved. Hibiscus is thirsty in summer and may need water daily in a pot. Keep it in one spot once it settles.",
    },
    {
      question: "How do I get more flowers?",
      answer:
        "Full sun, water consistently, and feed every two weeks through the growing season with a fertiliser higher in potassium. Prune lightly after a flush of flowers to encourage the next one.",
    },
    {
      question: "Can I keep it indoors?",
      answer:
        "Not really. It needs more direct sun than an indoor spot gives. A balcony, terrace or garden is the right home for it.",
    },
  ],

  bougainvillea: [
    {
      question: "It has grown loads of leaves and no colour. What now?",
      answer:
        "Water it less. Bougainvillea flowers when it is slightly stressed — constant water and rich feeding give you a green bush. Let it dry out between waterings and keep it in full sun.",
    },
    {
      question: "How much sun does it need?",
      answer:
        "Full sun, at least six hours. It is a climber built for open, bright, hot positions and will not perform in shade.",
    },
    {
      question: "Does it need a support to climb?",
      answer:
        "It does if you want height. Tie the main canes to a trellis or railing while they are young. Left alone in a pot it grows as a sprawling shrub, which also works.",
    },
    {
      question: "When should I prune it?",
      answer:
        "After a flowering flush. Cut back hard to shape it — it flowers on new growth, so pruning is what drives the next display.",
    },
  ],

  "ceramic-planter-botanical-green": [
    {
      question: "Does it have a drainage hole?",
      answer:
        "Check the size options on this page — the description for each states whether it is drilled. If a planter has no hole, use it as a cachepot: keep the plant in its nursery pot inside it and lift that out to water.",
    },
    {
      question: "What size plant will fit?",
      answer:
        "Repot one size up from what the plant is in now, never three. A plant swimming in soil sits in water it cannot drink. The size guide on the homepage has the ranges.",
    },
    {
      question: "Is it safe outdoors?",
      answer:
        "It is fine on a covered balcony. Glazed ceramic can crack if water collects inside and the pot is left in the cold, so bring it under cover in heavy rain.",
    },
    {
      question: "How do I clean it?",
      answer:
        "Warm water and a soft cloth. For the white mineral crust that builds up on the outside, wipe it with diluted vinegar and rinse.",
    },
  ],

  "cocopeat-block": [
    {
      question: "How much does one block make?",
      answer:
        "A block expands to roughly five to seven times its dry volume once soaked. Drop it in a bucket, add warm water, and wait twenty to thirty minutes before breaking it up.",
    },
    {
      question: "Can I plant straight into cocopeat?",
      answer:
        "Not on its own. Cocopeat holds water and air but has almost no nutrients. Mix it with compost and a little soil — roughly equal parts — or feed regularly.",
    },
    {
      question: "Do I need to rinse it first?",
      answer:
        "It helps. Rinsing the expanded peat once and squeezing it out removes excess salts, which matters most for seedlings and cuttings.",
    },
    {
      question: "What is it actually for?",
      answer:
        "Seed starting, cuttings, and lightening heavy soil so roots get air. It is also what keeps a potting mix from turning into a brick after a few months.",
    },
  ],

  "neem-cake-fertilizer": [
    {
      question: "How much do I use?",
      answer:
        "Roughly a tablespoon per small pot and a handful for a large one, mixed into the top layer of soil, once every six to eight weeks. More is not better — it is concentrated.",
    },
    {
      question: "Does it actually stop pests?",
      answer:
        "It suppresses soil-borne pests such as fungus gnat larvae and root nematodes, and it feeds the plant while it does it. It will not clear an existing infestation on the leaves — that needs a spray.",
    },
    {
      question: "Will it smell?",
      answer:
        "Yes, for a day or two after you mix it in. Working it into the soil rather than leaving it on the surface keeps it down, and the smell fades.",
    },
    {
      question: "Is it safe around pets?",
      answer:
        "Keep pets off treated soil until it has been watered in, and store the bag closed and out of reach. Dogs are often interested in the smell.",
    },
  ],
};

/** Products that are alive, and so get the LIVING block too. */
const LIVING_TYPES = new Set(["plant"]);

async function main() {
  const force = process.argv.includes("--force");

  const products = await prisma.product.findMany({
    select: {
      id: true,
      slug: true,
      name: true,
      faqs: true,
      productType: { select: { slug: true } },
    },
  });

  let written = 0;
  let skipped = 0;
  let missing = 0;

  for (const product of products) {
    const existing = Array.isArray(product.faqs) ? product.faqs.length : 0;
    if (existing > 0 && !force) {
      console.log(`skip   ${product.slug} — already has ${existing}`);
      skipped++;
      continue;
    }

    const specific = FAQS[product.slug];
    if (!specific) {
      console.log(`MISS   ${product.slug} — no FAQ block written for this slug`);
      missing++;
      continue;
    }

    // Product-specific first: someone opening an FAQ wants the answer about
    // this plant, not the shipping policy they have already read once.
    const faqs: Faq[] = [
      ...specific,
      ...(LIVING_TYPES.has(product.productType?.slug ?? "") ? LIVING : []),
      ...UNIVERSAL,
    ];

    await prisma.product.update({
      where: { id: product.id },
      data: { faqs },
    });

    console.log(`write  ${product.slug} — ${faqs.length} FAQs`);
    written++;
  }

  console.log(`\n${written} written, ${skipped} skipped, ${missing} with no block.`);
  if (missing > 0) {
    console.log("Add a block to FAQS in this file for each slug listed as MISS.");
  }

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
