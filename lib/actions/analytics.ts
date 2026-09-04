"use server";

import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";

export async function getOrderAnalytics(days = 30) {
  await requireAdmin();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: startDate } },
    select: {
      status: true,
      commerceMode: true,
      total: true,
      createdAt: true,
    },
  });

  const ordersByStatus: Record<string, number> = {};
  const ordersByMode: Record<string, number> = {};
  const dailyMap: Record<string, { count: number; revenue: number }> = {};

  for (const order of orders) {
    ordersByStatus[order.status] = (ordersByStatus[order.status] ?? 0) + 1;
    ordersByMode[order.commerceMode] =
      (ordersByMode[order.commerceMode] ?? 0) + 1;

    const day = order.createdAt.toISOString().split("T")[0];
    if (!dailyMap[day]) dailyMap[day] = { count: 0, revenue: 0 };
    dailyMap[day].count += 1;
    dailyMap[day].revenue += Number(order.total);
  }

  const dailyOrders = Object.entries(dailyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({ date, count: val.count, revenue: val.revenue }));

  return { ordersByStatus, ordersByMode, dailyOrders };
}

export async function getProductAnalytics(limit = 20) {
  await requireAdmin();
  const items = await prisma.orderItem.findMany({
    where: { order: { status: { notIn: ["CANCELLED"] } } },
    select: {
      quantity: true,
      total: true,
      variant: {
        select: {
          id: true,
          name: true,
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              media: { where: { isPrimary: true }, take: 1 },
            },
          },
        },
      },
    },
  });

  const productMap: Record<
    string,
    { productId: string; name: string; slug: string; image?: string; revenue: number; unitsSold: number }
  > = {};

  for (const item of items) {
    const pid = item.variant.product.id;
    if (!productMap[pid]) {
      productMap[pid] = {
        productId: pid,
        name: item.variant.product.name,
        slug: item.variant.product.slug,
        image: item.variant.product.media[0]?.url,
        revenue: 0,
        unitsSold: 0,
      };
    }
    productMap[pid].revenue += Number(item.total);
    productMap[pid].unitsSold += item.quantity;
  }

  return Object.values(productMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export async function getCouponAnalytics() {
  await requireAdmin();
  const orders = await prisma.order.findMany({
    where: {
      couponCode: { not: null },
      status: { notIn: ["CANCELLED"] },
    },
    select: { couponCode: true, couponDiscount: true },
  });

  const couponMap: Record<string, { count: number; totalDiscount: number }> = {};

  for (const order of orders) {
    const code = order.couponCode!;
    if (!couponMap[code]) couponMap[code] = { count: 0, totalDiscount: 0 };
    couponMap[code].count += 1;
    couponMap[code].totalDiscount += Number(order.couponDiscount);
  }

  return Object.entries(couponMap).map(([code, data]) => ({
    code,
    ...data,
  }));
}

export async function getRevenueByDay(days = 30) {
  await requireAdmin();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: startDate },
      status: { notIn: ["CANCELLED"] },
    },
    select: { createdAt: true, total: true },
    orderBy: { createdAt: "asc" },
  });

  const dailyRevenue: Record<string, number> = {};
  for (const order of orders) {
    const day = order.createdAt.toISOString().split("T")[0];
    dailyRevenue[day] = (dailyRevenue[day] ?? 0) + Number(order.total);
  }

  return Object.entries(dailyRevenue).map(([date, revenue]) => ({
    date,
    revenue,
  }));
}
