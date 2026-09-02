"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export async function getCoupons() {
  return prisma.coupon.findMany({
    include: { _count: { select: { orders: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function getCouponByCode(code: string) {
  return prisma.coupon.findUnique({ where: { code: code.toUpperCase() } });
}

export async function createCoupon(data: {
  code: string;
  type: string;
  value: number;
  minCartValue?: number;
  maxDiscount?: number;
  commerceMode?: string;
  usageLimit?: number;
  perUserLimit?: number;
  startDate?: Date;
  endDate?: Date;
}) {
  const coupon = await prisma.coupon.create({
    data: { ...data, code: data.code.toUpperCase() },
  });
  revalidatePath("/admin/coupons");
  return coupon;
}

export async function updateCoupon(
  id: string,
  data: {
    value?: number;
    minCartValue?: number;
    maxDiscount?: number;
    isActive?: boolean;
    usageLimit?: number;
    startDate?: Date;
    endDate?: Date;
  }
) {
  const coupon = await prisma.coupon.update({ where: { id }, data });
  revalidatePath("/admin/coupons");
  return coupon;
}

export async function deleteCoupon(id: string) {
  await prisma.coupon.delete({ where: { id } });
  revalidatePath("/admin/coupons");
}

export async function validateCoupon(code: string, cartTotal: number, commerceMode: string) {
  const coupon = await prisma.coupon.findUnique({ where: { code: code.toUpperCase() } });

  if (!coupon) return { valid: false, error: "Coupon not found" };
  if (!coupon.isActive) return { valid: false, error: "Coupon is inactive" };
  if (coupon.startDate && coupon.startDate > new Date()) return { valid: false, error: "Coupon not yet active" };
  if (coupon.endDate && coupon.endDate < new Date()) return { valid: false, error: "Coupon has expired" };
  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) return { valid: false, error: "Coupon usage limit reached" };
  if (coupon.minCartValue && cartTotal < Number(coupon.minCartValue)) return { valid: false, error: `Minimum cart value ₹${coupon.minCartValue}` };
  if (coupon.commerceMode && coupon.commerceMode !== "BOTH" && coupon.commerceMode !== commerceMode) {
    return { valid: false, error: `This coupon is only valid for ${coupon.commerceMode} commerce` };
  }

  let discount = 0;
  if (coupon.type === "PERCENTAGE") {
    discount = (cartTotal * Number(coupon.value)) / 100;
    if (coupon.maxDiscount) discount = Math.min(discount, Number(coupon.maxDiscount));
  } else if (coupon.type === "FLAT") {
    discount = Number(coupon.value);
  }

  return { valid: true, discount, coupon };
}
