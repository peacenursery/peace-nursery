"use server";

import { prisma } from "@/lib/prisma";
import type { DashboardStats } from "@/lib/types";
import { requirePermission } from "@/lib/auth-guard";
import { istDay, istDayStart } from "@/lib/datetime";

export async function getDashboardStats(): Promise<DashboardStats> {
  await requirePermission("analytics", "read");
  const [revenueResult, totalOrders, totalCustomers, lowStockCount] =
    await Promise.all([
      prisma.order.aggregate({
        _sum: { total: true },
        where: { status: { notIn: ["CANCELLED"] } },
      }),
      prisma.order.count(),
      prisma.user.count(),
      prisma.$queryRaw<[{ count: bigint }]>`
        SELECT COUNT(*) as count FROM "Inventory" WHERE available <= "lowStockThreshold"
      `.then((r) => Number(r[0]?.count ?? 0)),
    ]);

  return {
    totalRevenue: Number(revenueResult._sum.total ?? 0),
    totalOrders,
    totalCustomers,
    lowStockCount,
  };
}

export async function getRevenueByDay(days = 30) {
  await requirePermission("analytics", "read");
  // Days are India's: an order at 1 am IST belongs to that day, not UTC's day before.
  const startDate = istDayStart(Date.now(), days);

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
    const day = istDay(order.createdAt);
    dailyRevenue[day] = (dailyRevenue[day] ?? 0) + Number(order.total);
  }

  return Object.entries(dailyRevenue).map(([date, revenue]) => ({
    date,
    revenue,
  }));
}
