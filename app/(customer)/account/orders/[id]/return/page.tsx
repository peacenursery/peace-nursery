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
    <div className="max-w-xl">
      <Button variant="ghost" size="lg" asChild className="-ml-3 mb-4">
        <Link href={`/account/orders/${id}`}>
          <ArrowLeft data-icon="inline-start" />
          Back to the order
        </Link>
      </Button>

      <p className="pn-eyebrow text-pn-green-700">Order {order.orderNumber}</p>
      <h1 className="mt-3">Tell us what went wrong</h1>
      <p className="mt-3 text-muted-foreground">
        Photographs help — the more we can see, the faster we can put it right.
      </p>

      <ReturnRequestForm orderId={order.id} />
    </div>
  );
}
