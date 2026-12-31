export const dynamic = "force-dynamic";

import Link from "next/link";
import { MapPin, PackageCheck, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { pageSlice } from "@/lib/validation";
import { AdminPagination } from "@/components/admin/admin-pagination";

export const metadata = { title: "Our nurseries", alternates: { canonical: "/stores" } };

/** Every live store, with the one number anyone can check: orders delivered. */
export default async function StoresPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const search = await props.searchParams;
  const at = pageSlice(search.page, 24);
  const [outlets, total] = await Promise.all([
    prisma.outlet.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, slug: true, name: true, type: true, city: true, state: true, logo: true, about: true },
      orderBy: [{ type: "asc" }, { name: "asc" }, { id: "asc" }],
      skip: at.skip,
      take: at.take,
    }),
    prisma.outlet.count({ where: { status: "ACTIVE" } }),
  ]);
  const delivered = await prisma.delivery.groupBy({
    by: ["outletId"],
    where: { status: "DELIVERED", outletId: { in: outlets.map((o) => o.id) } },
    _count: true,
  });
  const count = new Map(delivered.map((d) => [d.outletId, d._count]));

  return (
    <div className="pn-container py-12">
      <h1>Our nurseries</h1>
      <p className="pn-lede mt-3 max-w-2xl">
        Every plant comes from one of these. Open a store to see what it sells, its delivery record and reviews from people who ordered from it.
      </p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {outlets.map((o) => (
          <li key={o.id}>
            <Link href={`/store/${o.slug}`} className="pn-card flex h-full gap-4 p-5 transition-transform hover:-translate-y-0.5">
              {o.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={o.logo} alt="" className="size-14 shrink-0 rounded-full object-cover" />
              ) : (
                <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-pn-sage-100">
                  <Store className="size-6 text-pn-green-700" aria-hidden />
                </span>
              )}
              <div className="min-w-0">
                <p className="pn-eyebrow text-pn-green-700">{o.type === "OWN" ? "Peace Nursery" : "Partner"}</p>
                <h2 className="mt-1 text-lg">{o.name}</h2>
                <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="size-3.5" aria-hidden />
                  {o.city}, {o.state}
                </p>
                {!!count.get(o.id) && (
                  <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                    <PackageCheck className="size-3.5" aria-hidden />
                    {count.get(o.id)!.toLocaleString("en-IN")} order{count.get(o.id) === 1 ? "" : "s"} delivered
                  </p>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname="/stores" searchParams={search} noun={["nursery", "nurseries"]} />
    </div>
  );
}
