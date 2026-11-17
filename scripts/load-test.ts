/**
 * Storefront load test: N simulated shoppers browse public pages at once.
 *
 *   bun scripts/load-test.ts                       # 50 users, 60s, localhost
 *   PN_BASE_URL=https://<app>.vercel.app USERS=2000 RAMP=60 DURATION=120 \
 *     bun scripts/load-test.ts
 *
 * Read-only on purpose: it only GETs pages a logged-out visitor can open (home,
 * shop, product pages, stores, city pages from the sitemap). No cart, checkout,
 * login or API calls, so it never writes orders or holds stock.
 *
 * Each user: open a random page, read the whole response, wait THINK_MS
 * (1–3s by default, like a person reading), repeat. Users start evenly over
 * RAMP seconds, then everyone keeps browsing for DURATION seconds.
 *
 * Exit code 1 if more than 1% of requests failed or p95 is above P95_LIMIT_MS,
 * so it can gate a release.
 *
 * Mind the free plans when pointing it at Vercel: 2000 users for 2 minutes is
 * roughly 100k requests, about a tenth of Hobby's monthly function calls.
 * Vercel's firewall may also answer 429 to one IP sending this much; that
 * shows up as "429" in the status table, not as an app failure.
 */

const BASE = (process.env.PN_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const USERS = Number(process.env.USERS ?? 50);
const RAMP_S = Number(process.env.RAMP ?? 10);
const DURATION_S = Number(process.env.DURATION ?? 60);
const THINK_MIN = Number(process.env.THINK_MIN_MS ?? 1000);
const THINK_MAX = Number(process.env.THINK_MAX_MS ?? 3000);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 30000);
const P95_LIMIT_MS = Number(process.env.P95_LIMIT_MS ?? 3000);

// Pages to browse. The sitemap adds real product, store and city URLs.
async function loadUrls(): Promise<string[]> {
  const urls = new Set(["/", "/shop", "/shop?page=2", "/stores", "/search?q=money"]);
  try {
    const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
    for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const u = new URL(loc);
      urls.add(u.pathname + u.search); // sitemap may carry the prod host; hit BASE
    }
  } catch (e) {
    console.warn(`sitemap unavailable (${(e as Error).message}); using fixed pages only`);
  }
  return [...urls];
}

// Group by route so a slow product page is not hidden by fast static pages.
function routeOf(path: string): string {
  const p = path.split("?")[0];
  if (p === "/") return "/";
  const [, first, second] = p.split("/");
  return second ? `/${first}/[slug]` : `/${first}`;
}

type Sample = { route: string; ms: number; status: number | string };
const samples: Sample[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

async function hit(path: string) {
  const start = performance.now();
  let status: number | string;
  try {
    const res = await fetch(BASE + path, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "manual",
    });
    await res.arrayBuffer(); // a page isn't served until its body is
    status = res.status;
  } catch (e) {
    status = (e as Error).name === "TimeoutError" ? "timeout" : "network";
  }
  samples.push({ route: routeOf(path), ms: performance.now() - start, status });
}

async function user(urls: string[], startDelay: number, endAt: number) {
  await sleep(startDelay);
  while (Date.now() < endAt) {
    await hit(pick(urls));
    await sleep(THINK_MIN + Math.random() * (THINK_MAX - THINK_MIN));
  }
}

const pct = (sorted: number[], p: number) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0;
const ok = (s: Sample) => typeof s.status === "number" && s.status < 400;

function report(elapsedS: number) {
  const byRoute = new Map<string, Sample[]>();
  for (const s of samples) {
    if (!byRoute.has(s.route)) byRoute.set(s.route, []);
    byRoute.get(s.route)!.push(s);
  }

  const rows = [...byRoute, ["ALL", samples] as const].map(([route, ss]) => {
    const ms = ss.map((s) => s.ms).sort((a, b) => a - b);
    return {
      route,
      requests: ss.length,
      failed: ss.filter((s) => !ok(s)).length,
      p50: Math.round(pct(ms, 50)),
      p95: Math.round(pct(ms, 95)),
      p99: Math.round(pct(ms, 99)),
      max: Math.round(ms.at(-1) ?? 0),
    };
  });
  console.table(rows);

  const statuses: Record<string, number> = {};
  for (const s of samples) statuses[s.status] = (statuses[s.status] ?? 0) + 1;
  console.log("status counts:", statuses);

  const all = rows.at(-1)!;
  const failRate = all.requests ? all.failed / all.requests : 1;
  console.log(
    `${all.requests} requests in ${elapsedS.toFixed(0)}s ` +
      `(${(all.requests / elapsedS).toFixed(1)} req/s), ` +
      `${(failRate * 100).toFixed(2)}% failed, p95 ${all.p95}ms`
  );
  return failRate <= 0.01 && all.p95 <= P95_LIMIT_MS;
}

const urls = await loadUrls();
console.log(
  `${BASE}: ${USERS} users, ramp ${RAMP_S}s, then ${DURATION_S}s, over ${urls.length} pages`
);

const t0 = Date.now();
const endAt = t0 + (RAMP_S + DURATION_S) * 1000;
const progress = setInterval(
  () => console.log(`  ${Math.round((Date.now() - t0) / 1000)}s: ${samples.length} requests`),
  10000
);
await Promise.all(
  Array.from({ length: USERS }, (_, i) => user(urls, (i / USERS) * RAMP_S * 1000, endAt))
);
clearInterval(progress);

process.exit(report((Date.now() - t0) / 1000) ? 0 : 1);

export {}; // top-level await needs a module
