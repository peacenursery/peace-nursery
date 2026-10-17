import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Two jobs, both cheap:
 *
 * 1. Keep the Supabase session alive. Access tokens are short-lived and Server
 *    Components can't write cookies, so a refreshed token has to be persisted
 *    here, on every request, or users get signed out mid-visit.
 * 2. Optimistically bounce signed-out visitors away from /account, /admin
 *    and /outlet.
 *    Only "is there a valid token" — no database. The real checks are auth()
 *    and lib/auth-guard.ts, which every page and action calls itself (Server
 *    Actions are reachable without passing through any matcher).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          // Onto the request so this render sees the new token, and onto the
          // response so the browser keeps it.
          for (const { name, value } of toSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of toSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    }
  );

  // Refreshes an expired token as a side effect. Nothing may run between
  // creating the client and this call, or the refresh can be lost.
  const { data } = await supabase.auth.getClaims();

  const { pathname, search } = request.nextUrl;
  const isProtected =
    pathname.startsWith("/account") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/outlet");

  if (isProtected && !data?.claims) {
    const login = request.nextUrl.clone();
    login.pathname = "/auth/login";
    login.search = `?next=${encodeURIComponent(pathname + search)}`;
    const redirect = NextResponse.redirect(login);
    // Carry over any cookie changes (e.g. a cleared, dead session).
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}

export const config = {
  // Everything except static assets — session refresh has to run on every
  // page and action request, not just the protected ones.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|assets/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|js|txt|xml|webmanifest)$).*)",
  ],
};
