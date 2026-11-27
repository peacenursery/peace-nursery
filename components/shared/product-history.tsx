import { productHistory } from "@/lib/product-history";
import { Panel, EmptyRow } from "@/components/admin/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dateTime } from "@/components/admin/detail-blocks";

const FIELD_LABELS: Record<string, string> = {
  PRICE: "Price",
  COMPARE_PRICE: "MRP",
  COMMISSION: "Commission",
  CHARGES: "Charges",
  STATUS: "Status",
};
const SOURCE_LABELS: Record<string, string> = { ADMIN: "Peace Nursery", OUTLET: "Outlet", APPROVAL: "Review" };

const show = (field: string, v: string | null) =>
  v == null ? "—" : field === "PRICE" || field === "COMPARE_PRICE" ? `₹${Number(v).toLocaleString("en-IN")}` : v;

/** Every price and commission change on a product, newest first. Server component. */
export async function ProductHistory({ productId }: { productId: string }) {
  const rows = await productHistory(productId);
  if (rows.length === 0) {
    return (
      <Panel title="Price and commission history" bodyClassName="p-0">
        <EmptyRow message="No price or commission changes yet." hint="Every change from here on is listed with who made it." />
      </Panel>
    );
  }
  return (
    <Panel title="Price and commission history" description="Who changed what, and when." bodyClassName="p-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>What</TableHead>
            <TableHead>From</TableHead>
            <TableHead>To</TableHead>
            <TableHead>By</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(r.createdAt)}</TableCell>
              <TableCell>
                {FIELD_LABELS[r.field] ?? r.field}
                {r.variantName && <span className="text-muted-foreground"> · {r.variantName}</span>}
                {r.note && <span className="block text-xs text-muted-foreground">{r.note}</span>}
              </TableCell>
              <TableCell className="text-muted-foreground">{show(r.field, r.fromValue)}</TableCell>
              <TableCell className="font-medium">{show(r.field, r.toValue)}</TableCell>
              <TableCell>
                {r.by}
                <span className="block text-xs text-muted-foreground">{SOURCE_LABELS[r.source] ?? r.source}</span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}
