import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { NatureAccent } from "@/components/shared/nature-accent";
import {
  APP_NAME,
  QUICK_COMMERCE_ENABLED,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
} from "@/lib/constants";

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
      ...(QUICK_COMMERCE_ENABLED
        ? [{ href: "/shop?commerceMode=QUICK", label: "Quick delivery" }]
        : []),
      { href: "/search", label: "Search" },
    ],
  },
  {
    heading: "Explore",
    links: [
      { href: "/our-story", label: "Our story" },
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
];

/**
 * One large frond rooted in the bottom-right corner at low opacity, so it
 * reads as a tone-on-tone silhouette on the Pine rather than a picture — the
 * way the reference footer is laid out. Decorative — aria-hidden, ignores the
 * pointer — and nature/README allows it to sit outside the band.
 */
function FooterFoliage() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-0 hidden overflow-hidden md:block"
    >
      <NatureAccent
        name="foliage-sprig-branching"
        width={520}
        className="-right-16 -bottom-20 opacity-[0.14]"
      />
      <NatureAccent
        name="fern-frond"
        width={340}
        className="right-6 -bottom-14 opacity-[0.12]"
      />
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="pn-band-pine relative isolate mt-10 overflow-x-clip md:mt-16">
      <FooterFoliage />
      <div className="pn-container pn-section relative z-10">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_auto] md:gap-16">
          <div className="max-w-sm">
            <span className="pn-arch inline-flex bg-pn-cream px-5 pt-5 pb-3 md:px-6 md:pt-6 md:pb-4">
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

          <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 sm:gap-16">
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
                        <span className="pn-underline-accent pn-link-slide pb-0.5">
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

        <div className="mt-12 flex flex-col gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {APP_NAME}. Hazaribagh, Jharkhand.
          </p>
          <nav
            aria-label="Legal"
            className="flex flex-wrap items-center gap-x-4 gap-y-1"
          >
            <Link
              href="/privacy"
              className="underline-offset-2 hover:text-pn-cream hover:underline"
            >
              Privacy policy
            </Link>
            <Link
              href="/terms"
              className="underline-offset-2 hover:text-pn-cream hover:underline"
            >
              Terms of service
            </Link>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="underline-offset-2 hover:text-pn-cream hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
            {SUPPORT_PHONE ? (
              <a
                href={`tel:${SUPPORT_PHONE.replace(/\s+/g, "")}`}
                className="underline-offset-2 hover:text-pn-cream hover:underline"
              >
                {SUPPORT_PHONE}
              </a>
            ) : null}
            {/* Deliberately silent on tax: `calculateCheckout()` still returns a
                hard-coded 0 and GST treatment is undecided (brief §14.4). */}
            <span>All prices in Indian rupees.</span>
          </nav>
        </div>
      </div>
    </footer>
  );
}
