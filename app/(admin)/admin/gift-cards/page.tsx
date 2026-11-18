export const dynamic = "force-dynamic";

import { getGiftCards } from "@/lib/actions/gift-cards";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { IssueGiftCardDialog, GiftCardRowActions } from "@/components/admin/gift-card-dialog";
import {
  EmptyRow,
  PageHeader,
  Panel,
  StatTile,
} from "@/components/admin/page-header";
import { formatDate } from "@/lib/utils";
import { StatusPill } from "@/components/shared/status-pill";

export default async function GiftCardsPage() {
  const cards = await getGiftCards();

  const outstanding = cards
    .filter((c) => c.status === "ACTIVE")
    .reduce((sum, c) => sum + c.balance, 0);

  return (
    <>
      <PageHeader
        title="Gift cards"
        description="Stored value customers can spend here. A gift card pays part of an order — it does not discount it."
        actions={<IssueGiftCardDialog />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Outstanding"
          value={`₹${outstanding.toLocaleString("en-IN")}`}
          hint="Unspent on active cards, already promised"
        />
      </div>

      <Panel title="All cards" bodyClassName="p-0">
        {cards.length === 0 ? (
          <EmptyRow
            message="No gift cards issued yet"
            hint="Issuing one creates a code with a balance a customer can spend at checkout."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Issued to</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cards.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono text-xs">{c.code}</TableCell>
                  <TableCell className="text-sm">
                    {c.issuedToEmail ?? (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    ₹{c.initialAmount.toLocaleString("en-IN")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    ₹{c.balance.toLocaleString("en-IN")}
                  </TableCell>
                  <TableCell>
                    {/* A fully-spent active card is neither active nor
                        cancelled, so it gets its own wording rather than
                        claiming to still be usable. */}
                    {c.balance <= 0 && c.status === "ACTIVE" ? (
                      <StatusPill
                        status="SPENT"
                        tone="neutral"
                        label="Fully spent"
                      />
                    ) : (
                      <StatusPill status={c.status} />
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {c.expiresAt
                      ? formatDate(c.expiresAt)
                      : "—"}
                  </TableCell>
                  <TableCell>
                    <GiftCardRowActions id={c.id} status={c.status} />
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
