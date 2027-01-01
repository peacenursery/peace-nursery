export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { SupportDesk } from "@/components/admin/support-desk";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants";

export default async function SupportPage(props: PageProps<"/admin/support">) {
  if (!SUPPORT_CHAT_ENABLED) redirect("/admin");
  // getSupportQueue() checks too, but by throwing: staff without this grant
  // would see "something went wrong" instead of going back to /admin.
  await requirePermissionOrRedirect("support", "read");
  return <SupportDesk searchParams={(await props.searchParams) ?? {}} />;
}
