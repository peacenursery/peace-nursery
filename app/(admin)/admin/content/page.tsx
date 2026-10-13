export const dynamic = "force-dynamic";

import { getAllContentBlocks } from "@/lib/actions/content";
import { getSearchDiscoveryConfig } from "@/lib/actions/search-discovery";
import { SearchDiscoveryPanel } from "@/components/admin/search-discovery-panel";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ContentForm } from "@/components/admin/content-form";
import { ContentActions } from "./content-actions";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";

/**
 * A block's type is a category, not a state, so all five are neutral. They
 * previously had purple, blue, green, orange and yellow, which read as five
 * different severities.
 */
const TYPE_LABELS: Record<string, string> = {
  HERO: "Hero",
  BANNER: "Banner",
  SECTION: "Section",
  PROMO: "Promo",
  ANNOUNCEMENT: "Announcement",
};

export default async function ContentPage() {
  const [allBlocks, discovery] = await Promise.all([
    getAllContentBlocks(),
    getSearchDiscoveryConfig(),
  ]);
  // SEARCH_DISCOVERY and HOME_PAGE have their own editors, not the generic form.
  const blocks = allBlocks.filter(
    (b) => b.type !== "SEARCH_DISCOVERY" && b.type !== "HOME_PAGE"
  );

  return (
    <>
      <PageHeader
        title="Content blocks"
        description="Editable copy and banners. Nothing here creates a page of its own."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/admin/content/home">Edit home page</Link>
            </Button>
            <ContentForm />
          </>
        }
      />

      <Panel bodyClassName="p-0">
        {blocks.length === 0 ? (
          <EmptyRow
            message="No content blocks yet"
            hint="Create one to put editable copy on a page."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead className="text-right">Sort</TableHead>
                  <TableHead>Live</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {blocks.map((block) => (
                  <TableRow key={block.id}>
                    <TableCell className="font-medium">{block.title}</TableCell>
                    <TableCell>
                      <StatusPill
                        status={block.type}
                        tone="neutral"
                        label={TYPE_LABELS[block.type] ?? block.type}
                      />
                    </TableCell>
                    <TableCell className="text-sm capitalize">
                      {block.page}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums text-muted-foreground">
                      {block.sortOrder}
                    </TableCell>
                    <TableCell>
                      <ContentActions
                        blockId={block.id}
                        isActive={block.isActive}
                        block={block}
                      />
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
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
          </div>
        )}
      </Panel>

      <div className="mt-6">
        <SearchDiscoveryPanel
          selected={discovery.selected}
          isActive={discovery.isActive}
          allCategories={discovery.allCategories}
          allProducts={discovery.allProducts}
        />
      </div>
    </>
  );
}
