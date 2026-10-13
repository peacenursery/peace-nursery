import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser Supabase client. Reads the session from the same cookies the server
 * writes, so a realtime subscription authenticates as the signed-in user.
 * Used for realtime only — auth flows run in server actions.
 */
export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
}
