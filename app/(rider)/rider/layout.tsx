import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { WorkHeader } from "@/components/shared/work-header";
import { RiderNav } from "@/components/rider/rider-nav";
import { OPEN_STATUSES, riderScope } from "@/lib/rider-run";

export const metadata: Metadata = {
  title: { default: "Delivery", template: "%s · Delivery" },
  manifest: "/rider.webmanifest",
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: "#1c4b38", viewportFit: "cover" };

/**
 * The delivery person's app (plan §9.4): installable from the browser, a tab
 * bar at the thumb on phones. Each delivery is checked again by its own action.
 */
export default async function RiderLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login?next=%2Frider");
  const [open, replies] = await Promise.all([
    prisma.delivery.count({ where: { ...riderScope(session.user.id), status: { in: OPEN_STATUSES } } }),
    prisma.supportTicket.count({ where: { userId: session.user.id, fromRider: true, messages: { some: { isStaff: true, readByUser: false } } } }),
  ]);

  return (
    <div className="pn-admin pn-work pn-rider min-h-dvh bg-pn-cream">
      <WorkHeader
        title="Delivery"
        sidebar={false}
        user={{ name: session.user.name, email: session.user.email, image: session.user.image }}
      />
      <RiderNav active={open} replies={replies} />
      {/* Bottom padding clears the phone tab bar (64px + the home-indicator inset). */}
      <main className="mx-auto w-full max-w-6xl p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-12 lg:pt-8">{children}</main>
    </div>
  );
}
