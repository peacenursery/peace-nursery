import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Not found" };

/**
 * Reached when a record id in the URL does not exist — a deleted rule, a
 * product that was removed in another tab.
 */
export default function AdminNotFound() {
  return (
    <div className="rounded-xl bg-pn-ivory p-8 ring-1 ring-foreground/8">
      <h1 className="text-lg font-semibold">That record is not here</h1>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">
        It may have been deleted, or the id in the address may be wrong.
      </p>
      <Button size="sm" className="mt-5" asChild>
        <Link href="/admin">Back to the dashboard</Link>
      </Button>
    </div>
  );
}
