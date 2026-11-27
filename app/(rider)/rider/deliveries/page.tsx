export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { PageHeader } from "@/components/admin/page-header";
import { DeliveriesTable } from "@/components/rider/deliveries-table";
import { loadRun } from "@/lib/rider-run";

export const metadata: Metadata = { title: "Deliveries" };

/** Every delivery this person has had: the same table as Today, on its own page. */
export default async function RiderDeliveriesPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await auth();
  const riderId = session!.user!.id!;
  const [search, run] = await Promise.all([props.searchParams, loadRun(riderId)]);

  return (
    <div className="space-y-5">
      <PageHeader title="Deliveries" description="Everything assigned to you. Filter by stage, place, payment or price." />
      <DeliveriesTable riderId={riderId} search={search ?? {}} pathname="/rider/deliveries" run={run} />
    </div>
  );
}
