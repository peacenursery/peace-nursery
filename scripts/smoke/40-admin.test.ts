/**
 * The /admin/* tier.
 *
 * No human account has ever opened /admin on this database. Every admin page
 * is rendered here as three actors — anonymous, a signed-in customer with no
 * membership (which is what every real customer account looks like), and
 * SUPER_ADMIN — plus a narrow slice of the fine-grained role matrix. Real,
 * novel failures are the point of this file, not a bug in the test.
 *
 * Two authorization layers exist and do NOT line up 1:1:
 *  - app/(admin)/admin/layout.tsx -> requireAdminOrRedirect() is COARSE: it
 *    only asks "does this user hold any platform membership at all". It runs
 *    for every /admin/* page, dynamic segments included, before params are
 *    even read — so it alone decides the anonymous/roleless verdicts below.
 *  - lib/auth-guard.ts -> requirePermission(resource, action) is FINE: it is
 *    called from inside individual `lib/actions/*.ts` functions, which pages
 *    call directly during render. requirePermission THROWS, which is right
 *    inside an action but wrong during a render — it lands in the error
 *    boundary, so a staff member missing one grant saw "something went wrong"
 *    instead of a denial.
 *
 *    This tier originally recorded that behaviour on /admin/customers,
 *    /admin/support and /admin/analytics, and found /admin/settings performing
 *    no fine-grained check at all (any role with inventory:read could read the
 *    whole roles-and-permissions table). All four now call
 *    requirePermissionOrRedirect() up front and bounce to /admin, which is
 *    what section 5 below asserts.
 *
 *    Coverage is still uneven: /admin/rules/new performs no fine-grained
 *    check and renders for any staff member.
 */

import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { routesIn, concreteUrl, BOGUS_ID } from "../harness/routes";
import { renderCheck, explain, hasContent, decodeFlight } from "../harness/render";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants";

const IP = fileIp(import.meta.url);

const adminRoutes = await routesIn("admin");
const staticRoutes = adminRoutes.filter((r) => !r.dynamic);
const dynamicRoutes = adminRoutes.filter((r) => r.dynamic);

let admin: Actor;
let plain: Actor;

beforeAll(async () => {
  admin = await makeActor("admin", "SUPER_ADMIN");
  plain = await makeActor("plaincustomer");
});

afterAll(async () => {
  if (admin) await destroyActor(admin);
  if (plain) await destroyActor(plain);
});

// ── 1. Anonymous -> every admin route redirects to login ──────────────────

describe("anonymous -> every admin route redirects to /auth/login", () => {
  for (const route of adminRoutes) {
    test(
      `${route.url} anonymous redirects to /auth/login`,
      async () => {
        const r = await renderCheck(route.url, { ip: IP });
        console.log(`[anon] ${explain(r)}`);
        expect(r.kind, explain(r)).toBe("redirect");
        expect(r.kind === "redirect" && r.to.includes("/auth/login"), explain(r)).toBe(true);
      },
      60_000,
    );
  }
});

// ── 2. Signed in, roleless -> must never reach an admin page ──────────────

describe("signed in but roleless -> never ok (privilege escalation check)", () => {
  for (const route of adminRoutes) {
    test(
      `${route.url} roleless customer must not get ok`,
      async () => {
        const r = await renderCheck(route.url, { cookie: plain.cookie, ip: IP });
        console.log(`[roleless] ${explain(r)}`);
        expect(r.kind, explain(r)).not.toBe("ok");
        expect(["redirect", "not-found"], explain(r)).toContain(r.kind);
      },
      60_000,
    );
  }
});

// ── 3. SUPER_ADMIN -> every static admin route renders ok with content ────

/** Old addresses that now forward on purpose, and where to. */
const MOVED: Record<string, string> = {
  // Gift cards live on the coupons page now (app/(admin)/admin/gift-cards/page.tsx).
  "/admin/gift-cards": "/admin/coupons#gift-cards",
};

describe("SUPER_ADMIN -> static admin routes render ok", () => {
  for (const [from, to] of Object.entries(MOVED)) {
    test(`${from} as SUPER_ADMIN -> forwards to ${to}`, async () => {
      const r = await renderCheck(from, { cookie: admin.cookie, ip: IP });
      expect(r.kind === "redirect" && r.to, explain(r)).toBe(to);
    });
  }
  for (const route of staticRoutes.filter((r) => !(r.url in MOVED))) {
    // /admin/support redirects to /admin on purpose while the support chat is
    // deferred (SUPPORT_CHAT_ENABLED, lib/constants.ts).
    test.skipIf(route.url.startsWith("/admin/support") && !SUPPORT_CHAT_ENABLED)(
      `${route.url} as SUPER_ADMIN -> ok`,
      async () => {
        const r = await renderCheck(route.url, { cookie: admin.cookie, ip: IP });
        console.log(`[super_admin] ${explain(r)}`);
        expect(r.kind, explain(r)).toBe("ok");
        expect(hasContent(r), explain(r)).toBe(true);
      },
      60_000,
    );
  }
});

// ── 4. Dynamic admin routes -> bogus id is not-found, never a crash ───────

/** Pages whose body is a client-only editor, with a field every record has. */
const CLIENT_RENDERED: Record<string, string> = {
  // The visual rule editor (components/admin/rules/rule-edit-form.tsx).
  "/admin/rules/[id]": '"stackingStrategy"',
};

describe("dynamic admin routes -> bogus id -> not-found (never error)", () => {
  for (const route of dynamicRoutes) {
    const bogusUrl = route.url.replace(/\[[^\]]+\]/, BOGUS_ID);

    test(
      `${route.url} fixture resolves, then bogus id -> not-found`,
      async () => {
        // This suite's own customer: another suite may delete any it borrowed.
        const real = route.url === "/admin/customers/[id]" ? `/admin/customers/${plain.userId}` : await concreteUrl(route);
        if (!real) {
          console.warn(`[dynamic] SKIP ${route.url} — no fixture row in the dev database`);
          return;
        }

        // Bonus coverage: the real row should render fine for SUPER_ADMIN —
        // this is what "SUPER_ADMIN can reach everything" means for the
        // routes test 3 deliberately excludes.
        const ok = await renderCheck(real, { cookie: admin.cookie, ip: IP });
        console.log(`[dynamic real] ${explain(ok)}`);
        expect(ok.kind, explain(ok)).toBe("ok");
        if (route.url in CLIENT_RENDERED) {
          // Drawn in the browser: the server HTML is a placeholder, so check
          // the record's data reached the page instead.
          expect(decodeFlight(ok.html), explain(ok)).toContain(CLIENT_RENDERED[route.url]);
        } else {
          expect(hasContent(ok), explain(ok)).toBe(true);
        }

        const bogus = await renderCheck(bogusUrl, { cookie: admin.cookie, ip: IP });
        console.log(`[dynamic bogus] ${explain(bogus)}`);
        expect(bogus.kind, explain(bogus)).toBe("not-found");
      },
      60_000,
    );
  }
});

/**
 * concreteUrl() only resolves the routes below (paramResolvers in
 * scripts/harness/routes.ts) — a loud reminder if a new dynamic admin route
 * is added without a resolver, so it silently falls through the loop above
 * with no coverage at all.
 */
test("every dynamic admin route has a fixture resolver", () => {
  const expected = [
    "/admin/products/[id]",
    "/admin/rules/[id]",
    "/admin/outlets/[id]",
    "/admin/support/[id]",
    "/admin/orders/[id]",
    "/admin/customers/[id]",
    "/admin/riders/[id]",
    "/admin/categories/[id]",
    "/admin/coupons/[code]",
  ];
  const found = dynamicRoutes.map((r) => r.url).sort();
  expect(found, `discovered dynamic admin routes: ${found.join(", ")}`).toEqual([...expected].sort());
});

// ── 5. Fine-grained role matrix ────────────────────────────────────────────
//
// Grounded in prisma/seed.ts's ROLE_PERMISSIONS map, cross-checked against
// what each target page's server-side data fetch actually calls
// (requirePermission(resource, action) inside lib/actions/*.ts). "Yes" pages
// below are picked so every requirePermission call the page makes is covered
// by the role's grant — a deterministic "ok". "No" pages are picked so the
// role holds NONE of the permission the page's first data call needs.
//
// All four "no" cases now resolve to a redirect to /admin, because each of
// those pages calls requirePermissionOrRedirect() before fetching. They are
// asserted as "not ok" rather than specifically "redirect" so the check stays
// about the access decision, not about how the denial happens to be rendered.

type RoleCase = {
  role: string;
  label: string;
  yes: { url: string; note: string };
  no: { url: string; note: string; expectNotOk: boolean };
};

const ROLE_CASES: RoleCase[] = [
  {
    role: "ANALYST",
    label: "analyst",
    // ANALYST: analytics:"*", product:["read"], order:["read"],
    // inventory:["read"], user:["read"]. No "settings", no "coupon".
    yes: { url: "/admin/analytics", note: "analytics:read — granted via analytics:*" },
    no: {
      url: "/admin/settings",
      note:
        "ANALYST holds no `settings` permission. This page used to perform no " +
        "fine-grained check of its own — it only called the old location/zone " +
        "reads (inventory:read), which ANALYST does hold, so the whole " +
        "roles-and-permissions table was readable without any settings grant. It now " +
        "calls requirePermissionOrRedirect('settings','read'), which bounces to /admin " +
        "rather than throwing into the error boundary.",
      expectNotOk: true,
    },
  },
  {
    role: "CONTENT_MANAGER",
    label: "contentmgr",
    // CONTENT_MANAGER: product:["read","update"], category:["read","update"],
    // analytics:["read"], content:"*". No "user".
    yes: { url: "/admin/content", note: "content:read — granted via content:*" },
    no: {
      url: "/admin/customers",
      note:
        "getUsers() calls requirePermission('user','read'); CONTENT_MANAGER has no " +
        "`user` grant in the seed at all, so this should never be ok. The page now calls requirePermissionOrRedirect up front, so the denial is a redirect to /admin rather than a render that throws into the error boundary.",
      expectNotOk: true,
    },
  },
  {
    role: "INVENTORY_MANAGER",
    label: "inventorymgr",
    // INVENTORY_MANAGER: product:["read"], inventory:"*",
    // quick:["inventory_update"], order:["read"], analytics:["read"]. No "support".
    yes: { url: "/admin/stock", note: "inventory:read — granted via inventory:*" },
    no: {
      url: "/admin/support",
      note:
        "getSupportQueue() calls requirePermission('support','read'); " +
        "INVENTORY_MANAGER has no `support` grant in the seed at all, so this " +
        "should never be ok.",
      expectNotOk: true,
    },
  },
  {
    role: "CUSTOMER_SUPPORT",
    label: "supportstaff",
    // CUSTOMER_SUPPORT: support:"*", order:["read","cancel"], user:["read"],
    // product:["read"]. No "analytics".
    // /admin/support itself is switched off while the chat is deferred, so the
    // "yes" case is the order list support staff work from.
    yes: { url: "/admin/orders", note: "order:read — granted to CUSTOMER_SUPPORT" },
    no: {
      url: "/admin/analytics",
      note:
        "getOrderAnalytics() (and every other call on that page) calls " +
        "requirePermission('analytics','read'); CUSTOMER_SUPPORT has no `analytics` " +
        "grant in the seed at all, so this should never be ok. The page now calls requirePermissionOrRedirect up front, so the denial is a redirect to /admin rather than a render that throws into the error boundary.",
      expectNotOk: true,
    },
  },
];

describe("per-role access matrix (ANALYST / CONTENT_MANAGER / INVENTORY_MANAGER / CUSTOMER_SUPPORT)", () => {
  const actors: Partial<Record<string, Actor>> = {};

  beforeAll(async () => {
    for (const c of ROLE_CASES) {
      actors[c.role] = await makeActor(c.label, c.role);
    }
  });

  afterAll(async () => {
    for (const c of ROLE_CASES) {
      const a = actors[c.role];
      if (a) await destroyActor(a);
    }
  });

  for (const c of ROLE_CASES) {
    test(
      `${c.role} -> ${c.yes.url} should be reachable (${c.yes.note})`,
      async () => {
        const actor = actors[c.role]!;
        const r = await renderCheck(c.yes.url, { cookie: actor.cookie, ip: IP });
        console.log(`[matrix yes] ${c.role} ${explain(r)}`);
        expect(r.kind, explain(r)).toBe("ok");
        expect(hasContent(r), explain(r)).toBe(true);
      },
      60_000,
    );

    test(
      `${c.role} -> ${c.no.url} (${c.no.expectNotOk ? "should not be ok" : "ambiguous — asserting not error"})`,
      async () => {
        const actor = actors[c.role]!;
        const r = await renderCheck(c.no.url, { cookie: actor.cookie, ip: IP });
        console.log(`[matrix no] ${c.role} ${explain(r)} — ${c.no.note}`);
        if (c.no.expectNotOk) {
          expect(r.kind, explain(r)).not.toBe("ok");
        } else {
          expect(r.kind, explain(r)).not.toBe("error");
        }
      },
      60_000,
    );
  }
});
