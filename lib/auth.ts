import { cache } from "react";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

const nextAuth = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
  ],
  pages: {
    signIn: "/auth/login",
  },
  callbacks: {
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
      }
      return session;
    },
    // Runs as the proxy (middleware) authorization check for every request
    // matched by proxy.ts's matcher. Without this callback next-auth v5
    // defaults `authorized` to `true` for every request, so the middleware
    // only *annotates* requests instead of blocking them.
    //
    // This check is intentionally optimistic: it only confirms a session
    // exists (from the already-resolved `auth` object), it does not query
    // the database for the user's role. Proxy/middleware runs on every
    // matched request, including prefetches, so per-request DB role lookups
    // here would be wasteful and, per Next.js's own guidance, proxy should
    // not be the sole line of defense anyway. The real role check for
    // /admin/* lives in app/(admin)/admin/layout.tsx via requireAdminOrRedirect(),
    // which genuinely blocks non-admins server-side, and every admin write
    // action additionally calls requireAdmin() itself (defence in depth,
    // since Server Actions are reachable independently of any page/matcher).
    authorized({ auth: session, request }) {
      const isLoggedIn = !!session?.user;
      const { pathname } = request.nextUrl;

      if (pathname.startsWith("/admin")) {
        return isLoggedIn; // role check happens in the admin layout
      }
      if (pathname.startsWith("/account")) {
        return isLoggedIn;
      }
      return true;
    },
  },
});

export const { handlers, signIn, signOut } = nextAuth;

/**
 * One session lookup per request.
 *
 * With database sessions, every `auth()` is two queries (Session, then User).
 * A single page render calls it from the layout, the page, the header's cart
 * count, the notification bell, the support badge, the wishlist check and more
 * — each one an independent round trip to the same two rows. Memoising per
 * request turns a dozen identical lookups into one.
 *
 * Only the bare `auth()` call is memoised. The same export is also the
 * proxy/middleware entry point (`export { auth as proxy }`) and has a
 * wrapper form, `auth(handler)`; both pass arguments and go straight through.
 * Outside a React render (route handlers, the proxy) `cache` is a pass-through,
 * so nothing there changes.
 */
const sessionForRequest = cache(() => nextAuth.auth());

export const auth = ((...args: unknown[]) =>
  args.length === 0
    ? sessionForRequest()
    : (nextAuth.auth as (...a: unknown[]) => unknown)(...args)) as typeof nextAuth.auth;
