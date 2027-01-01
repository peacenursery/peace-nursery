"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { SideSheet } from "@/components/shared/side-sheet";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SELL_CHANNEL_LABELS } from "@/lib/constants";
import { errorText } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import type { SellingInput } from "@/lib/selling";

type Channel = SellingInput["channel"];
type Size = { id: string; name: string; price: number; comparePrice: number | null; shopPrice: number | null; stock?: number };

const HINTS: Record<Channel, string> = {
  BOTH: "On the website, and by scanning its QR in the shop.",
  ONLINE: "On the website only. It gets no QR.",
  SHOP: "Only by scanning its QR in the shop. Hidden from the website, search and Google.",
};
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const digits = (v: string) => v.replace(/[^\d.]/g, "");

/** The three choices of where a product is sold. */
export function ChannelPicker({ value, onChange }: { value: Channel; onChange: (c: Channel) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">Where it&apos;s sold</legend>
      {(["BOTH", "ONLINE", "SHOP"] as const).map((c) => (
        <label
          key={c}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-xl border bg-background p-3 has-focus-visible:ring-2 has-focus-visible:ring-ring",
            value === c && "border-pn-green-700 bg-pn-sage-100"
          )}
        >
          <input type="radio" name="sell-channel" className="mt-1 size-4 accent-pn-green-700" checked={value === c} onChange={() => onChange(c)} />
          <span>
            <span className="block text-sm font-semibold">{SELL_CHANNEL_LABELS[c]}</span>
            <span className="block text-sm text-pn-neutral-650">{HINTS[c]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** What a product costs online and in the shop, and where it's sold. Editing opens a side panel. */
export function SellingPanel({
  channel,
  sizes,
  save,
}: {
  channel: Channel;
  sizes: Size[];
  /** The server action, already bound to this product. */
  save: (input: SellingInput) => Promise<void>;
}) {
  const start = {
    channel,
    sizes: Object.fromEntries(sizes.map((s) => [s.id, { price: String(s.price), compare: s.comparePrice?.toString() ?? "", shop: s.shopPrice?.toString() ?? "" }])),
  };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(start);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const setSize = (id: string, patch: Partial<(typeof f.sizes)[string]>) =>
    setF((v) => ({ ...v, sizes: { ...v.sizes, [id]: { ...v.sizes[id], ...patch } } }));

  const shopOnly = f.channel === "SHOP";
  const missing = (id: string) => !(Number(f.sizes[id].price) > 0);
  const lowMrp = (id: string) => !shopOnly && f.sizes[id].compare !== "" && Number(f.sizes[id].compare) <= Number(f.sizes[id].price);
  const badShop = (id: string) => f.channel === "BOTH" && f.sizes[id].shop !== "" && !(Number(f.sizes[id].shop) > 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setError(null);
    if (sizes.some((s) => missing(s.id) || lowMrp(s.id) || badShop(s.id))) return;
    startTransition(async () => {
      try {
        await save({
          channel: f.channel,
          sizes: sizes.map((s) => {
            const v = f.sizes[s.id];
            return { variantId: s.id, price: Number(v.price), comparePrice: v.compare ? Number(v.compare) : null, shopPrice: v.shop ? Number(v.shop) : null };
          }),
        });
        toast.success("Prices saved");
        setOpen(false);
        setTried(false);
        router.refresh();
      } catch (e) {
        setError(errorText(e, "Couldn't save the prices"));
      }
    });
  }

  const field = (s: Size, key: "price" | "compare" | "shop", label: string, problem: string | null, placeholder?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`sell-${s.id}-${key}`}>{label}</Label>
      <Input
        id={`sell-${s.id}-${key}`}
        aria-required={key === "price"}
        className="h-12"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={f.sizes[s.id][key]}
        onChange={(e) => setSize(s.id, { [key]: digits(e.target.value) })}
        aria-invalid={tried && !!problem}
        aria-describedby={tried && problem ? `sell-${s.id}-${key}-err` : undefined}
      />
      {tried && problem && (
        <p id={`sell-${s.id}-${key}-err`} className="text-sm font-medium text-destructive">
          {problem}
        </p>
      )}
    </div>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-4">
        <p className="text-sm">
          <span className="font-semibold">{SELL_CHANNEL_LABELS[channel]}.</span> <span className="text-pn-neutral-650">{HINTS[channel]}</span>
        </p>
        <SideSheet
          open={open}
          dirty={JSON.stringify(f) !== JSON.stringify(start)}
          busy={pending}
          onOpenChange={(next) => {
            setOpen(next);
            setF(start);
            setTried(false);
            setError(null);
          }}
          trigger={
            <Button variant="outline" className="h-11 md:h-9">
              <Pencil data-icon="inline-start" aria-hidden />
              Edit prices
            </Button>
          }
          title="Prices and where it's sold"
          description="Changes apply straight away, and are kept in this product's activity."
        >
          <form noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
            <ChannelPicker value={f.channel} onChange={(c) => setF((v) => ({ ...v, channel: c }))} />
            {sizes.map((s) => (
              <fieldset key={s.id} className="space-y-3 border-t border-pn-neutral-300 pt-4">
                <legend className="float-left w-full font-semibold">{s.name}</legend>
                <div className="clear-both grid grid-cols-2 gap-3">
                  {field(s, "price", shopOnly ? "Shop price (₹)" : "Online price (₹)", missing(s.id) ? "Enter a price" : null)}
                  {f.channel === "BOTH" &&
                    field(s, "shop", "Shop price (₹)", badShop(s.id) ? "Enter a price, or leave it empty" : null, f.sizes[s.id].price ? `${f.sizes[s.id].price}, same as online` : undefined)}
                  {!shopOnly && field(s, "compare", "Old price, crossed out (₹)", lowMrp(s.id) ? "Has to be more than the online price" : null, "Optional")}
                </div>
              </fieldset>
            ))}
            <div className="mt-auto space-y-3">
              {error && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" className="h-12 w-full" disabled={pending} aria-busy={pending}>
                <ButtonSpinner pending={pending} />
                {pending ? "Saving…" : "Save prices"}
              </Button>
            </div>
          </form>
        </SideSheet>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Size</TableHead>
              {channel !== "SHOP" && <TableHead className="text-right">Online price</TableHead>}
              {channel !== "ONLINE" && <TableHead className="text-right">Shop price</TableHead>}
              {sizes.some((s) => s.stock !== undefined) && <TableHead className="pr-5 text-right">Free to sell</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sizes.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="pl-5 font-medium">{s.name}</TableCell>
                {channel !== "SHOP" && (
                  <TableCell className="text-right tabular-nums">
                    {s.comparePrice && <s className="mr-2 text-pn-neutral-650">{inr(s.comparePrice)}</s>}
                    {inr(s.price)}
                  </TableCell>
                )}
                {channel !== "ONLINE" && (
                  <TableCell className="text-right tabular-nums">
                    {inr(s.shopPrice ?? s.price)}
                    {s.shopPrice === null && <span className="block text-xs text-pn-neutral-650">same as online</span>}
                  </TableCell>
                )}
                {s.stock !== undefined && <TableCell className="pr-5 text-right tabular-nums">{s.stock}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
