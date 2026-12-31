"use client";

import { useState, useTransition } from "react";
import { MapPin, X } from "lucide-react";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { setLocation, clearLocation } from "@/lib/actions/location";
import { ButtonSpinner } from "@/components/ui/loaders";
import { cn } from "@/lib/utils";

/**
 * The header's delivery chip, and the only place outside a product page
 * where a visitor can set — or clear — their pincode.
 *
 * Before this existed the header rendered "Set your pincode" as a link to
 * /shop, which has no pincode input, and `clearLocation` was exported but
 * never called from anywhere: a visitor who typed the wrong pincode had no
 * way to change it short of clearing cookies.
 */
export function LocationPicker({
  pincode,
  children,
  className,
}: {
  pincode?: string;
  /** Replaces the pin-and-pincode label on the button. */
  children?: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(pincode ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await setLocation(value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
    });
  }

  function clear() {
    setError(null);
    startTransition(async () => {
      await clearLocation();
      setValue("");
      setOpen(false);
    });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(
              children ? "text-left" : "-mx-1.5 flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-xs transition-colors hover:bg-foreground/10 sm:text-sm",
              className
            )}
            aria-label={
              pincode ? `Delivering to ${pincode}. Change pincode` : "Set your pincode"
            }
          >
            {children ?? (
              <>
                <MapPin className="size-4 shrink-0" aria-hidden />
                {pincode ? (
                  <>
                    <span className="sr-only sm:not-sr-only">Delivering to</span>
                    <span className="font-semibold underline decoration-current/40 underline-offset-4">
                      {pincode}
                    </span>
                  </>
                ) : (
                  "Set your pincode"
                )}
              </>
            )}
          </button>
        }
      />

      <PopoverContent align="end" className="w-72">
        <p className="text-sm font-medium">Delivery location</p>
        <p className="text-xs text-muted-foreground">
          What you can buy, from which nurseries, and when it arrives all
          depend on this.
        </p>

        <div className="mt-1 flex gap-2">
          <Input
            inputMode="numeric"
            maxLength={6}
            placeholder="6-digit pincode"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && value.length === 6 && !pending) save();
            }}
            aria-label="Delivery pincode"
          />
          <Button
            size="lg"
            onClick={save}
            disabled={pending || value.length !== 6}
            aria-busy={pending}
          >
            <ButtonSpinner pending={pending} />
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {pincode && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clear}
            disabled={pending}
            className="self-start text-muted-foreground"
          >
            <X data-icon="inline-start" />
            Clear location
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
