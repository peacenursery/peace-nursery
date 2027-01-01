import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { APP_NAME } from "@/lib/constants";
import type { ContactInfo } from "@/lib/contact-info";
import type { HomeContent } from "@/lib/home-content";

/**
 * Forest Pine is the footer's home (Guide §5). The logo sits on a cream arch,
 * the same shape the rest of the site uses for image wells.
 *
 * The words, links and contact details are home content, edited in the admin.
 */
export function SiteFooter({ footer, contact }: { footer: HomeContent["footer"]; contact: ContactInfo }) {
  const columns = footer.columns
    .map((c) => ({ ...c, links: c.links.filter((l) => l.label && l.href) }))
    .filter((c) => c.links.length > 0);
  // On phones the longest column stands two rows tall, with the short ones stacked beside it.
  const longest = columns.reduce((best, c, i) => (c.links.length > columns[best].links.length ? i : best), 0);
  return (
    <footer className="pn-band-pine relative isolate overflow-x-clip">
      <div className="pn-container relative z-10 pt-12 pb-10 md:pt-16 md:pb-12">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_auto] md:gap-16">
          <div className="max-w-sm">
            <span className="pn-arch inline-flex bg-pn-cream px-5 pt-5 pb-3 md:px-6 md:pt-6 md:pb-4">
              <Logo />
            </span>
            <p className="pn-editorial mt-7 text-[length:var(--pn-text-h3)] leading-tight text-pn-cream">
              {footer.tagline}
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              {footer.blurb}
            </p>
            <address className="mt-5 space-y-1 text-sm text-pn-cream/90 not-italic">
              <p className="whitespace-pre-line">{contact.address}</p>
              {contact.phone && (
                <p>
                  <a href={`tel:${contact.phone.replace(/[\s-]+/g, "")}`} className="inline-flex min-h-9 items-center underline-offset-2 hover:underline">
                    {contact.phone}
                  </a>
                </p>
              )}
              <p>
                <a href={`mailto:${contact.email}`} className="inline-flex min-h-9 items-center wrap-anywhere underline-offset-2 hover:underline">
                  {contact.email}
                </a>
              </p>
            </address>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 sm:gap-16">
            {columns.map((column, i) => (
              <nav key={column.heading} aria-label={column.heading} className={i === longest && columns.length === 3 ? "row-span-2 sm:row-span-1" : undefined}>
                <h2 className="pn-eyebrow text-pn-sage-300">
                  {column.heading}
                </h2>
                <ul className="mt-4 space-y-1">
                  {column.links.map((link) => (
                    <li key={`${link.href}-${link.label}`}>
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
            &copy; {new Date().getFullYear()} {APP_NAME}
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
            {/* Deliberately silent on tax: `calculateCheckout()` still returns a
                hard-coded 0 and GST treatment is undecided (brief §14.4). */}
            {footer.note && <span>{footer.note}</span>}
          </nav>
        </div>
      </div>
    </footer>
  );
}
