import { RIDER_ROLE } from "@/lib/outlet-guard";

/** A delivery that is with its rider right now: given to them and not finished. */
export const ACTIVE_RIDER_STATUSES = ["ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"];

/** Riders: anyone who delivers for an outlet now, or has delivered before. */
export const RIDER_WHERE = {
  OR: [{ memberships: { some: { role: RIDER_ROLE } } }, { riderDeliveries: { some: {} } }],
};
