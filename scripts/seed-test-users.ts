/**
 * Test logins for local/dev only: a Super Admin, one account per platform
 * desk, an owner/manager/packer/rider team per nursery and four customers,
 * all with the same password. Creates the User rows (email confirmed, a
 * password set; no email is sent) and their memberships.
 * Safe to re-run: existing accounts get their password reset.
 * Refuses any database that is not on this machine: the password is public.
 *
 *   bun scripts/seed-test-users.ts      (after prisma/seed.ts + seed-demo.ts)
 */
import "dotenv/config";
import { hashPassword } from "../lib/password";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const PASSWORD = "Test@12345";

const outletTeam = (key: string, outlet: string, place: string) => [
  { email: `manager.${key}@peacenursery.test`, name: `${place} Manager`, role: "OUTLET_MANAGER", outlet },
  { email: `staff.${key}@peacenursery.test`, name: `${place} Packer`, role: "OUTLET_STAFF", outlet },
  { email: `rider.${key}@peacenursery.test`, name: `${place} Rider`, role: "RIDER", outlet },
];

/** `role` omitted = a plain customer. */
const ACCOUNTS: { email: string; name: string; role?: string; outlet?: string }[] = [
  { email: "admin@peacenursery.test", name: "Test Super Admin", role: "SUPER_ADMIN" },
  { email: "hazaribagh@peacenursery.test", name: "Hazaribagh Owner", role: "OUTLET_OWNER", outlet: "peace-nursery-hazaribag" },
  { email: "ranchi@peacenursery.test", name: "Ranchi Owner", role: "OUTLET_OWNER", outlet: "peace-nursery-ranchi" },
  { email: "greenleaf@peacenursery.test", name: "Green Leaf Owner", role: "OUTLET_OWNER", outlet: "green-leaf-nursery" },
  { email: "bloom@peacenursery.test", name: "Bloom Garden Owner", role: "OUTLET_OWNER", outlet: "bloom-garden" },
  { email: "steelcity@peacenursery.test", name: "Steel City Owner", role: "OUTLET_OWNER", outlet: "steel-city-greens" },
  { email: "coaltown@peacenursery.test", name: "Coal Town Owner", role: "OUTLET_OWNER", outlet: "coal-town-nursery" },
  { email: "bokaro@peacenursery.test", name: "Bokaro Owner", role: "OUTLET_OWNER", outlet: "bokaro-plant-house" },

  // Platform team, one per desk.
  { email: "catalogue@peacenursery.test", name: "Catalogue Manager", role: "CATALOGUE_MANAGER" },
  { email: "orders@peacenursery.test", name: "Order Manager", role: "ORDER_MANAGER" },
  { email: "support@peacenursery.test", name: "Support Agent", role: "CUSTOMER_SUPPORT" },
  { email: "finance@peacenursery.test", name: "Finance Manager", role: "FINANCE_MANAGER" },
  { email: "content@peacenursery.test", name: "Content Manager", role: "CONTENT_MANAGER" },
  { email: "marketing@peacenursery.test", name: "Marketing Manager", role: "MARKETING_MANAGER" },

  // Outlet teams: manager, packer and rider for every nursery.
  ...outletTeam("hazaribagh", "peace-nursery-hazaribag", "Hazaribagh"),
  ...outletTeam("ranchi", "peace-nursery-ranchi", "Ranchi"),
  ...outletTeam("greenleaf", "green-leaf-nursery", "Green Leaf"),
  ...outletTeam("bloom", "bloom-garden", "Bloom Garden"),
  ...outletTeam("steelcity", "steel-city-greens", "Steel City"),
  ...outletTeam("coaltown", "coal-town-nursery", "Coal Town"),
  ...outletTeam("bokaro", "bokaro-plant-house", "Bokaro"),

  // Customers (orders, reviews, addresses come from prisma/seed-world.ts).
  { email: "priya@peacenursery.test", name: "Priya Sharma" },
  { email: "rahul@peacenursery.test", name: "Rahul Verma" },
  { email: "ananya@peacenursery.test", name: "Ananya Gupta" },
  { email: "vikram@peacenursery.test", name: "Vikram Singh" },
];

async function main() {
  const host = new URL(process.env.DATABASE_URL!).hostname;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) {
    throw new Error(`Test logins are for a local database only; DATABASE_URL points at "${host}".`);
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });

  const passwordHash = await hashPassword(PASSWORD);

  for (const a of ACCOUNTS) {
    // A contact number for everyone, so riders and customers can call each
    // other from the order screens. Fake but well-formed (10 digits, 9…).
    const phone = `9${String(100_000_000 + ACCOUNTS.indexOf(a) * 7_654_321).slice(-9)}`;
    const { id } = await prisma.user.upsert({
      where: { email: a.email },
      create: { email: a.email, name: a.name, phone, passwordHash, emailVerified: new Date() },
      update: { name: a.name, phone, passwordHash },
    });

    if (!a.role) {
      console.log(`${a.email.padEnd(36)} customer`);
      continue;
    }
    const role = await prisma.role.findUniqueOrThrow({ where: { slug: a.role } });
    const outlet = a.outlet
      ? await prisma.outlet.findUniqueOrThrow({ where: { slug: a.outlet } })
      : null;
    // findFirst, not upsert: the unique index can't match a NULL outletId.
    const has = await prisma.membership.findFirst({
      where: { userId: id, roleId: role.id, outletId: outlet?.id ?? null },
    });
    if (!has) {
      await prisma.membership.create({ data: { userId: id, roleId: role.id, outletId: outlet?.id ?? null } });
    }
    console.log(`${a.email.padEnd(36)} ${a.role}${outlet ? ` @ ${outlet.name}` : ""}`);
  }

  console.log(`\nPassword for all: ${PASSWORD}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
