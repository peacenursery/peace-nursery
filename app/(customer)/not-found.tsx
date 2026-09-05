import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StatusScreen } from "@/components/customer/status-screen";

export const metadata = { title: "Page not found" };

/**
 * There was no 404 anywhere in the app, so a mistyped product slug fell
 * through to the framework default.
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
