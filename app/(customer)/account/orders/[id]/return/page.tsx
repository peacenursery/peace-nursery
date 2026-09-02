export const dynamic = "force-dynamic";

import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getOrderByIdForCustomer } from "@/lib/actions/orders";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { ReturnRequestForm } from "@/components/customer/return-request-form";

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const order = await getOrderByIdForCustomer(id);
  if (!order) return { title: "Order Not Found" };
  return { title: `Return — Order #${order.orderNumber}` };
}

export default async function ReturnPage(props: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const { id } = await props.params;
  const order = await getOrderByIdForCustomer(id);

  if (!order) notFound();

  if (order.status !== "DELIVERED") {
    redirect(`/account/orders/${id}`);
  }

  return (
    <section className="py-8">
      <div className="pn-container max-w-xl">
        <Button variant="ghost" size="sm" asChild className="mb-4">
          <Link href={`/account/orders/${id}`}>
            <ArrowLeft data-icon="inline-start" />
            Back to Order
          </Link>
        </Button>

        <h1 className="font-display text-2xl font-semibold">
          Report Issue — #{order.orderNumber}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Let us know what went wrong with your order.
        </p>

        <ReturnRequestForm orderId={order.id} />
      </div>
    </section>
  );
}
