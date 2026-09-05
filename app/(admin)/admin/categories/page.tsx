export const dynamic = "force-dynamic";

import { getAllCategories } from "@/lib/actions/categories";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/admin/page-header";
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
    <div className="space-y-6">
      <PageHeader title="Categories" />

      <Card>
        <CardHeader>
          <CardTitle>Category Tree</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead>Products</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {topLevel.map((cat) => (
                <>
                  <TableRow key={cat.id}>
                    <TableCell className="font-medium">{cat.name}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {cat.slug}
                    </TableCell>
                    <TableCell>{cat._count.products}</TableCell>
                    <TableCell>
                      <Badge variant={cat.isActive ? "default" : "secondary"}>
                        {cat.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                  {getChildren(cat.id).map((child) => (
                    <TableRow key={child.id} className="bg-muted/30">
                      <TableCell className="pl-8 font-medium">
                        ├ {child.name}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {child.slug}
                      </TableCell>
                      <TableCell>{child._count.products}</TableCell>
                      <TableCell>
                        <Badge
                          variant={child.isActive ? "default" : "secondary"}
                        >
                          {child.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
