"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { simulateCheckout } from "@/lib/actions/rules"
import type { CheckoutResult } from "@/lib/commerce/types"
import { FlaskConical, Plus, Trash2 } from "lucide-react"
import { ButtonSpinner } from "@/components/ui/loaders"
import { toast } from "sonner"
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header"
import { StatusPill } from "@/components/shared/status-pill"
import { errorText } from "@/lib/user-error"

interface CartItem {
  variantId: string
  quantity: number
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount)
}

export default function SimulatorPage() {
  const [isPending, startTransition] = useTransition()
  const [result, setResult] = useState<CheckoutResult | null>(null)

  const [pincode, setPincode] = useState("")
  const [city, setCity] = useState("")
  const [couponCode, setCouponCode] = useState("")
  const [isNewUser, setIsNewUser] = useState(false)
  const [items, setItems] = useState<CartItem[]>([
    { variantId: "", quantity: 1 },
  ])

  function addItem() {
    setItems((prev) => [...prev, { variantId: "", quantity: 1 }])
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  function updateItem(index: number, patch: Partial<CartItem>) {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    )
  }

  function handleSimulate() {
    const validItems = items.filter((i) => i.variantId.trim())
    if (validItems.length === 0) {
      toast.error("Add at least one item with a variant ID")
      return
    }

    startTransition(async () => {
      try {
        const res = await simulateCheckout({
          pincode: pincode || undefined,
          city: city || undefined,
          couponCode: couponCode || undefined,
          items: validItems,
          isNewUser,
        })
        setResult(res)
        toast.success("Simulation complete")
      } catch (err) {
        toast.error(
          errorText(err, "Simulation failed"))
      }
    })
  }

  return (
    <>
      <PageHeader
        back={{ href: "/admin/rules", label: "Rules" }}
        title="Rule simulator"
        description="Price a test cart through the live rules without placing an order."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Panel title="Context" bodyClassName="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="simCoupon">Coupon code</Label>
                <Input
                  id="simCoupon"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SUMMER20"
                  className="font-mono uppercase"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="simPincode">Pincode</Label>
                <Input
                  id="simPincode"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="e.g. 560001"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="simCity">City</Label>
                <Input
                  id="simCity"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Bangalore"
                />
              </div>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <Checkbox
                checked={isNewUser}
                onCheckedChange={(v) => setIsNewUser(v === true)}
              />
              New customer (first order)
            </label>
          </Panel>

          <Panel title="Cart" bodyClassName="space-y-3 p-5">
            {items.map((item, index) => (
              <div key={index} className="flex items-center gap-2">
                <Input
                  className="flex-1"
                  placeholder="Variant ID"
                  aria-label={`Variant ID, line ${index + 1}`}
                  value={item.variantId}
                  onChange={(e) =>
                    updateItem(index, { variantId: e.target.value })
                  }
                />
                <Input
                  className="w-20"
                  type="number"
                  min={1}
                  placeholder="Qty"
                  aria-label={`Quantity, line ${index + 1}`}
                  value={item.quantity}
                  onChange={(e) =>
                    updateItem(index, { quantity: Number(e.target.value) || 1 })
                  }
                />
                {items.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeItem(index)}
                    aria-label={`Remove line ${index + 1}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addItem}>
              <Plus data-icon="inline-start" />
              Add item
            </Button>
          </Panel>

          <Button
            className="ml-auto flex w-fit"
            disabled={isPending}
            onClick={handleSimulate}
            aria-busy={isPending}
          >
            <ButtonSpinner pending={isPending}>
              <FlaskConical />
            </ButtonSpinner>
            {isPending ? "Running…" : "Run simulation"}
          </Button>
        </div>

        <div className="space-y-6">
          {result ? (
            <>
              <Panel
                title="Checkout summary"
                bodyClassName="space-y-3 p-5 text-sm tabular-nums"
              >
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium">
                    {formatCurrency(result.subtotal)}
                  </span>
                </div>
                {result.promotionDiscount > 0 && (
                  <div className="flex justify-between text-pn-success-ink">
                    <span>Promotion discount</span>
                    <span>−{formatCurrency(result.promotionDiscount)}</span>
                  </div>
                )}
                {result.couponDiscount > 0 && (
                  <div className="flex justify-between text-pn-success-ink">
                    <span>Coupon discount ({result.couponCode})</span>
                    <span>−{formatCurrency(result.couponDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Delivery fee</span>
                  <span className={result.freeDelivery ? "text-pn-success-ink" : ""}>
                    {result.freeDelivery
                      ? "Free"
                      : formatCurrency(result.deliveryFee)}
                  </span>
                </div>
                {/* result.deliveryFee above is already the FINAL fee (post
                    delivery-rule discount) -- a separate discount line
                    would double-count it against the grand total. */}
                {result.tax > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tax</span>
                    <span>{formatCurrency(result.tax)}</span>
                  </div>
                )}
                <Separator />
                <div className="flex justify-between text-base font-semibold">
                  <span>Grand total</span>
                  <span>{formatCurrency(result.grandTotal)}</span>
                </div>
              </Panel>

              {result.appliedRules.length > 0 && (
                <Panel
                  title={`Applied rules (${result.appliedRules.length})`}
                  bodyClassName="p-0"
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rule</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead className="text-right">Discount</TableHead>
                        <TableHead>Reason</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.appliedRules.map((rule, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium">
                            {rule.ruleName}
                          </TableCell>
                          <TableCell>
                            <StatusPill status={rule.ruleType} tone="neutral" />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {rule.discountAmount < 0 ? (
                              <span className="text-pn-warning-ink">
                                +{formatCurrency(Math.abs(rule.discountAmount))}{" "}
                                <span className="text-xs text-muted-foreground">
                                  surcharge
                                </span>
                              </span>
                            ) : (
                              <span className="text-pn-success-ink">
                                −{formatCurrency(rule.discountAmount)}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                            {rule.reason}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Panel>
              )}

              {result.rejectedRules.length > 0 && (
                <Panel
                  title={`Not applied (${result.rejectedRules.length})`}
                  bodyClassName="p-0"
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rule</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Reason</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.rejectedRules.map((rule, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium">
                            {rule.ruleName}
                          </TableCell>
                          <TableCell>
                            <StatusPill status={rule.ruleType} tone="neutral" />
                          </TableCell>
                          <TableCell className="max-w-[250px] truncate text-xs text-muted-foreground">
                            {rule.reason}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Panel>
              )}
            </>
          ) : (
            <Panel bodyClassName="p-0">
              <EmptyRow
                message="No simulation yet"
                hint="Add a variant ID to the cart and run it to see which rules apply and why."
              />
            </Panel>
          )}
        </div>
      </div>
    </>
  )
}
