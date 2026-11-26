export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { idSchema } from "@/lib/validation";
import { PageHeader } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { AdminSales } from "@/components/shared/sales-insights";

/** Sales across a category and its subcategories. */
export default async function CategorySalesPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermissionOrRedirect("category", "read");
  const { id } = await props.params;
  const searchParams = (await props.searchParams) ?? {};
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();

  const category = await prisma.category.findUnique({
    where: { id: parsed.data },
    select: { id: true, name: true, isActive: true, parent: { select: { name: true } }, _count: { select: { children: true } } },
  });
  if (!category) notFound();

  return (
    <>
      <PageHeader
        title={category.name}
        back={{ href: "/admin/categories", label: "Categories" }}
        description={
          category.parent
            ? `Inside ${category.parent.name}.`
            : category._count.children > 0
              ? `Includes its ${category._count.children} subcategor${category._count.children === 1 ? "y" : "ies"}.`
              : undefined
        }
        actions={<StatusPill status={category.isActive ? "ACTIVE" : "ARCHIVED"} label={category.isActive ? "Active" : "Hidden"} />}
      />
      <AdminSales scope={{ categoryId: category.id }} pathname={`/admin/categories/${category.id}`} searchParams={searchParams} />
    </>
  );
}
