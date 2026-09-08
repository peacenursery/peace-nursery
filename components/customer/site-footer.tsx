import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { NatureAccent } from "@/components/shared/nature-accent";
import { APP_NAME } from "@/lib/constants";

/**
 * Forest Pine is the footer's home (Guide §5). The logo cannot sit directly on
 * it — there is no transparent white-ink asset, and Guide §28 only allows the
 * logo on Pine with one. So it sits on a cream arch instead, which is the same
 * shape the rest of the site uses for image wells.
 *
 * Every link here resolves to a route that exists. Still no Blog: the content
 * hub does not exist yet, and a footer full of 404s is worse than a short
 * footer. Our story, Plant match and Dr. Green are listed because they are
 * now real pages.
 */
const COLUMNS = [
  {
    heading: "Shop",
    links: [
      { href: "/shop", label: "All plants & pots" },
      { href: "/shop?commerceMode=QUICK", label: "Quick delivery" },
      { href: "/search", label: "Search" },
    ],
  },
  {
    heading: "Explore",
    links: [
      { href: "/our-story", label: "Our story" },
      { href: "/plant-match", label: "Plant match" },
      { href: "/services/diagnosis", label: "Dr. Green diagnosis" },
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
];

/**
 * The footer is a planted bed. Its top edge is the soil line: greenery is
 * rooted along it and grows up into the margin above, so the page ends in a
 * garden rather than a flat green slab. Every piece is decoration — aria-hidden,
 * ignores the pointer — and nature/README explicitly allows these to sit
 * outside the band they belong to.
 *
 * `z-0` (not behind): the parts that cross onto the Pine must paint in front of
 * it, so the footer's own content is lifted to `z-10` instead.
 */
function FooterGarden() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-0 hidden md:block"
    >
      {/* The soil line. Grass straddles the footer's top edge; everything
          else is rooted on it with `bottom-0` and grows straight up into the
          margin above, so nothing dips onto the nav columns below. */}
      <NatureAccent
        name="grass-patch"
        width={860}
        className="-bottom-6 -left-10 opacity-90"
      />
      <NatureAccent
        name="grass-patch"
        width={820}
        className="-right-10 -bottom-6 -scale-x-100 opacity-90"
      />
      <NatureAccent
        name="snake-plant-potted"
        width={140}
        className="bottom-0 left-[8%] opacity-95"
      />
      <NatureAccent
        name="fern-frond"
        width={185}
        className="bottom-3 left-[27%] opacity-90"
      />
      <NatureAccent
        name="flowering-shrub-white"
        width={220}
        className="bottom-1 left-[44%] opacity-90"
      />
      <NatureAccent
        name="pothos-potted"
        width={165}
        className="right-[16%] bottom-0 opacity-95"
      />
      <NatureAccent
        name="monstera-cluster"
        width={215}
        className="-right-8 bottom-2 opacity-90"
      />
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="pn-band-pine relative isolate mt-20 overflow-x-clip md:mt-32">
      <FooterGarden />
      <div className="pn-container pn-section relative z-10">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_auto] md:gap-16">
          <div className="max-w-sm">
            <span className="pn-arch inline-flex bg-pn-cream px-6 pt-6 pb-4">
              <Logo />
            </span>
            <p className="pn-editorial mt-7 text-[length:var(--pn-text-h3)] leading-tight text-pn-cream">
              Build your space with nature.
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              A working nursery in Hazaribagh, Jharkhand, delivering plants,
              pots and the small things that make a room feel lived in.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 sm:gap-16">
            {COLUMNS.map((column) => (
              <nav key={column.heading} aria-label={column.heading}>
                <h2 className="pn-eyebrow text-pn-sage-300">
                  {column.heading}
                </h2>
                <ul className="mt-4 space-y-1">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="group -mx-2 flex min-h-11 items-center px-2 text-sm text-pn-cream/90"
                      >
                        <span className="pn-underline-accent pb-0.5">
                          {link.label}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {APP_NAME}. Hazaribagh, Jharkhand.
          </p>
          {/* Deliberately silent on tax: `calculateCheckout()` still returns a
              hard-coded 0 and GST treatment is undecided (brief §14.4). */}
          <p>All prices in Indian rupees.</p>
        </div>
      </div>
    </footer>
  );
}
