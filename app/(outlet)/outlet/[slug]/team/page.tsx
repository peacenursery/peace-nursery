export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { TeamPanel } from "@/components/outlet/team-panel";

export default async function OutletTeamPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_team", "manage")) notFound();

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
        description="Managers run the panel day to day, staff count stock, riders deliver. They need a Peace Nursery account first."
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
        />
      </Panel>
    </>
  );
}
