"use client"

import { useState } from "react"
import { TicketPercent } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`

type Action = { type: string; value: number; buyQuantity?: number; getQuantity?: number }

/**
 * The rule in plain words, and what it does to one sample cart, so an admin
 * can check "20" means 20% and the cap bites where they expect. The engine
 * (lib/commerce) is the truth; conditions and scope are summarised, not run.
 * Values are rupees, as the engine reads them.
 */
export function RulePreview({
  type,
  action,
  maximumDiscount,
  couponCode,
  conditionCount,
  scopeCount,
}: {
  type: string
  action: Action
  maximumDiscount: number
  couponCode: string
  conditionCount: number
  scopeCount: number
}) {
  const [cart, setCart] = useState(1000)
  const [fee, setFee] = useState(49)
  const v = action.value || 0
  const cap = maximumDiscount > 0 ? maximumDiscount : Infinity

  let off = 0
  let newFee = fee
  let words: string
  switch (action.type) {
    case "PERCENT_DISCOUNT":
    case "PERCENT_PRICE_DISCOUNT":
      off = Math.min((cart * v) / 100, cap)
      words = `${v}% off${cap < Infinity ? `, at most ${inr(cap)}` : ""}`
      break
    case "FLAT_DISCOUNT":
    case "FLAT_PRICE_DISCOUNT":
      off = Math.min(v, cart, cap)
      words = `${inr(v)} off`
      break
    case "FREE_DELIVERY":
    case "REMOVE_DELIVERY_FEE":
      newFee = 0
      words = "Free delivery"
      break
    case "SET_DELIVERY_FEE":
      newFee = v
      words = `Delivery costs ${inr(v)}`
      break
    case "SET_PRICE":
    case "FIXED_PRICE":
      words = `Each matching item costs ${inr(v)}`
      break
    case "BUY_X_GET_Y":
      words = `Buy ${action.buyQuantity || "?"}, get ${action.getQuantity || "?"} free (the cheapest)`
      break
    case "FREE_ITEM":
      words = `The ${action.getQuantity || "?"} cheapest matching items are free`
      break
    case "ADJUST_PRICE":
      words = v < 0 ? `Matching items cost ${inr(-v)} more` : `Matching items cost ${inr(v)} less`
      break
    default:
      words = action.type.replace(/_/g, " ").toLowerCase()
  }
  // Only the cart-wide money actions can be worked out without real items.
  const worked = ["PERCENT_DISCOUNT", "PERCENT_PRICE_DISCOUNT", "FLAT_DISCOUNT", "FLAT_PRICE_DISCOUNT", "FREE_DELIVERY", "REMOVE_DELIVERY_FEE", "SET_DELIVERY_FEE"].includes(action.type)
  const coupon = type === "COUPON_RULE"

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-4">
      <p className="text-sm font-medium">What it does</p>
      {coupon && (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-pn-green-700 bg-pn-sage-100 px-3 py-2">
          <TicketPercent className="size-4 shrink-0 text-pn-green-700" aria-hidden />
          <span className="font-mono text-sm font-semibold">{couponCode || "CODE"}</span>
          <span className="truncate text-sm text-muted-foreground">· {words}</span>
        </div>
      )}
      <p className="text-sm">
        <span className="font-semibold">{words}</span>
        {coupon ? " when the shopper enters the code" : ""}
        {conditionCount > 0 ? `, if ${conditionCount} condition${conditionCount > 1 ? "s are" : " is"} met` : ", on every cart"}
        {scopeCount > 0 ? `, for the ${scopeCount} product group${scopeCount > 1 ? "s" : ""} in Scope` : ""}.
      </p>

      {worked ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="pv-cart" className="text-xs text-muted-foreground">Sample cart (₹)</Label>
              <Input id="pv-cart" type="number" min={0} value={cart} onChange={(e) => setCart(Number(e.target.value))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pv-fee" className="text-xs text-muted-foreground">Usual delivery (₹)</Label>
              <Input id="pv-fee" type="number" min={0} value={fee} onChange={(e) => setFee(Number(e.target.value))} />
            </div>
          </div>
          {/* Laid out like the cart's own summary. */}
          <dl className="space-y-1.5 rounded-lg bg-background p-3 text-sm ring-1 ring-border">
            <div className="flex justify-between"><dt className="text-muted-foreground">Items</dt><dd className="tabular-nums">{inr(cart)}</dd></div>
            {off > 0 && (
              <div className="flex justify-between text-pn-green-700"><dt>{coupon ? `Coupon ${couponCode || ""}` : "Discount"}</dt><dd className="tabular-nums">−{inr(off)}</dd></div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Delivery</dt>
              <dd className="tabular-nums">
                {newFee !== fee && <span className="mr-1.5 text-muted-foreground line-through">{inr(fee)}</span>}
                {newFee === 0 ? "Free" : inr(newFee)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5 font-semibold"><dt>Total</dt><dd className="tabular-nums">{inr(cart - off + newFee)}</dd></div>
          </dl>
          {off > 0 && off === cap && <p className="text-xs text-muted-foreground">The {inr(cap)} cap is limiting this one.</p>}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">This one depends on the exact items, so try it in the simulator once it&apos;s published.</p>
      )}
    </div>
  )
}
