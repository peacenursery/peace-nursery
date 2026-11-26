import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { WorkHeader } from "@/components/shared/work-header";

export const metadata: Metadata = {
  title: "Rider",
  manifest: "/rider.webmanifest",
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: "#1c4b38" };

/**
 * The rider's app (plan §9.4): one phone screen, installable from the
 * browser. Each delivery on it is checked again by its own action.
 */
export default async function RiderLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login?next=%2Frider");

  return (
    <div className="pn-admin pn-work min-h-dvh bg-pn-cream">
      <WorkHeader
        title="Peace Nursery · Rider"
        sidebar={false}
        user={{ name: session.user.name, email: session.user.email, image: session.user.image }}
      />
      <main className="mx-auto w-full max-w-xl space-y-6 p-4 pb-10">{children}</main>
    </div>
  );
}
