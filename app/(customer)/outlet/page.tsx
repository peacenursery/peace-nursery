export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Store } from "lucide-react";
import { auth } from "@/lib/auth";
import { outletMembershipsFor } from "@/lib/outlet-guard";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/shared/status-pill";
import { InviteActions } from "@/components/outlet/invite-actions";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Your nurseries" };

/**
 * Where outlet staff land. One outlet goes straight to its panel; several
 * get a picker; none get the way to apply.
 */
export default async function OutletIndexPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login?next=%2Foutlet");

  // Invites go to the number someone signs in with.
  const phone = (await prisma.user.findUnique({ where: { id: session.user.id }, select: { loginPhone: true } }))?.loginPhone;
  const [memberships, invites] = await Promise.all([
    outletMembershipsFor(session.user.id),
    phone
      ? prisma.outletInvite.findMany({
          where: { phone, acceptedAt: null, expiresAt: { gt: new Date() } },
          select: { id: true, outlet: { select: { name: true } }, role: { select: { name: true } } },
        })
      : [],
  ]);
  const outlets = [...new Map(memberships.map((m) => [m.outlet!.id, m])).values()];
  if (outlets.length === 1 && invites.length === 0) redirect(`/outlet/${outlets[0].outlet!.slug}`);

  return (
    <div className="pn-container pn-section-tight max-w-2xl">
      <h1>Your nurseries</h1>
      {invites.length > 0 && (
        <ul className="mt-6 space-y-3">
          {invites.map((i) => (
            <li key={i.id} className="pn-card flex flex-wrap items-center justify-between gap-4 p-5">
              <span>
                <span className="block font-semibold">{i.outlet.name}</span>
                <span className="text-sm text-muted-foreground">
                  invited you to join as {i.role.name}
                </span>
              </span>
              <InviteActions inviteId={i.id} />
            </li>
          ))}
        </ul>
      )}
      {outlets.length === 0 ? (
        <div className="pn-card mt-6 space-y-4 p-6">
          <Store className="size-7 text-pn-green-700" aria-hidden />
          <p>
            You aren&apos;t part of a nursery on Peace Nursery yet. If you run
            one, apply to sell your plants here and deliver to customers near you.
          </p>
          <Button size="lg" asChild>
            <Link href="/outlet/apply">
              Apply as a nursery
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {outlets.map(({ outlet, role }) => (
            <li key={outlet!.id}>
              <Link
                href={`/outlet/${outlet!.slug}`}
                className="pn-card flex items-center justify-between gap-4 p-5 hover:shadow-pn-sm"
              >
                <span>
                  <span className="block font-semibold">{outlet!.name}</span>
                  <span className="text-sm text-muted-foreground">{role.name}</span>
                </span>
                <StatusPill status={outlet!.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
