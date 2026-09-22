import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StatusScreen } from "@/components/customer/status-screen";

export const metadata = { title: "Page not found" };

/**
 * The root 404.
 *
 * `app/(customer)/not-found.tsx` exists, but it sits inside the `(customer)`
 * route group, so it only catches misses below a route that group already
 * matched. A URL that matches nothing at all — `/nonsense` — never enters the
 * group, and fell through to Next's unstyled built-in 404 instead.
 *
 * Kept as a copy of the customer one rather than an import, because this file
 * renders outside that group's layout and must not depend on it.
 */
export default function NotFound() {
  return (
    <StatusScreen
      eyebrow="404"
      title="That page has not taken root"
      body="The link may be old, or we may have moved it. The shop is the fastest way back to something real."
    >
      <Button size="lg" asChild>
        <Link href="/shop">Browse the shop</Link>
      </Button>
      <Button variant="outline" size="lg" asChild>
        <Link href="/">Back home</Link>
      </Button>
    </StatusScreen>
  );
}
