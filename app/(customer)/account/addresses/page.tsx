export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/actions/users";
import { resolveCustomerLocation } from "@/lib/location";
import { AddressManager } from "@/components/customer/address-manager";

export const metadata = { title: "Saved addresses" };

/**
 * Addresses get their own route rather than a tab on the profile page: they
 * are in the account sidebar, and a sidebar item that scrolls a shared page
 * is not a destination.
 */
export default async function AddressesPage() {
  const [user, at] = await Promise.all([getCurrentUser(), resolveCustomerLocation()]);
  if (!user) redirect("/auth/login");

  return (
    <div>
      <h1>
        Saved addresses
      </h1>
      <p className="mt-3 text-muted-foreground">
        Where we deliver, and the map pin the delivery person follows.
      </p>

      <div className="mt-8">
        <AddressManager
          addresses={user.addresses}
          defaults={{ name: user.name ?? "", phone: user.phone ?? "", lat: at?.lat, lng: at?.lng }}
        />
      </div>
    </div>
  );
}
