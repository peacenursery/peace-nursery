export const dynamic = "force-dynamic";

import { QrReport } from "@/components/shared/qr-report";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { qrFilter, qrReport, qrReportProducts } from "@/lib/qr-report";

/** Scans, carts and sales from the QRs in every shop. */
export default async function AdminInShopPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermissionOrRedirect("analytics", "read");
  const search = await props.searchParams;
  const { outletId } = qrFilter(search);
  const [report, products, outlets, seesCustomers] = await Promise.all([
    qrReport({ ...qrFilter(search), outletId }),
    qrReportProducts(outletId),
    prisma.outlet.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    can("user", "read"),
  ]);
  return (
    <QrReport
      report={report}
      pathname="/admin/in-shop"
      search={search}
      products={products}
      outlets={outlets}
      showContact={seesCustomers}
      hrefOf={{
        purchase: (p) => (p.orderId ? `/admin/orders/${p.orderId}` : `/admin/outlets/${p.outlet.id}`),
        product: (id) => `/admin/products/${id}`,
      }}
    />
  );
}
