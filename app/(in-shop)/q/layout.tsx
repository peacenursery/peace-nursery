import type { Metadata } from "next";
import { Logo } from "@/components/shared/logo";

/** Private to whoever is standing in the shop: never listed, never cached. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Pages opened from a QR in a shop. They get a bare header, not the website's:
 * the online cart, search and offers don't apply to what's bought here.
 */
export default function InShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-border/40 bg-pn-cream">
        <div className="mx-auto flex h-16 w-full max-w-xl items-center px-4">
          <Logo priority />
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-32">{children}</main>
    </>
  );
}
