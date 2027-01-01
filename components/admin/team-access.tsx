"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Info, UserPlus } from "lucide-react";
import { grantRole, removeRole } from "@/lib/actions/team";
import { errorText } from "@/lib/user-error";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export type RoleOption = { slug: string; name: string; description: string | null };
export type OutletOption = { id: string; name: string };
export type PersonAccess = {
  /** The email or number they sign in with. */
  person: string;
  name: string;
  isSelf: boolean;
  roles: { id: string; slug: string; name: string; outlet: string | null }[];
};

/** Everything one person can do, and adding or taking away a role. Without `access`: a new person. */
export function AccessSheet({ access, roles, outlets }: { access?: PersonAccess; roles: RoleOption[]; outlets: OutletOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          access ? (
            <Button variant="outline" className="h-11 md:h-9" aria-label={`Change what ${access.name} can do`} />
          ) : (
            <Button size="lg" />
          )
        }
      >
        {access ? (
          "Change"
        ) : (
          <>
            <UserPlus data-icon="inline-start" />
            Add a person
          </>
        )}
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto bg-pn-ivory data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="p-6 pb-0">
          <SheetTitle className="text-xl font-semibold">{access?.name ?? "Add a person"}</SheetTitle>
          <SheetDescription className="text-sm">
            {access ? access.person : "They sign in with this email or number. There is no password to share: a code goes to them."}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-6 p-6 pt-2">
          {access && (
            <section aria-labelledby="has-now">
              <h3 id="has-now" className="text-sm font-semibold">
                What they can do now
              </h3>
              <ul className="mt-2 divide-y divide-border rounded-2xl ring-1 ring-pn-neutral-200">
                {access.roles.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.name}</span>
                      {r.outlet && <span className="block truncate text-sm text-pn-neutral-650">{r.outlet}</span>}
                    </span>
                    <RemoveRole access={access} role={r} onEmpty={() => setOpen(false)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <GrantForm person={access?.person} roles={roles} outlets={outlets} onDone={() => setOpen(false)} />
          <p className="flex gap-2.5 rounded-2xl bg-pn-green-50 p-4 text-sm text-pn-green-700">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            One person can have several roles with one login. They move between them from “Switch panel”. A shop’s own staff
            and delivery people are added on that shop’s Team page.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function RemoveRole({ access, role, onEmpty }: { access: PersonAccess; role: PersonAccess["roles"][number]; onEmpty: () => void }) {
  const router = useRouter();
  const what = role.outlet ? `${role.name} of ${role.outlet}` : role.name;
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" className="h-11 text-destructive md:h-9" aria-label={`Remove ${what}`}>
          Remove
        </Button>
      }
      title={access.isSelf ? `Remove your own ${role.name} role?` : `Remove ${role.name} from ${access.name}?`}
      confirm={`Remove ${role.name}`}
      cancel="Keep it"
      destructive
      onConfirm={async () => {
        await removeRole(role.id);
        toast.success(`${access.name} is no longer ${what}`);
        if (access.roles.length === 1) onEmpty();
        router.refresh();
      }}
    >
      {access.isSelf
        ? "You lose this access straight away, and only another Super Admin can give it back."
        : "It stops working for them straight away. Their account, orders and other roles stay. You can give it back any time."}
    </ConfirmDialog>
  );
}

function GrantForm({
  person: fixed,
  roles,
  outlets,
  onDone,
}: {
  person?: string;
  roles: RoleOption[];
  outlets: OutletOption[];
  onDone: () => void;
}) {
  const [person, setPerson] = useState("");
  const [role, setRole] = useState("");
  const [outletId, setOutletId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const chosen = roles.find((r) => r.slug === role);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          try {
            await grantRole({ person: fixed ?? person, role, ...(role === "OUTLET_OWNER" ? { outletId } : {}) });
            toast.success(`${chosen?.name} added`);
            setRole("");
            setOutletId("");
            if (!fixed) onDone();
            router.refresh();
          } catch (e) {
            setError(errorText(e, "Could not save"));
          }
        });
      }}
    >
      {fixed && <h3 className="text-sm font-semibold">Give them another role</h3>}
      {!fixed && (
        <div className="space-y-1.5">
          <Label htmlFor="team-person">Email or mobile number</Label>
          <Input
            id="team-person"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            autoComplete="off"
            placeholder="name@example.com or 98765 43210"
            required
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label>Role</Label>
        <Select items={Object.fromEntries(roles.map((r) => [r.slug, r.name]))} value={role} onValueChange={(v) => setRole(v ?? "")}>
          <SelectTrigger aria-required="true" aria-label="Role" className="w-full">
            <SelectValue placeholder="Choose a role" />
          </SelectTrigger>
          <SelectContent>
            {roles.map((r) => (
              <SelectItem key={r.slug} value={r.slug}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {chosen && (
          <p className="text-sm text-pn-neutral-650">
            {chosen.slug === "SUPER_ADMIN"
              ? "Everything: every shop, order and customer, prices, refunds, and who else gets in. Only for someone who runs the business with you."
              : chosen.description}
          </p>
        )}
      </div>
      {role === "OUTLET_OWNER" && (
        <div className="space-y-1.5">
          <Label>Which shop</Label>
          <Select items={Object.fromEntries(outlets.map((o) => [o.id, o.name]))} value={outletId} onValueChange={(v) => setOutletId(v ?? "")}>
            <SelectTrigger aria-required="true" aria-label="Which shop" className="w-full">
              <SelectValue placeholder="Choose a shop" />
            </SelectTrigger>
            <SelectContent>
              {outlets.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={pending || !role || (role === "OUTLET_OWNER" && !outletId)}
        aria-busy={pending}
      >
        <ButtonSpinner pending={pending} />
        {pending ? "Saving…" : chosen ? `Give ${chosen.name} access` : "Give access"}
      </Button>
    </form>
  );
}
