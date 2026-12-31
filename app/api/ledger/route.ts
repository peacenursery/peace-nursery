import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth-guard";
import { requireOutletPage, outletCan } from "@/lib/outlet-guard";
import { ledgerPage, LEDGER_TYPES, type LedgerType } from "@/lib/settlement";
import { ledgerRange } from "@/lib/finance-report";
import { LEDGER_KIND_LABELS } from "@/lib/constants";
import { toCsv } from "@/lib/csv";

/** Rows in one file; a longer ledger is split by dates. */
const MAX_ROWS = 5_000;

/**
 * The ledger as CSV, one row per line, with the same filters as the screen.
 * `?shop=<slug>`: that shop's own team, its ledger only. Without it: finance,
 * one partner (`?outlet=<id>`) or all of them.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const shop = q.get("shop");
  let outletId = q.get("outlet") ?? undefined;
  if (shop !== null) {
    const access = await requireOutletPage(shop);
    if (!outletCan(access, "outlet_earnings", "read")) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    outletId = access.outlet.id;
  } else {
    const session = await auth();
    if (!session?.user?.id || !(await hasPermission(session.user.id, "finance", "read"))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
  }
  const type = q.get("type");
  const range = ledgerRange(q.get("from"), q.get("to"));
  const { groups, total } = await ledgerPage({
    outletId,
    type: type && type in LEDGER_TYPES ? (type as LedgerType) : undefined,
    start: range.start,
    end: range.end,
    skip: 0,
    take: MAX_ROWS,
  });
  const money = (paise: number) => (paise / 100).toFixed(2);
  const rows = groups.flatMap((g) =>
    g.entries.map((e, i) => [
      e.createdAt.toISOString(),
      e.outlet.name,
      g.orderNumber ?? "",
      LEDGER_KIND_LABELS[e.kind] ?? e.kind,
      money(e.amount),
      // The balance is the row's, after all its lines: only on its last line.
      i === 0 ? money(g.balance) : "",
      e.releaseAt?.toISOString() ?? "",
      e.note ?? "",
    ])
  );
  if (total > MAX_ROWS) rows.push(["", "", "", `Only the newest ${MAX_ROWS} of ${total} entries. Choose dates for the rest.`, "", "", "", ""]);
  return new NextResponse(toCsv([["date", "shop", "order", "entry", "amount", "balance_after", "withdrawable_from", "note"], ...rows]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ledger${shop ? `-${shop}` : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
