export const dynamic = "force-dynamic";

import { getGiftCards } from "@/lib/actions/gift-cards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { IssueGiftCardDialog, GiftCardRowActions } from "@/components/admin/gift-card-dialog";
import { PageHeader } from "@/components/admin/page-header";

export default async function GiftCardsPage() {
  const cards = await getGiftCards();

  const outstanding = cards
    .filter((c) => c.status === "ACTIVE")
    .reduce((sum, c) => sum + c.balance, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <PageHeader title="Gift cards" />
          <p className="mt-1 text-sm text-muted-foreground">
            Stored value customers can spend here. A gift card pays part of an
            order — it does not discount it.
          </p>
        </div>
        <IssueGiftCardDialog />
      </div>

      <Card>
        <CardContent className="p-6">
          <p className="text-sm text-muted-foreground">Outstanding liability</p>
          <p className="text-2xl font-semibold">
            ₹{outstanding.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Unspent balance on active cards — money already promised.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All cards</CardTitle>
        </CardHeader>
        <CardContent>
          {cards.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No gift cards issued yet
            </p>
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
                    <TableCell className="text-right">
                      ₹{c.initialAmount.toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell className="text-right">
                      ₹{c.balance.toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell>
                      <Badge variant={c.status === "ACTIVE" ? "secondary" : "outline"}>
                        {c.balance <= 0 && c.status === "ACTIVE"
                          ? "SPENT"
                          : c.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {c.expiresAt
                        ? c.expiresAt.toLocaleDateString("en-IN")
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
        </CardContent>
      </Card>
    </div>
  );
}
