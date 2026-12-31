"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { applyForOutlet } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

const FIELDS = [
  { key: "name", label: "Nursery name", required: true },
  { key: "legalName", label: "Registered business name" },
  { key: "phone", label: "Phone", required: true, inputMode: "tel" as const },
  { key: "email", label: "Email", required: true, type: "email" },
  { key: "gstin", label: "GSTIN (if registered)" },
  { key: "addressLine1", label: "Address", required: true },
  { key: "city", label: "City", required: true },
  { key: "state", label: "State", required: true },
  { key: "pincode", label: "Pincode", required: true, inputMode: "numeric" as const },
] as const;

type Key = (typeof FIELDS)[number]["key"] | "about";

export function OutletApplyForm({ defaultEmail }: { defaultEmail: string }) {
  const [form, setForm] = useState<Record<Key, string>>({
    name: "",
    legalName: "",
    phone: "",
    email: defaultEmail,
    gstin: "",
    addressLine1: "",
    city: "",
    state: "Jharkhand",
    pincode: "",
    about: "",
  });
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const { slug } = await applyForOutlet(form);
        toast.success("Application sent — we'll be in touch to arrange a visit");
        router.push(`/outlet/${slug}`);
      } catch (error) {
        toast.error(errorText(error, "Could not send the application"));
      }
    });
  }

  return (
    <form onSubmit={submit} className="pn-card space-y-4 p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <div key={f.key} className="space-y-2">
            <Label htmlFor={`apply-${f.key}`}>{f.label}</Label>
            <Input
              id={`apply-${f.key}`}
              value={form[f.key]}
              onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
              required={"required" in f && f.required}
              type={"type" in f ? f.type : "text"}
              inputMode={"inputMode" in f ? f.inputMode : undefined}
            />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <Label htmlFor="apply-about">About your nursery</Label>
        <Textarea
          id="apply-about"
          rows={4}
          value={form.about}
          onChange={(e) => setForm((s) => ({ ...s, about: e.target.value }))}
          placeholder="What you grow, how long you've been at it, who delivers for you."
        />
      </div>
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        {pending ? "Sending…" : "Send application"}
      </Button>
    </form>
  );
}
