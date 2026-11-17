import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = `${process.env.DATABASE_URL}`;

function createClient() {
  // On Vercel every function instance gets its own pool, and a traffic spike
  // starts many instances at once. Supabase's free pooler allows ~200 clients
  // in total, so pg's default of 10 per instance runs out at ~20 instances.
  // 3 per instance holds out to ~60. A long-lived server (next start) keeps
  // pg's default.
  // ponytail: fixed cap; raise it with the Supabase plan's pooler limit.
  const adapter = new PrismaPg({
    connectionString,
    max: process.env.VERCEL ? 3 : 10,
  });
  return new PrismaClient({
    adapter,
    // Set PRISMA_LOG_QUERIES=1 to see every statement in the dev server
    // output. This is how query counts per page are measured; leave it off
    // otherwise, the output is very noisy.
    log: process.env.PRISMA_LOG_QUERIES ? ["query"] : [],
  });
}

// One client per server process.
//
// In `next dev` every hot reload re-evaluates this module. Without the
// globalThis guard each reload built a brand new PrismaClient, and with it a
// brand new pg connection pool, while the old pool stayed open — so a long dev
// session slowly accumulated idle connections until the database refused new
// ones. In production the module is evaluated once, so the guard is inert.
const globalForPrisma = globalThis as unknown as { __prisma?: PrismaClient };

const prisma = globalForPrisma.__prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__prisma = prisma;
}

export { prisma };
