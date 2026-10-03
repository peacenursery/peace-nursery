import { NextResponse } from "next/server";
import { calculateCartTotal } from "@/lib/actions/commerce";
import { cartTotalQuerySchema } from "@/lib/validation/checkout";
import { guardJsonBody } from "@/lib/validation/request-guard";

export async function POST(request: Request) {
  const guarded = await guardJsonBody(request, cartTotalQuerySchema);
  if (!guarded.ok) {
    return NextResponse.json({ error: guarded.error }, { status: guarded.status });
  }

  const result = await calculateCartTotal(
    guarded.data.couponCode,
    guarded.data.redeemPoints
  );

  if (!result) {
    return NextResponse.json(
      { error: "Cart is empty or user not authenticated" },
      { status: 400 }
    );
  }

  return NextResponse.json(result);
}
