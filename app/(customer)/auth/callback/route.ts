import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/constants";

/**
 * Where Supabase sends the browser back after Google sign-in, or after someone
 * clicks the link in a confirmation email instead of typing the code. Trades
 * the one-time `code` for a session (PKCE — the verifier is in a cookie set
 * when the flow started, so this only works in the browser that began it).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    console.warn("[auth] code exchange failed:", error.message);
  }

  return NextResponse.redirect(`${origin}/auth/login?error=callback`);
}
