"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { acceptOutletDelivery, advanceOutletDelivery, assignOutletRider } from "@/lib/actions/outlet-orders";
import { errorText } from "@/lib/user-error";

type Step = "accept" | "prepare" | "pack";

const LABEL: Record<Step, string> = {
  accept: "Accept",
  prepare: "Start preparing",
  pack: "Mark packed",
};

/**
 * Do one step to every ticked delivery on the page (their checkboxes carry
 * form="bulk-orders"). Each delivery is still its own action, checked on its
 * own: one that moved on meanwhile is reported, the rest go through.
 */
export function BulkOrdersBar({
  slug,
  steps,
  riders = [],
}: {
  slug: string;
  steps: Step[];
  /** For "Mark packed": who takes them all. */
  riders?: Array<{ id: string; label: string }>;
}) {
  const [rider, setRider] = useState(riders[0]?.id ?? "");
  const [asking, setAsking] = useState<{ step: Step; ids: string[] } | null>(null);
  const router = useRouter();
  // The boxes live on the cards below (form="bulk-orders"), so listen for them here.
  const [ticked, setTicked] = useState(0);
  const recount = () => setTicked(document.querySelectorAll('input[form="bulk-orders"][name="deliveryId"]:checked').length);
  useEffect(() => {
    document.addEventListener("change", recount);
    return () => document.removeEventListener("change", recount);
  }, []);

  function ask(step: Step, form: HTMLFormElement) {
    const ids = new FormData(form).getAll("deliveryId").map(String);
    if (ids.length === 0) {
      toast.info("Tick the orders first");
      return;
    }
    if (step === "pack" && riders.length > 0 && !rider) {
      toast.info("Choose who delivers them");
      return;
    }
    setAsking({ step, ids });
  }

  async function run({ step, ids }: { step: Step; ids: string[] }) {
    let ok = 0;
    const failed: string[] = [];
    for (const deliveryId of ids) {
      try {
        if (step === "accept") await acceptOutletDelivery(slug, deliveryId);
        if (step === "prepare") await advanceOutletDelivery(slug, { deliveryId, to: "PREPARING" });
        if (step === "pack") {
          if (rider) await assignOutletRider(slug, { deliveryId, riderId: rider });
          await advanceOutletDelivery(slug, { deliveryId, to: "READY" });
        }
        ok++;
      } catch (error) {
        failed.push(errorText(error, "failed"));
      }
    }
    if (ok) toast.success(`${LABEL[step]}: ${ok} order${ok === 1 ? "" : "s"}`);
    if (failed.length) toast.error(`${failed.length} couldn't: ${failed[0]}`);
    document.querySelectorAll<HTMLInputElement>('input[form="bulk-orders"][name="deliveryId"]').forEach((box) => (box.checked = false));
    recount();
    router.refresh();
  }

  const count = asking ? `${asking.ids.length} order${asking.ids.length === 1 ? "" : "s"}` : "";
  const riderName = riders.find((r) => r.id === rider)?.label;

  return (
    <form
      id="bulk-orders"
      className="flex flex-wrap items-center gap-2 rounded-3xl bg-pn-ivory px-5 py-3"
      onSubmit={(e) => e.preventDefault()}
    >
      <label className="mr-auto flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          className="size-6 accent-pn-green-700"
          onChange={(e) => {
            const on = e.currentTarget.checked;
            document.querySelectorAll<HTMLInputElement>('input[form="bulk-orders"][name="deliveryId"]').forEach((box) => (box.checked = on));
          }}
        />
        {ticked > 0 ? `${ticked} ticked` : "Tick orders to do several at once"}
      </label>
      {ticked > 0 && steps.includes("pack") && riders.length > 0 && (
        <Select items={Object.fromEntries(riders.map((r) => [r.id, r.label]))} value={rider} onValueChange={(v) => v && setRider(v)}>
          <SelectTrigger aria-label="Delivery person for all" className="h-11! w-48">
            <SelectValue placeholder="Delivery person" />
          </SelectTrigger>
          <SelectContent>
            {riders.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {ticked > 0 && steps.map((s) => (
        <Button
          key={s}
          type="button"
          variant={s === steps[0] ? "default" : "outline"}
          className="h-11 rounded-xl px-4 font-bold"
          onClick={(e) => ask(s, e.currentTarget.form!)}
        >
          {LABEL[s]}
        </Button>
      ))}
      {asking && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(null)}
          title={`${LABEL[asking.step]}: ${count}?`}
          confirm={asking.step === "accept" ? `Accept ${count}` : asking.step === "prepare" ? `Start ${count}` : `Mark ${count} packed`}
          onConfirm={() => run(asking)}
        >
          {asking.step === "accept"
            ? "You're promising to pack and deliver all of them. The customers are told."
            : asking.step === "prepare"
              ? "The customers see that their order is being prepared."
              : riderName
                ? `${riderName} gets all of them to deliver.`
                : "They're ready to leave the nursery."}
        </ConfirmDialog>
      )}
    </form>
  );
}
