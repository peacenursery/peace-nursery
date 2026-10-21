import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/lib/auth";
import { Button } from "@/components/ui/button";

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
    <div className="pn-admin min-h-dvh bg-pn-cream">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-pn-cream/95 px-4 backdrop-blur-sm">
        <p className="text-sm font-semibold">Peace Nursery · Rider</p>
        <form
          className="ml-auto"
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-xl space-y-6 p-4">{children}</main>
    </div>
  );
}
