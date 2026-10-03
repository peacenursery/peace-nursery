import { NextResponse } from "next/server";
import { getEligibleCouponsForCart, applyCoupon } from "@/lib/actions/commerce";
import { applyCouponSchema } from "@/lib/validation/checkout";
import { guardJsonBody } from "@/lib/validation/request-guard";

export async function GET() {
  const result = await getEligibleCouponsForCart();

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const guarded = await guardJsonBody(request, applyCouponSchema);
  if (!guarded.ok) {
    return NextResponse.json({ error: guarded.error }, { status: guarded.status });
  }

  const result = await applyCoupon(guarded.data.code);

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}
