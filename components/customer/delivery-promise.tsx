import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import { LocationPicker } from "@/components/customer/location-picker";

/**
 * Server half of the header's delivery chip: resolves the visitor's location
 * from the cookie (or their default address) so the pincode renders with the
 * page rather than popping in after hydration, then hands it to the client
 * component that can actually change it.
 */
export async function DeliveryPromise() {
  const location = await resolveCustomerLocation();

  if (!location) {
    return <LocationPicker />;
  }

  const zone = await resolveServiceZone(location.pincode, location.lat, location.lng);

  return (
    <LocationPicker
      pincode={location.pincode}
      quickAvailable={Boolean(zone?.quickEnabled)}
    />
  );
}
