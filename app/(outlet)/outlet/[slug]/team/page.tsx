export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { PageHeader } from "@/components/admin/page-header";
import { TeamPanel } from "@/components/outlet/team-panel";
import { isPast } from "@/lib/outlet-products";
import { formatDate } from "@/lib/utils";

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
      user: { select: { id: true, name: true, email: true, loginPhone: true } },
      role: { select: { name: true, slug: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <>
      <PageHeader
        title="Team"
        description="Managers run the panel day to day, staff count stock, delivery people deliver. Invite someone by mobile number: they get the link on WhatsApp and join when they accept, signed in with that number."
      />
      <TeamPanel
          slug={slug}
          members={members.map((m) => ({
            id: m.id,
            name: m.user.name ?? m.user.email ?? m.user.loginPhone ?? "Unnamed",
            contact: m.user.loginPhone ?? m.user.email,
            role: m.role.name,
            isOwner: m.role.slug === "OUTLET_OWNER",
            isSelf: m.user.id === access.userId,
            joined: formatDate(m.createdAt),
          }))}
          invites={invites.map((i) => ({
            id: i.id,
            phone: i.phone,
            role: i.role.name,
            expired: isPast(i.expiresAt),
          }))}
      />
    </>
  );
}
