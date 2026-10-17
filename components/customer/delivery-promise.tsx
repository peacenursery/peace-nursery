import { MapPin, Truck } from "lucide-react";
import { resolveCustomerLocation } from "@/lib/location";
import { coverageStatus, resolveCoverage } from "@/lib/coverage";
import { LocationPicker } from "@/components/customer/location-picker";
import { formatArrival } from "@/lib/constants";

/**
 * The delivery strip that sits above every page: the pincode pill, and what
 * that pincode gets (docs/MARKETPLACE_PLAN.md §9.1).
 *
 * Resolved on the server from the cookie (or the default address) so it
 * renders with the page rather than popping in after hydration. Every line
 * is derived from real coverage, never asserted — a delivery promise is an
 * operational commitment, and inventing one is worse than showing none
 * (Guide §13).
 */
export async function DeliveryPromise() {
  const location = await resolveCustomerLocation();

  if (!location) {
    return <LocationPicker />;
  }

  const coverage = await resolveCoverage(location.pincode, location.lat, location.lng);
  const status = coverageStatus(coverage);
  const fastest = status === "LOCAL" ? coverage.local : coverage.courier;
  const soonest = fastest.reduce<(typeof fastest)[number] | undefined>(
    (best, o) => (!best || o.etaDaysMin < best.etaDaysMin ? o : best),
    undefined
  );

  return (
    <div className="flex min-w-0 items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
      <LocationPicker pincode={location.pincode} />

      {/* Icon + text, never colour alone (Guide §27). */}
      {status === "NONE" ? (
        <span className="hidden items-center gap-1.5 whitespace-nowrap sm:inline-flex">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          We don&apos;t deliver here yet
        </span>
      ) : (
        soonest && (
          <span className="hidden items-center gap-1.5 whitespace-nowrap lg:inline-flex">
            <Truck className="size-3.5 shrink-0" aria-hidden />
            {status === "LOCAL" ? "Nearby nurseries" : "By courier"} ·{" "}
            {formatArrival(soonest.etaDaysMin, soonest.etaDaysMax)}
          </span>
        )
      )}
    </div>
  );
}
