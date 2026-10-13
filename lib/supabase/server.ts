import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/**
 * Supabase client bound to the request's auth cookies, acting as the signed-in
 * user. Used for auth calls only — data goes through Prisma, never PostgREST
 * (the Data API grants nothing on our tables).
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(URL, PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. Safe to ignore: proxy.ts
          // refreshes the session on every request, so a token rotated here is
          // persisted there on the next one.
        }
      },
    },
  });
}

/**
 * Secret-key client: bypasses RLS and can administer users. Server-only, and
 * never bound to a request's cookies.
 */
export function createSupabaseAdminClient() {
  return createClient(URL, process.env.SUPABASE_SECRET_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
