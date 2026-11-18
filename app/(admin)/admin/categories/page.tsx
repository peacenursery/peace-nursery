export const dynamic = "force-dynamic";

import { Fragment } from "react";
import { getAllCategories } from "@/lib/actions/categories";
import {
  AddCategoryDialog,
  DeleteCategoryButton,
  EditCategoryDialog,
} from "@/components/admin/category-dialog";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function CategoriesPage() {
  const categories = await getAllCategories();

  const topLevel = categories.filter((c) => !c.parentId);
  const getChildren = (parentId: string) =>
    categories.filter((c) => c.parentId === parentId);

  return (
    <>
      <PageHeader
        title="Categories"
        description="Only active categories appear in the shop's filters."
        actions={
          // `AddCategoryDialog` and `DeleteCategoryButton` both existed and
          // were rendered by nothing, so `createCategory` and `deleteCategory`
          // had no UI: this page was read-only and categories could only be
          // changed through the seed.
          <AddCategoryDialog
            parentCategories={topLevel.map((c) => ({
              id: c.id,
              name: c.name,
            }))}
          />
        }
      />

      <Panel bodyClassName="p-0">
        {topLevel.length === 0 ? (
          <EmptyRow
            message="No categories yet"
            hint="Add one to start grouping the catalogue."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Slug</TableHead>
                  <TableHead className="text-right">Products</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {topLevel.map((cat) => (
                  // A keyed Fragment. The key used to sit on the inner
                  // TableRow while the mapped element was a bare `<>`, which
                  // React cannot reconcile and warns about on every render.
                  <Fragment key={cat.id}>
                    <TableRow>
                      <TableCell className="font-medium">{cat.name}</TableCell>
                      <TableCell className="hidden font-mono text-xs md:table-cell">
                        {cat.slug}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {cat._count.products}
                      </TableCell>
                      <TableCell>
                        <StatusPill
                          status={cat.isActive ? "ACTIVE" : "ARCHIVED"}
                          label={cat.isActive ? "Active" : "Hidden"}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <EditCategoryDialog
                            category={cat}
                            parentCategories={topLevel}
                          />
                          <DeleteCategoryButton
                            categoryId={cat.id}
                            categoryName={cat.name}
                          />
                        </div>
                      </TableCell>
                    </TableRow>

                    {getChildren(cat.id).map((child) => (
                      <TableRow key={child.id} className="bg-pn-sage-50">
                        <TableCell className="pl-8 font-medium">
                          <span aria-hidden className="mr-1 opacity-50">
                            └
                          </span>
                          {child.name}
                          <span className="sr-only"> (inside {cat.name})</span>
                        </TableCell>
                        <TableCell className="hidden font-mono text-xs md:table-cell">
                          {child.slug}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {child._count.products}
                        </TableCell>
                        <TableCell>
                          <StatusPill
                            status={child.isActive ? "ACTIVE" : "ARCHIVED"}
                            label={child.isActive ? "Active" : "Hidden"}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <EditCategoryDialog
                              category={child}
                              parentCategories={topLevel}
                            />
                            <DeleteCategoryButton
                              categoryId={child.id}
                              categoryName={child.name}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}
