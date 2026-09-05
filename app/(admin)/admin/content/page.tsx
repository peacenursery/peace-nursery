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
import { PageHeader } from "@/components/admin/page-header";

function typeBadgeColor(type: string) {
  const colors: Record<string, string> = {
    HERO: "bg-pn-neutral-200 text-pn-neutral-700",
    BANNER: "bg-pn-info-tint text-pn-info-ink",
    SECTION: "bg-pn-success-tint text-pn-success-ink",
    PROMO: "bg-pn-warning-tint text-pn-warning-ink",
    ANNOUNCEMENT: "bg-pn-warning-tint text-pn-warning-ink",
  };
  return colors[type] ?? "bg-pn-neutral-200 text-pn-neutral-700";
}

export default async function ContentPage() {
  const blocks = await getAllContentBlocks();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <PageHeader title="Content blocks" />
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
                {blocks.map((block) => (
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
