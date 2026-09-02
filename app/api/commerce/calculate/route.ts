import { NextResponse } from "next/server";
import { calculateCartTotal } from "@/lib/actions/commerce";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const couponCode = body.couponCode as string | undefined;

  const result = await calculateCartTotal(couponCode);

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}
