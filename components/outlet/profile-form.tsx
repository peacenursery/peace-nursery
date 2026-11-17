"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { ImageUploadField } from "@/components/outlet/image-upload-field";
import { updateOutletProfile } from "@/lib/actions/outlet";
import { MEDIA_FOLDERS } from "@/lib/constants";
import { hourLabel } from "@/lib/datetime";

type Profile = {
  name: string;
  legalName: string;
  phone: string;
  email: string;
  gstin: string;
  about: string;
  openHour: number;
  closeHour: number;
  prepDays: number;
  logo: string | null;
  banner: string | null;
};

/** The outlet's store page and contact details — the parts that are its own. */
export function OutletProfileForm({ slug, initial }: { slug: string; initial: Profile }) {
  const [p, setP] = useState(initial);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((s) => ({ ...s, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await updateOutletProfile(slug, p);
        toast.success("Store profile saved");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
    });
  }

  const text = (key: keyof Profile, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={`profile-${key}`}>{label}</Label>
      <Input
        id={`profile-${key}`}
        value={String(p[key] ?? "")}
        onChange={(e) => set(key, e.target.value as never)}
        {...props}
      />
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="pn-card space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {text("name", "Name customers see", { required: true })}
          {text("legalName", "Registered business name")}
          {text("phone", "Phone", { inputMode: "tel" })}
          {text("email", "Email for customer complaints", { type: "email" })}
          {text("gstin", "GSTIN")}
          <div className="grid grid-cols-2 gap-2">
            {(["openHour", "closeHour"] as const).map((k) => (
              <div key={k} className="space-y-2">
                <Label htmlFor={`profile-${k}`}>{k === "openHour" ? "Opens" : "Closes"}</Label>
                <select
                  id={`profile-${k}`}
                  value={p[k]}
                  onChange={(e) => set(k, Number(e.target.value))}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {Array.from({ length: 24 }, (_, i) => (k === "openHour" ? i : i + 1)).map((h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <p className="col-span-2 text-xs text-muted-foreground">Every day, IST. New orders only count down while you&apos;re open.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-prep">Days to get an order ready</Label>
            <Input
              id="profile-prep"
              inputMode="numeric"
              value={String(p.prepDays)}
              onChange={(e) => set("prepDays", Number(e.target.value.replace(/\D/g, "") || 0))}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="profile-about">About your nursery</Label>
          <Textarea id="profile-about" rows={4} value={p.about} onChange={(e) => set("about", e.target.value)} />
        </div>
      </section>
      <section className="pn-card grid gap-6 p-5 sm:grid-cols-2">
        <ImageUploadField
          label="Logo"
          max={1}
          folder={MEDIA_FOLDERS.BANNERS}
          value={p.logo ? [p.logo] : []}
          onChange={(urls) => set("logo", urls[0] ?? null)}
        />
        <ImageUploadField
          label="Store banner"
          max={1}
          folder={MEDIA_FOLDERS.BANNERS}
          value={p.banner ? [p.banner] : []}
          onChange={(urls) => set("banner", urls[0] ?? null)}
        />
      </section>
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        Save profile
      </Button>
    </form>
  );
}
