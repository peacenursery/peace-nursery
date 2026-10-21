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
  searchParams: Promise<{ delivery?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const { id } = await props.params;
  const order = await getOrderByIdForCustomer(id);

  if (!order) notFound();

  // One parcel at a time: the one asked for, else the only delivered one.
  const { delivery: wanted } = await props.searchParams;
  const delivered = order.deliveries.filter((d) => d.status === "DELIVERED");
  const delivery = delivered.find((d) => d.id === wanted) ?? (delivered.length === 1 ? delivered[0] : null);
  if (!delivery) redirect(`/account/orders/${id}`);
  const items = order.items
    .filter((i) => i.deliveryId === delivery.id && !i.cancelledAt)
    .map((i) => ({ id: i.id, name: i.name, quantity: i.quantity }));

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
        Live plants can be reported up to 48 hours after delivery, everything else up to 7 days. A photo of
        the problem is what lets us put it right quickly.
      </p>

      <ReturnRequestForm orderId={order.id} deliveryId={delivery.id} items={items} />
    </div>
  );
}
