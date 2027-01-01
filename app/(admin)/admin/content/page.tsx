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
import { CONTENT_TYPE_LABELS } from "@/lib/constants";
import { ImageIcon, Megaphone } from "lucide-react";
import { ContentActions } from "./content-actions";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { formatDate } from "@/lib/utils";

const PAGE_LABELS: Record<string, string> = { home: "Home", shop: "Shop", global: "Every page" };

/** Live, or why not: off, waiting for its start, or past its end. */
function liveState(b: { isActive: boolean; startDate: Date | null; endDate: Date | null }) {
  const now = new Date();
  if (!b.isActive) return "Off";
  if (b.startDate && b.startDate > now) return `Starts ${formatDate(b.startDate)}`;
  if (b.endDate && b.endDate < now) return `Ended ${formatDate(b.endDate)}`;
  return null;
}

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
        title="Website content"
        description="Editable copy and banners on existing pages."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/admin/content/home">Edit home page</Link>
            </Button>
            <ContentForm />
          </>
        }
      />

      <Panel title="Content blocks" bodyClassName="p-0">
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
                  <TableHead className="hidden md:table-cell">Type</TableHead>
                  <TableHead className="hidden md:table-cell">Page</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Sort</TableHead>
                  <TableHead>Live</TableHead>
                  <TableHead className="hidden md:table-cell">Created</TableHead>
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {blocks.map((block) => (
                  <TableRow key={block.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {/* What it looks like, at a glance: its photo, or the strip icon. */}
                        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
                          {block.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={block.image} alt="" className="size-full object-cover" />
                          ) : block.type === "ANNOUNCEMENT" ? (
                            <Megaphone className="size-4" aria-hidden />
                          ) : (
                            <ImageIcon className="size-4" aria-hidden />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium">{block.title}</p>
                          {(block.subtitle || liveState(block)) && (
                            <p className="max-w-md truncate text-xs text-muted-foreground">
                              {liveState(block) && <span className="font-medium text-pn-warning">{liveState(block)}{block.subtitle ? " · " : ""}</span>}
                              {block.subtitle}
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <StatusPill
                        status={block.type}
                        tone="neutral"
                        label={CONTENT_TYPE_LABELS[block.type] ?? block.type}
                      />
                    </TableCell>
                    <TableCell className="hidden text-sm md:table-cell">
                      {PAGE_LABELS[block.page] ?? block.page}
                    </TableCell>
                    <TableCell className="hidden text-right text-sm tabular-nums text-muted-foreground md:table-cell">
                      {block.sortOrder}
                    </TableCell>
                    <TableCell>
                      <ContentActions
                        blockId={block.id}
                        isActive={block.isActive}
                        block={block}
                      />
                    </TableCell>
                    <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                      {formatDate(block.createdAt)}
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

      <SearchDiscoveryPanel
        selected={discovery.selected}
        isActive={discovery.isActive}
        allCategories={discovery.allCategories}
        allProducts={discovery.allProducts}
      />
    </>
  );
}
