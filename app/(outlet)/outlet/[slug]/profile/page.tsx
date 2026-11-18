export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { PageHeader } from "@/components/admin/page-header";
import { OutletProfileForm } from "@/components/outlet/profile-form";

export default async function OutletProfilePage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_profile", "update")) notFound();
  const o = await prisma.outlet.findUniqueOrThrow({ where: { id: access.outlet.id } });

  return (
    <>
      <PageHeader
        title="Store profile"
        description={`Shown on your store page and next to your own products. Your address (${o.addressLine1}, ${o.city} ${o.pincode}) is set by Peace Nursery — ask us to change it.`}
      />
      <OutletProfileForm
        slug={slug}
        place={{ city: o.city, state: o.state, own: o.type === "OWN" }}
        initial={{
          name: o.name,
          legalName: o.legalName ?? "",
          phone: o.phone ?? "",
          email: o.email ?? "",
          gstin: o.gstin ?? "",
          about: o.about ?? "",
          openHour: o.openHour,
          closeHour: o.closeHour,
          prepDays: o.prepDays,
          logo: o.logo,
          banner: o.banner,
        }}
      />
    </>
  );
}
