import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-cookie";

/**
 * Optimistically bounces signed-out visitors away from /account, /admin and
 * /outlet: only "is there a session cookie", no database. The real checks
 * are auth() and lib/auth-guard.ts, which every page and action calls itself
 * (Server Actions are reachable without passing through any matcher).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const login = request.nextUrl.clone();
  login.pathname = "/auth/login";
  login.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/account/:path*", "/admin/:path*", "/outlet/:path*"],
};
