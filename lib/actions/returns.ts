"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/auth-guard";
import { revalidatePath } from "next/cache";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { createNotification } from "@/lib/actions/in-app-notifications";

export async function createReturnRequest(data: {
  orderId: string;
  orderItemId?: string;
  type: string;
  reason: string;
  description?: string;
  images?: string[];
}) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new Error("Not authenticated");

    const order = await prisma.order.findUnique({
      where: { id: data.orderId },
      select: { userId: true, status: true },
    });

    if (!order) throw new Error("Order not found");
    if (order.userId !== session.user.id) throw new Error("Unauthorized");
    if (order.status !== "DELIVERED") {
      throw new Error("Returns are only allowed for delivered orders");
    }

    const returnRequest = await prisma.returnRequest.create({
      data: {
        orderId: data.orderId,
        orderItemId: data.orderItemId,
        type: data.type,
        reason: data.reason,
        description: data.description,
        images: data.images ?? [],
      },
    });

    revalidatePath("/account/orders");
    revalidatePath("/admin/returns");
    return { success: true, returnRequest };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function getReturnRequests(
  params: { page?: number; status?: string; orderId?: string } = {}
) {
  await requireAdmin();
  const { page = 1, status, orderId } = params;
  const limit = ADMIN_ITEMS_PER_PAGE;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (orderId) where.orderId = orderId;

  const [data, total] = await Promise.all([
    prisma.returnRequest.findMany({
      where,
      include: {
        order: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            items: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.returnRequest.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getUserReturnRequests() {
  const session = await auth();
  if (!session?.user?.id) return [];

  return prisma.returnRequest.findMany({
    where: { order: { userId: session.user.id } },
    include: {
      order: {
        select: { orderNumber: true, total: true, createdAt: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function updateReturnRequestStatus(
  id: string,
  status: string,
  adminNotes?: string
) {
  try {
    await requireAdmin();
    const updateData: Record<string, unknown> = { status };
    if (adminNotes !== undefined) updateData.adminNotes = adminNotes;
    if (status === "APPROVED" || status === "REJECTED") {
      updateData.resolvedAt = new Date();
    }

    // ReturnRequest has no userId of its own — the customer is reached
    // through the order it belongs to.
    const returnRequest = await prisma.returnRequest.update({
      where: { id },
      data: updateData,
      include: { order: { select: { userId: true } } },
    });

    await createNotification({
      userId: returnRequest.order.userId,
      type: "RETURN_UPDATE",
      title: `Your return request was ${status.toLowerCase()}`,
      message:
        adminNotes?.trim() ||
        "Open the request to see the details and what happens next.",
      link: `/account/orders/${returnRequest.orderId}`,
    });

    revalidatePath("/admin/returns");
    revalidatePath("/account/orders");
    return { success: true, returnRequest };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
