"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * A table row whose last cell opens `detail` in a full-width row beneath it:
 * a listing's edit form, an order's statement lines. The cells come from the
 * server page; only the open/closed state lives here. The detail is always in
 * the HTML (hidden while closed), as a <details> body would be.
 */
export function ExpandableRow({
  children,
  detail,
  colSpan,
  label,
}: {
  children: React.ReactNode;
  detail: React.ReactNode;
  /** Every column, the toggle's included. */
  colSpan: number;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <TableRow className={cn(open && "border-b-0")}>
        {children}
        <TableCell className="w-[1%] text-right">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-pn-green-700 transition-colors hover:bg-pn-sage-100"
          >
            {label}
            <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
          </button>
        </TableCell>
      </TableRow>
      <TableRow id={id} hidden={!open} className="bg-pn-sage-50/60 hover:bg-pn-sage-50/60">
        <TableCell colSpan={colSpan} className="py-4 whitespace-normal">
          {detail}
        </TableCell>
      </TableRow>
    </>
  );
}
