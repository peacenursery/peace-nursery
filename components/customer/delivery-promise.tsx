import Link from "next/link";
import { MapPin } from "lucide-react";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";

export async function DeliveryPromise() {
  const location = await resolveCustomerLocation();

  if (!location) {
    return (
      <Link
        href="/shop"
        className="hidden items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground sm:flex"
      >
        <MapPin className="size-4" aria-hidden />
        Set your pincode
      </Link>
    );
  }

  const zone = await resolveServiceZone(location.pincode, location.lat, location.lng);

  return (
    <span className="hidden items-center gap-1.5 text-sm text-muted-foreground sm:flex">
      <MapPin className="size-4" aria-hidden />
      <span className="font-medium text-foreground">{location.pincode}</span>
      {zone?.quickEnabled && <span>· Quick available</span>}
    </span>
  );
}
