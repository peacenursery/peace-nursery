export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/actions/users";
import { AddressManager } from "@/components/customer/address-manager";

export const metadata = { title: "Saved addresses" };

/**
 * Addresses get their own route rather than a tab on the profile page: they
 * are in the account sidebar, and a sidebar item that scrolls a shared page
 * is not a destination.
 */
export default async function AddressesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login");

  return (
    <div className="max-w-3xl">
      <p className="pn-eyebrow text-pn-green-700">Delivery</p>
      <h1 className="pn-editorial mt-3 text-3xl leading-tight md:text-4xl">
        Saved addresses
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Where we deliver, and the map pin the rider follows.
      </p>

      <div className="mt-8">
        <AddressManager addresses={user.addresses} />
      </div>
    </div>
  );
}
