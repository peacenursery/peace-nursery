export const dynamic = "force-dynamic";

import {
  getAllContentBlocks,
  deleteContentBlock,
  toggleContentBlock,
} from "@/lib/actions/content";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ContentForm } from "@/components/admin/content-form";
import { ContentActions } from "./content-actions";

function typeBadgeColor(type: string) {
  const colors: Record<string, string> = {
    HERO: "bg-purple-100 text-purple-800",
    BANNER: "bg-blue-100 text-blue-800",
    SECTION: "bg-green-100 text-green-800",
    PROMO: "bg-orange-100 text-orange-800",
    ANNOUNCEMENT: "bg-yellow-100 text-yellow-800",
  };
  return colors[type] ?? "bg-gray-100 text-gray-800";
}

export default async function ContentPage() {
  const blocks = await getAllContentBlocks();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-semibold">Content Blocks</h2>
        <ContentForm />
      </div>

      <Card>
        <CardContent className="pt-6">
          {blocks.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No content blocks yet
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead>Sort</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {blocks.map((block: any) => (
                  <TableRow key={block.id}>
                    <TableCell className="font-medium">{block.title}</TableCell>
                    <TableCell>
                      <Badge
                        variant="secondary"
                        className={typeBadgeColor(block.type)}
                      >
                        {block.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm capitalize">
                      {block.page}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {block.sortOrder}
                    </TableCell>
                    <TableCell>
                      <ContentActions
                        blockId={block.id}
                        isActive={block.isActive}
                        block={block}
                      />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {block.createdAt.toLocaleDateString("en-IN")}
                    </TableCell>
                    <TableCell>
                      <ContentActions
                        blockId={block.id}
                        isActive={block.isActive}
                        block={block}
                        mode="actions"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
