/**
 * Grant a platform role to an existing user by email.
 *
 * /admin requires a platform membership (see lib/auth-guard.ts), and nothing
 * grants one automatically. This script is the documented, explicit way to
 * create the first admin. It grants nothing unless you name a user.
 *
 * Usage (run with bun or tsx from the project root):
 *
 *   bunx tsx scripts/grant-admin.ts you@example.com SUPER_ADMIN
 *   bunx tsx scripts/grant-admin.ts you@example.com          # defaults to SUPER_ADMIN
 *
 * Valid slugs are the PLATFORM-scope roles in prisma/seed.ts. The user must
 * already exist (sign in once first) — this script does not create users.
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
  if (!role || role.scope !== "PLATFORM") {
    console.error(`No platform role with slug ${roleSlug}. Run the seed first (see prisma/seed.ts).`);
    await prisma.$disconnect();
    process.exit(1);
  }

  // Not an upsert: the (userId, roleId, outletId) unique index can't match a
  // NULL outletId, so a platform membership is checked for by hand.
  const existing = await prisma.membership.findFirst({
    where: { userId: user.id, roleId: role.id, outletId: null },
  });
  if (!existing) {
    await prisma.membership.create({ data: { userId: user.id, roleId: role.id } });
  }

  console.log(`Granted ${role.name} (${role.slug}) to ${email}.`);
  await prisma.$disconnect();
}

main();
