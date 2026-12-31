export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { QrReport } from "@/components/shared/qr-report";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { qrFilter, qrReport, qrReportProducts } from "@/lib/qr-report";

/** What the QRs on this shop's shelves led to. */
export default async function OutletQrReportPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await props.params;
  const search = await props.searchParams;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_earnings", "read")) notFound();
  const outletId = access.outlet.id;
  const [report, products] = await Promise.all([
    qrReport({ ...qrFilter(search), outletId, asShop: true }),
    qrReportProducts(outletId),
  ]);
  const canOrders = outletCan(access, "outlet_order", "read");
  return (
    <QrReport
      report={report}
      pathname={`/outlet/${slug}/qr-report`}
      search={search}
      products={products}
      shop={slug}
      showContact
      hrefOf={{
        purchase: (p) => (p.deliveryId && canOrders ? `/outlet/${slug}/orders/${p.deliveryId}` : `/outlet/${slug}/sales?search=${p.number}`),
      }}
    />
  );
}
