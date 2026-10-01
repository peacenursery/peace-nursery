import { Clock, MapPin, Zap } from "lucide-react";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import { isWithinOperatingHours } from "@/lib/delivery-availability";
import { LocationPicker } from "@/components/customer/location-picker";
import { QUICK_ETA_DEFAULT_MINUTES, QUICK_COMMERCE_ENABLED, formatQuickEta } from "@/lib/constants";

/**
 * The delivery strip that sits above every page.
 *
 * Resolves the visitor's location on the server from the cookie (or their
 * default address) so the pincode renders with the page rather than popping in
 * after hydration, then hands it to the client component that can change it.
 *
 * Every line here is derived, never asserted. The Quick promise is the zone's
 * own `quickEtaMinutes` preset, suppressed outside operating hours; the
 * standard range is the zone's `standardEtaDaysMin/Max`. Nothing is shown for
 * a zone that does not offer it — a delivery promise is an operational
 * commitment, and inventing one is worse than showing none (Guide §13).
 */
export async function DeliveryPromise() {
  const location = await resolveCustomerLocation();

  if (!location) {
    return <LocationPicker />;
  }

  const zone = await resolveServiceZone(
    location.pincode,
    location.lat,
    location.lng
  );

  const quickOpen =
    QUICK_COMMERCE_ENABLED &&
    Boolean(zone?.quickEnabled) &&
    isWithinOperatingHours(zone?.operatingHours ?? null);

  const quickLabel = quickOpen
    ? formatQuickEta(zone?.quickEtaMinutes ?? QUICK_ETA_DEFAULT_MINUTES)
    : null;

  const standardLabel = zone
    ? `${zone.standardEtaDaysMin}–${zone.standardEtaDaysMax} days`
    : null;

  return (
    <div className="flex min-w-0 items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
      <LocationPicker
        pincode={location.pincode}
        quickAvailable={quickOpen}
        quickLabel={quickLabel}
      />

      {/* Icon + text, never colour alone (Guide §27). */}
      {QUICK_COMMERCE_ENABLED &&
        (quickLabel ? (
          <span className="hidden items-center gap-1.5 whitespace-nowrap sm:inline-flex">
            <Zap className="size-3.5 shrink-0 text-pn-marigold" aria-hidden />
            Quick delivery {quickLabel}
          </span>
        ) : (
          zone?.quickEnabled && (
            <span className="hidden items-center gap-1.5 whitespace-nowrap sm:inline-flex">
              <Clock className="size-3.5 shrink-0" aria-hidden />
              Quick delivery resumes {zone.operatingHours}
            </span>
          )
        ))}

      {standardLabel && (
        <span className="hidden items-center gap-1.5 whitespace-nowrap lg:inline-flex">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          Standard {standardLabel}
        </span>
      )}
    </div>
  );
}
