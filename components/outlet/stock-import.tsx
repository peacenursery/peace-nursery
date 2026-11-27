"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { importOutletStockCsv } from "@/lib/actions/outlet";

type Preview = Awaited<ReturnType<typeof importOutletStockCsv>>;

/**
 * Upload the edited stock CSV: first a preview of what would change (and
 * which rows don't make sense), then one click to apply it.
 */
export function StockImport({ slug }: { slug: string }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function check(text: string) {
    setCsv(text);
    start(async () => {
      try {
        setPreview(await importOutletStockCsv(slug, text, false));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not read that file");
        setCsv(null);
      }
    });
  }

  function apply() {
    if (!csv) return;
    start(async () => {
      try {
        const r = await importOutletStockCsv(slug, csv, true);
        toast.success(`${r.changed} line${r.changed === 1 ? "" : "s"} updated`);
        // A line an order touched mid-upload is skipped and named last.
        if (r.problems.length) toast.warning(r.problems[r.problems.length - 1]);
        setCsv(null);
        setPreview(null);
        if (file.current) file.current.value = "";
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not update the stock");
      }
    });
  }

  return (
    <div className="space-y-3 p-5 text-sm">
      <p className="text-muted-foreground">
        Download the CSV, change the <span className="font-mono">on_the_shelf</span> (and{" "}
        <span className="font-mono">cod</span>: yes / no) columns in any spreadsheet, and upload it here.
      </p>
      <p className="text-muted-foreground">
        <span className="font-mono">on_the_shelf</span> is everything physically here, including plants held for orders that
        haven&apos;t gone out yet. We keep those aside and the rest is free to sell.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={file}
          type="file"
          accept=".csv,text/csv"
          aria-label="Stock CSV"
          className="text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-pn-ivory file:px-3 file:py-1.5"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) check(await f.text());
          }}
        />
        {pending && !preview && <ButtonSpinner pending />}
      </div>
      {preview && (
        <div className="space-y-2 rounded-xl bg-muted/40 p-3">
          <p className="font-medium">
            {preview.changed === 0 ? "Nothing to change" : `${preview.changed} of ${preview.rows} lines will change`}
          </p>
          {preview.changes.length > 0 && (
            <ul className="max-h-48 overflow-y-auto text-muted-foreground">
              {preview.changes.map((c) => (
                <li key={c.id}>
                  {c.label}: on the shelf {c.from} → <span className="font-medium text-foreground">{c.to}</span>
                  {c.to !== c.from ? ` (${c.free} free to sell)` : ""}
                  {c.cod !== undefined ? ` · COD ${c.cod ? "on" : "off"}` : ""}
                </li>
              ))}
            </ul>
          )}
          {preview.problems.length > 0 && (
            <ul className="text-destructive">
              {preview.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <Button size="sm" disabled={pending || preview.changed === 0} onClick={apply}>
              {pending ? <ButtonSpinner pending /> : <Upload data-icon="inline-start" />}
              Update {preview.changed} line{preview.changed === 1 ? "" : "s"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setPreview(null); setCsv(null); if (file.current) file.current.value = ""; }}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
