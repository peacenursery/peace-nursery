/**
 * Grant a role to an existing user by email.
 *
 * The admin panel now requires the signed-in user to hold a UserRole other
 * than CUSTOMER (see lib/auth-guard.ts). As of this security fix, the live
 * database has ZERO UserRole rows — nobody is an admin, including the
 * project owner. This script is the documented, explicit way to fix that.
 * It does nothing automatically and grants nothing unless you name a user.
 *
 * Usage (run with bun or tsx from the project root):
 *
 *   bunx tsx scripts/grant-admin.ts you@example.com SUPER_ADMIN
 *   bunx tsx scripts/grant-admin.ts you@example.com          # defaults to SUPER_ADMIN
 *
 * Valid role slugs: SUPER_ADMIN, ADMIN, CATALOGUE_MANAGER, INVENTORY_MANAGER,
 * ORDER_MANAGER, QUICK_OPERATIONS, DELIVERY_MANAGER, CUSTOMER_SUPPORT,
 * MARKETING_MANAGER, CONTENT_MANAGER, FINANCE_MANAGER, ANALYST
 * (see prisma/seed.ts). The user must already exist (sign in with Google
 * once first) — this script does not create users.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

async function main() {
  const email = process.argv[2];
  const roleSlug = process.argv[3] ?? "SUPER_ADMIN";

  if (!email) {
    console.error("Usage: bunx tsx scripts/grant-admin.ts <email> [ROLE_SLUG]");
    process.exit(1);
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`No user found with email ${email}. They must sign in at least once first.`);
    await prisma.$disconnect();
    process.exit(1);
  }

  const role = await prisma.role.findUnique({ where: { slug: roleSlug } });
  if (!role) {
    console.error(`No role with slug ${roleSlug}. Run the seed first (see prisma/seed.ts).`);
    await prisma.$disconnect();
    process.exit(1);
  }

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });

  console.log(`Granted ${role.name} (${role.slug}) to ${email}.`);
  await prisma.$disconnect();
}

main();
