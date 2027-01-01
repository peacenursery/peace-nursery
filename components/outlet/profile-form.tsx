"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Panel } from "@/components/admin/page-header";
import { ImageUploadField } from "@/components/outlet/image-upload-field";
import { updateOutletProfile } from "@/lib/actions/outlet";
import { MEDIA_FOLDERS } from "@/lib/constants";
import { hourLabel } from "@/lib/datetime";
import { ScaledPreview } from "@/components/admin/scaled-preview";
import { StoreHeader } from "@/components/customer/store-header";
import { UnsavedGuard } from "@/components/shared/unsaved-guard";
import { errorText } from "@/lib/user-error";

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
export function OutletProfileForm({
  slug,
  initial,
  place,
}: {
  slug: string;
  initial: Profile;
  /** Set by Peace Nursery, shown in the store page preview. */
  place: { city: string; state: string; own: boolean };
}) {
  const [p, setP] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((s) => ({ ...s, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await updateOutletProfile(slug, p);
        setSaved(p);
        toast.success("Store profile saved");
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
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
      <UnsavedGuard dirty={JSON.stringify(p) !== JSON.stringify(saved)} />
      {/* The top of the store page, as it will look with these details. */}
      <Panel title="Your store page" description="How the top of your store page looks to shoppers, as you edit." bodyClassName="p-5">
        <ScaledPreview width={1100}>
          <StoreHeader preview name={p.name || "Your nursery"} logo={p.logo} banner={p.banner} own={place.own} city={place.city} state={place.state} />
        </ScaledPreview>
        <a href={`/store/${slug}`} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-primary underline underline-offset-4">
          Open your store page
        </a>
      </Panel>
      <Panel title="Store details" bodyClassName="space-y-4 p-5">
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
                  className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base md:h-9 md:px-2.5 md:text-sm"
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
      </Panel>
      <Panel title="Logo and banner" bodyClassName="grid gap-4 p-5 sm:grid-cols-2">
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
      </Panel>
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        Save profile
      </Button>
    </form>
  );
}
