import { NextResponse } from "next/server";
import { getEligibleCouponsForCart, applyCoupon } from "@/lib/actions/commerce";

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
  const body = await request.json();
  const { code } = body;

  if (!code) {
    return NextResponse.json({ error: "Coupon code required" }, { status: 400 });
  }

  const result = await applyCoupon(code);

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}
