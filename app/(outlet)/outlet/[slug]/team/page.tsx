export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { TeamPanel } from "@/components/outlet/team-panel";
import { isPast } from "@/lib/outlet-products";

export default async function OutletTeamPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_team", "manage")) notFound();

  const invites = await prisma.outletInvite.findMany({
    where: { outletId: access.outlet.id, acceptedAt: null },
    include: { role: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  const members = await prisma.membership.findMany({
    where: { outletId: access.outlet.id },
    include: {
      user: { select: { id: true, name: true, email: true } },
      role: { select: { name: true, slug: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <>
      <PageHeader
        title="Team"
        description="Managers run the panel day to day, staff count stock, riders deliver. Invite someone by email; they join when they accept, signed in with that address."
      />
      <Panel bodyClassName="p-5">
        <TeamPanel
          slug={slug}
          members={members.map((m) => ({
            id: m.id,
            name: m.user.name ?? m.user.email ?? "Unnamed",
            email: m.user.email,
            role: m.role.name,
            isOwner: m.role.slug === "OUTLET_OWNER",
            isSelf: m.user.id === access.userId,
          }))}
          invites={invites.map((i) => ({
            id: i.id,
            email: i.email,
            role: i.role.name,
            expired: isPast(i.expiresAt),
          }))}
        />
      </Panel>
    </>
  );
}
