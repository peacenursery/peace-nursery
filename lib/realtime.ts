import "server-only";
import { Client } from "pg";
import { prisma } from "@/lib/prisma";

/**
 * Realtime nudges over Postgres LISTEN/NOTIFY, delivered to browsers as
 * Server-Sent Events (app/api/realtime/route.ts, lib/use-nudge.ts).
 *
 * A nudge carries NO data, only "something of this kind changed for this
 * user"; the open widget refetches through its authorised server actions.
 * Postgres stays the only source of truth and the server actions the only
 * read path; realtime is a doorbell. NOTIFY rather than an in-memory bus so
 * it reaches every app process (pm2 cluster, a second container).
 *
 * Kinds: "support" (support and delivery chat), "notification" (the bell).
 */
export type NudgeKind = "support" | "notification";
const CHANNEL = "pn_nudge";

/** Never throws: a missed nudge costs a stale widget until the next refetch. */
export async function nudge(userId: string, kind: NudgeKind): Promise<void> {
  try {
    await prisma.$executeRaw`SELECT pg_notify(${CHANNEL}, ${`${userId}:${kind}`})`;
  } catch (error) {
    console.warn("[realtime] nudge failed", error);
  }
}

export const nudgeSupport = (userId: string) => nudge(userId, "support");

// ─── Listener (one per process) ─────────────────

type Listener = (kind: NudgeKind) => void;
const hub = globalThis as typeof globalThis & {
  __pnNudge?: { listeners: Map<string, Set<Listener>>; client: Promise<Client> | null };
};
const state = (hub.__pnNudge ??= { listeners: new Map(), client: null });

function connect(): Promise<Client> {
  state.client ??= (async () => {
    // Its own connection: LISTEN holds it for good, and the Prisma pool
    // (or a transaction-mode pooler) can't.
    const client = new Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
    let dead = false;
    const retry = (error?: unknown) => {
      if (dead) return;
      dead = true;
      if (error) console.warn("[realtime] listener lost, reconnecting", error);
      state.client = null;
      client.removeAllListeners();
      client.end().catch(() => {});
      if (state.listeners.size > 0) setTimeout(() => void connect().catch(retry), 2000);
    };
    client.on("error", retry);
    client.on("end", () => retry(new Error("connection ended")));
    client.on("notification", (msg) => {
      const [userId, kind] = (msg.payload ?? "").split(":");
      for (const fn of state.listeners.get(userId) ?? []) fn(kind as NudgeKind);
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);
    } catch (error) {
      retry(error);
      throw error;
    }
    return client;
  })();
  return state.client;
}

/** Calls `fn` for every nudge to `userId` until the returned function is called. */
export async function subscribe(userId: string, fn: Listener): Promise<() => void> {
  await connect();
  const set = state.listeners.get(userId) ?? new Set();
  set.add(fn);
  state.listeners.set(userId, set);
  return () => {
    set.delete(fn);
    if (set.size === 0) state.listeners.delete(userId);
  };
}
