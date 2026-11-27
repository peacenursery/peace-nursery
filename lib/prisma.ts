import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = `${process.env.DATABASE_URL}`;

function createClient() {
  // On a serverless host every function instance gets its own pool, so it
  // stays small there. The Docker server (one long-lived process next to
  // Postgres, max_connections=100) keeps pg's default of 10.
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
//
// The guard is keyed on the generated PrismaClient class: after
// `prisma generate` (a new column, a new model) the generated module is
// re-evaluated with a new class, and the old cached client — which doesn't
// know the new fields — is replaced instead of failing every query that uses
// them until someone restarts `next dev`. The old one is left open, not
// disconnected: modules that weren't reloaded may still hold it.
const globalForPrisma = globalThis as unknown as { __prisma?: PrismaClient; __prismaClass?: unknown };

if (globalForPrisma.__prisma && globalForPrisma.__prismaClass !== PrismaClient) {
  globalForPrisma.__prisma = undefined;
}

const prisma = globalForPrisma.__prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__prisma = prisma;
  globalForPrisma.__prismaClass = PrismaClient;
}

export { prisma };
