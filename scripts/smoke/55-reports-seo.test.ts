/**
 * Phase 7: reports, SEO, polish (docs/MARKETPLACE_PLAN.md §12; PRD §13, §18).
 *
 * A private city at a pincode nobody else serves, delivered to by partner P,
 * and a second city nobody delivers to. Everything is created under the
 * pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { moneySplit, istMidnight } from "@/lib/ops-metrics";
import type { ReportLine } from "@/lib/finance-report";
import { renderCheck, explain } from "../harness/render";
import { fileIp, pnFetch, pnPostJson } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const PIN = "799993";
const NOWHERE = "799901";

let admin: Actor;
let P = { id: "", slug: "" };
let served = "";
let unserved = "";
const marketIds: string[] = [];
const EVENT_PRODUCT = testId("ev");

const as = (actor: Actor) => ({ cookie: actor.cookie, ip: IP });

async function market(label: string, pincode: string) {
  const slug = testId(label).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const m = await prisma.market.create({ data: { name: slug, slug, pincodes: [pincode] } });
  marketIds.push(m.id);
  return slug;
}

beforeAll(async () => {
  admin = await makeActor("rsadmin", "SUPER_ADMIN");
  const name = testId("rs-p");
  P = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type: "PARTNER",
      status: "ACTIVE",
      addressLine1: "1 Test Row",
      city: "Testpur",
      state: "Jharkhand",
      pincode: PIN,
      serviceAreas: { create: { name: "Area", mode: "PINCODES", pincodes: [PIN] } },
    },
    select: { id: true, slug: true },
  });
  served = await market("rs-served", PIN);
  unserved = await market("rs-unserved", NOWHERE);
}, 60_000);

afterAll(async () => {
  if (admin) await destroyActor(admin);
  await prisma.outlet.deleteMany({ where: { id: P.id } });
  await prisma.market.deleteMany({ where: { id: { in: marketIds } } });
  await prisma.analyticsEvent.deleteMany({ where: { productId: EVENT_PRODUCT } });
}, 60_000);

describe("money split", () => {
  const line = (over: Partial<ReportLine>): ReportLine =>
    ({
      deliveryId: "d1",
      deliveryFeePaise: 4000,
      outletType: "PARTNER",
      kind: "PLATFORM",
      paidPaise: 30000,
      supplyPaise: 20000,
      commissionPaise: null,
      ...over,
    }) as ReportLine;

  test("partners earn supply, their own goods net of commission, and their fee; each fee counts once", () => {
    const m = moneySplit([
      line({}),
      line({ kind: "OUTLET", paidPaise: 100000, supplyPaise: null, commissionPaise: 12000 }),
      line({ deliveryId: "d2", outletType: "OWN", paidPaise: 50000, deliveryFeePaise: 3000 }),
    ]);
    expect(m.gross).toBe(30000 + 100000 + 50000 + 4000 + 3000);
    expect(m.partnerPayable).toBe(20000 + 88000 + 4000);
    expect(m.contribution).toBe(m.gross - m.partnerPayable);
  });

  test("today starts at midnight in India", () => {
    expect(istMidnight(Date.parse("2026-10-21T20:00:00Z")).toISOString()).toBe("2026-10-21T18:30:00.000Z");
  });
});

describe("city pages", () => {
  test("a city an outlet delivers to has a page naming its nurseries", async () => {
    const r = await renderCheck(`/delivery/${served}`, { ip: IP });
    expect(r.kind, explain(r)).toBe("ok");
    expect(r.visible).toContain("Plant delivery in");
    expect(r.visible).toContain(`/store/${P.slug}`);
  }, 60_000);

  test("a city nobody delivers to is a real 404", async () => {
    const r = await renderCheck(`/delivery/${unserved}`, { ip: IP });
    expect(r.kind, explain(r)).toBe("not-found");
    expect(r.status).toBe(404);
  }, 60_000);

  test("the sitemap lists served cities and live stores, not the rest", async () => {
    const xml = await (await pnFetch("/sitemap.xml", { ip: IP })).text();
    expect(xml).toContain(`/delivery/${served}<`);
    expect(xml).toContain(`/store/${P.slug}<`);
    expect(xml).not.toContain(`/delivery/${unserved}<`);
  }, 60_000);
});

describe("funnel events", () => {
  test("known events are recorded; anything else is refused", async () => {
    const before = await prisma.analyticsEvent.count({ where: { name: "VIEW_ITEM" } });
    expect((await pnPostJson("/api/events", { name: "VIEW_ITEM", productId: EVENT_PRODUCT }, { ip: IP })).status).toBe(204);
    expect(await prisma.analyticsEvent.count({ where: { name: "VIEW_ITEM" } })).toBe(before + 1);
    expect((await pnPostJson("/api/events", { name: "DROP_TABLE" }, { ip: IP })).status).toBe(400);
    expect((await pnPostJson("/api/events", "not json", { ip: IP })).status).toBe(400);
    const crossSite = await pnPostJson("/api/events", { name: "VIEW_ITEM" }, { ip: IP, headers: { "sec-fetch-site": "cross-site" } });
    expect(crossSite.status).toBe(403);
  }, 30_000);
});

describe("admin reports", () => {
  test("the dashboard, analytics and filtered finance pages render", async () => {
    for (const url of ["/admin", "/admin/analytics", `/admin/finance?outlet=${P.id}&market=${served}&category=Plants`]) {
      const r = await renderCheck(url, as(admin));
      expect(r.kind, explain(r)).toBe("ok");
    }
    const csv = await pnFetch(`/api/admin/finance/export?outlet=${P.id}`, as(admin));
    expect(csv.status).toBe(200);
    expect((await csv.text()).split("\r\n")).toHaveLength(1);
  }, 120_000);

  test("a shopper can filter by a nearby nursery", async () => {
    const r = await renderCheck(`/shop?seller=${P.slug}`, { ip: IP });
    expect(r.kind, explain(r)).toBe("ok");
  }, 60_000);
});
