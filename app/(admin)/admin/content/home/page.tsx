export const dynamic = "force-dynamic";

import { requirePermission } from "@/lib/auth-guard";
import { getHomeContent } from "@/lib/actions/home-content";
import { HomeContentForm } from "@/components/admin/home-content-form";
import { PageHeader } from "@/components/admin/page-header";

export const metadata = { title: "Home page" };

export default async function HomeContentPage() {
  await requirePermission("content", "read");
  const content = await getHomeContent();

  return (
    <>
      <PageHeader
        title="Home page"
        description="Every heading, line of copy, link and photo on the storefront home page. Products and prices stay live from the catalogue."
      />
      <HomeContentForm initial={content} />
    </>
  );
}
