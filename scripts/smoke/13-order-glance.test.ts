/** The one line at the top of an order (lib/order-glance.ts), and the calendar-day count behind "due today". */
import { describe, expect, test } from "bun:test";
import { needsCode, orderHeadline, orderSteps } from "@/lib/order-glance";
import { daysUntil } from "@/lib/datetime";

const placed = new Date("2027-01-01T06:00:00+05:30");
const now = new Date("2027-01-02T10:00:00+05:30");
const d = (status: string, mode = "LOCAL", etaDaysMax = 3) => ({ status, mode, etaDaysMin: 2, etaDaysMax });
const line = (status: string, deliveries: ReturnType<typeof d>[], at = now) =>
  orderHeadline({ status, createdAt: placed, deliveredAt: status === "DELIVERED" ? new Date("2027-01-02T20:00:00Z") : null, deliveries }, at);

describe("order headline", () => {
  test("the rider has it, all of it or part of it", () => {
    expect(line("OUT_FOR_DELIVERY", [d("OUT_FOR_DELIVERY")])).toBe("Arriving today");
    expect(line("PACKED", [d("OUT_FOR_DELIVERY"), d("ACCEPTED")])).toBe("Part of it arrives today");
    expect(line("OUT_FOR_DELIVERY", [d("OUT_FOR_DELIVERY"), d("DELIVERED")])).toBe("Arriving today");
  });
  test("a courier parcel goes by its dates, and a late one says so", () => {
    expect(line("OUT_FOR_DELIVERY", [d("OUT_FOR_DELIVERY", "COURIER")])).toStartWith("Arrives");
    expect(line("OUT_FOR_DELIVERY", [d("OUT_FOR_DELIVERY", "COURIER")], new Date("2027-01-04T23:00:00+05:30"))).toBe("Arriving today");
    expect(line("OUT_FOR_DELIVERY", [d("OUT_FOR_DELIVERY", "COURIER")], new Date("2027-01-05T00:30:00+05:30"))).toBe("Taking longer than planned");
  });
  test("failed, finished, unpaid and collected in the shop", () => {
    expect(line("OUT_FOR_DELIVERY", [d("DELIVERY_FAILED")])).toBe("We couldn't deliver it yet");
    expect(line("DELIVERED", [d("DELIVERED")])).toBe("Delivered 3 Jan");
    expect(line("DELIVERED", [d("DELIVERED", "PICKUP")])).toBe("Collected 3 Jan");
    expect(line("PENDING", [d("AWAITING_PAYMENT")])).toBe("Waiting for payment");
    expect(line("PACKED", [d("READY", "PICKUP")])).toBe("Ready to collect");
    expect(line("CANCELLED", [d("CANCELLED")])).toBe("Cancelled");
  });
  test("steps, and who is asked for the code", () => {
    expect(orderSteps({ status: "PACKED", deliveries: [d("READY")] })?.done).toBe(2);
    expect(orderSteps({ status: "DELIVERED", deliveries: [d("DELIVERED", "PICKUP")] })?.done).toBe(3);
    expect(orderSteps({ status: "CANCELLED", deliveries: [] })).toBeNull();
    expect([d("ACCEPTED"), d("READY", "PICKUP"), d("DELIVERED"), d("AWAITING_PAYMENT"), d("OUT_FOR_DELIVERY", "COURIER")].map(needsCode)).toEqual([true, true, false, false, false]);
  });
  test("days are counted by the calendar in India", () => {
    expect(daysUntil("2027-01-02T00:10:00+05:30", "2027-01-01T23:50:00+05:30")).toBe(1);
    expect(daysUntil("2027-01-01T23:59:00+05:30", "2027-01-01T00:01:00+05:30")).toBe(0);
    expect(daysUntil("2026-12-31T23:59:00+05:30", "2027-01-01T00:01:00+05:30")).toBe(-1);
  });
});
