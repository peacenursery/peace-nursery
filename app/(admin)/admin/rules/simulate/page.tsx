"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import Link from "next/link"
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants"
import { PageHeader } from "@/components/admin/page-header";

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

  const [commerceMode, setCommerceMode] = useState("STANDARD")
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
          commerceMode,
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
          err instanceof Error ? err.message : "Simulation failed"
        )
      }
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <PageHeader title="Rule simulator" />
        <Button variant="outline" asChild>
          <Link href="/admin/rules">Back to Rules</Link>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Input Form */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Context</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="simMode">Commerce Mode</Label>
                  <Select value={commerceMode} onValueChange={(val) => setCommerceMode(val ?? "STANDARD")}>
                    <SelectTrigger className="w-full" id="simMode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="STANDARD">Standard</SelectItem>
                      {QUICK_COMMERCE_ENABLED && (
                        <SelectItem value="QUICK">Quick</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="simCoupon">Coupon Code</Label>
                  <Input
                    id="simCoupon"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="e.g. SUMMER20"
                    className="font-mono uppercase"
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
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
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={isNewUser}
                  onCheckedChange={(v) => setIsNewUser(v === true)}
                />
                New User (first order)
              </label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Cart Items</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {items.map((item, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    className="flex-1"
                    placeholder="Variant ID"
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
                <Plus /> Add Item
              </Button>
            </CardContent>
          </Card>

          <Button
            className="w-full"
            disabled={isPending}
            onClick={handleSimulate}
            aria-busy={isPending}
          >
            <ButtonSpinner pending={isPending}>
              <FlaskConical />
            </ButtonSpinner>
            {isPending ? "Running…" : "Run Simulation"}
          </Button>
        </div>

        {/* Results */}
        <div className="space-y-6">
          {result ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>Checkout Summary</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-medium">
                      {formatCurrency(result.subtotal)}
                    </span>
                  </div>
                  {result.promotionDiscount > 0 && (
                    <div className="flex justify-between text-sm text-pn-success-ink">
                      <span>Promotion Discount</span>
                      <span>−{formatCurrency(result.promotionDiscount)}</span>
                    </div>
                  )}
                  {result.couponDiscount > 0 && (
                    <div className="flex justify-between text-sm text-pn-success-ink">
                      <span>Coupon Discount ({result.couponCode})</span>
                      <span>−{formatCurrency(result.couponDiscount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Delivery Fee</span>
                    <span className={result.freeDelivery ? "text-pn-success-ink" : ""}>
                      {result.freeDelivery
                        ? "FREE"
                        : formatCurrency(result.deliveryFee)}
                    </span>
                  </div>
                  {/* result.deliveryFee above is already the FINAL fee (post
                      delivery-rule discount) -- a separate discount line
                      would double-count it against the grand total. */}
                  {result.tax > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Tax</span>
                      <span>{formatCurrency(result.tax)}</span>
                    </div>
                  )}
                  <Separator />
                  <div className="flex justify-between font-semibold">
                    <span>Grand Total</span>
                    <span>{formatCurrency(result.grandTotal)}</span>
                  </div>
                </CardContent>
              </Card>

              {result.appliedRules.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      Applied Rules
                      <Badge variant="secondary">
                        {result.appliedRules.length}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Rule</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Discount</TableHead>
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
                              <Badge variant="outline">{rule.ruleType}</Badge>
                            </TableCell>
                            <TableCell className="font-mono">
                              {rule.discountAmount < 0 ? (
                                <span className="text-pn-warning-ink">
                                  +{formatCurrency(Math.abs(rule.discountAmount))}{" "}
                                  <span className="text-xs font-sans text-muted-foreground">
                                    surcharge
                                  </span>
                                </span>
                              ) : (
                                <span className="text-pn-success-ink">
                                  −{formatCurrency(rule.discountAmount)}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                              {rule.reason}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}

              {result.rejectedRules.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      Rejected Rules
                      <Badge variant="outline">
                        {result.rejectedRules.length}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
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
                              <Badge variant="outline">{rule.ruleType}</Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[250px] truncate">
                              {rule.reason}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                <FlaskConical className="h-12 w-12 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">
                  Configure the context and cart items, then run the simulation
                  to see how rules are applied.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
