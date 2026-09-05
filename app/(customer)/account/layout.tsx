import { AccountNav } from "@/components/customer/account-nav";

/**
 * Every account page was previously a dead end — no way to get from orders to
 * the wishlist without going back to the header. One shell, one nav.
 */
export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="pn-container py-10 md:py-16">
      <AccountNav />
      <div className="mt-8">{children}</div>
    </div>
  );
}
