export const dynamic = "force-dynamic";

import Link from "next/link";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";

export default async function OutletProductsPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);

  const products = await prisma.product.findMany({
    where: { ownerOutletId: access.outlet.id, kind: "OUTLET" },
    select: {
      id: true,
      name: true,
      status: true,
      reviewNote: true,
      variants: { select: { price: true }, orderBy: { sortOrder: "asc" } },
      _count: { select: { variants: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  const pendingEdits = new Set(
    (
      await prisma.changeRequest.findMany({
        where: { outletId: access.outlet.id, kind: "OUTLET_PRODUCT_EDIT", status: "PENDING" },
        select: { targetId: true },
      })
    ).map((r) => r.targetId)
  );

  return (
    <>
      <PageHeader
        title="My products"
        description="Plants and things only your nursery sells. Each one is checked by our catalogue team before customers see it; your price and stock are yours to change any time."
        actions={
          outletCan(access, "outlet_product", "create") && (
            <Button size="sm" asChild>
              <Link href={`/outlet/${slug}/products/new`}>
                <Plus data-icon="inline-start" />
                New product
              </Link>
            </Button>
          )
        }
      />
      <Panel bodyClassName="p-0">
        {products.length === 0 ? (
          <EmptyRow message="No products of your own yet" hint="Add the first one — it goes to review straight away." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Sizes</TableHead>
                <TableHead className="text-right">From</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <Link href={`/outlet/${slug}/products/${p.id}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                    {p.status === "REJECTED" && p.reviewNote && (
                      <span className="block text-xs text-muted-foreground">{p.reviewNote}</span>
                    )}
                  </TableCell>
                  <TableCell>{p._count.variants}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {p.variants.length ? `₹${Math.min(...p.variants.map((v) => Number(v.price)))}` : "—"}
                  </TableCell>
                  <TableCell className="space-x-1">
                    <StatusPill status={p.status} />
                    {pendingEdits.has(p.id) && <StatusPill status="PENDING_REVIEW" label="Edit in review" />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
