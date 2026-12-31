"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StatusScreen } from "@/components/customer/status-screen";
import { errorReference } from "@/lib/user-error";

/**
 * The customer-facing error boundary. Without one, any thrown error in a page
 * fell through to the framework default — which in production is a bare
 * "Application error" with no way back into the site.
 *
 * `digest` is shown deliberately: it is the only handle a customer can quote
 * to support, and it leaks nothing (the message itself is stripped in
 * production by design).
 */
export default function CustomerError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <StatusScreen
      eyebrow="Something went wrong"
      title="That did not load"
      body="It is us, not you. Trying again usually sorts it — if it does not, the shop is still there."
    >
      <Button size="lg" onClick={reset}>
        Try again
      </Button>
      <Button variant="outline" size="lg" asChild>
        <Link href="/shop">Browse the shop</Link>
      </Button>
      {errorReference(error) && (
        <p className="w-full text-xs text-muted-foreground">
          Reference {errorReference(error)}
        </p>
      )}
    </StatusScreen>
  );
}
