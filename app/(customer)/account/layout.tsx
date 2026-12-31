import { redirect } from "next/navigation";
import { AccountNav } from "@/components/customer/account-nav";
import { auth } from "@/lib/auth";
import { panelsFor } from "@/lib/panels";
import { getPlantsDueCount } from "@/lib/actions/plants";

/**
 * Every account page was previously a dead end — no way to get from orders to
 * the wishlist without going back to the header. One shell, one nav.
 *
 * The guard lives here rather than in each page: every route under /account
 * needs a session, and repeating the check six times is how one of them ends
 * up missing it.
 */
export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const [plantsDue, panels] = await Promise.all([getPlantsDueCount(), panelsFor(session.user.id)]);

  return (
    <div className="pn-container pn-section-tight">
      <div className="grid gap-8 md:grid-cols-[15rem_1fr] md:gap-10">
        <AccountNav
          user={{
            name: session.user.name ?? null,
            email: session.user.email ?? null,
            image: session.user.image ?? null,
          }}
          plantsDue={plantsDue}
          work={panels.filter((p) => p.kind !== "shop")}
        />

        {/* `pn-account` sets page titles at page size, not display size. */}
        <div className="pn-account min-w-0">{children}</div>
      </div>
    </div>
  );
}
