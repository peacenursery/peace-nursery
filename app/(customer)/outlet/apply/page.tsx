export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { OutletApplyForm } from "@/components/outlet/outlet-apply-form";

export const metadata = { title: "Sell on Peace Nursery" };

export default async function OutletApplyPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login?next=%2Foutlet%2Fapply");

  return (
    <div className="pn-container pn-section-tight max-w-2xl">
      <p className="pn-eyebrow text-pn-green-700">For nurseries</p>
      <h1 className="mt-2">Sell your plants on Peace Nursery</h1>
      <p className="mt-3 text-muted-foreground">
        Tell us about your nursery. We visit, check your plants and paperwork,
        and switch you on. After that, customers near you see your own plants
        and the Peace Nursery catalogue you choose to stock, and your team
        delivers them.
      </p>
      <div className="mt-8">
        <OutletApplyForm defaultEmail={session.user.email ?? ""} />
      </div>
    </div>
  );
}
