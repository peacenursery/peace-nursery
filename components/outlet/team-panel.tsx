"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { inviteTeamMember, removeTeamMember, revokeInvite } from "@/lib/actions/outlet";

const ROLES = { OUTLET_MANAGER: "Manager", OUTLET_STAFF: "Staff", RIDER: "Rider" } as const;

type Member = { id: string; name: string; email: string | null; role: string; isOwner: boolean; isSelf: boolean };
type Invite = { id: string; email: string; role: string; expired: boolean };

/** Who works at the outlet. Only an owner sees this. */
export function TeamPanel({ slug, members, invites }: { slug: string; members: Member[]; invites: Invite[] }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<keyof typeof ROLES>("OUTLET_STAFF");
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  function run(key: string, task: () => Promise<unknown>, done: string) {
    setBusy(key);
    startTransition(async () => {
      try {
        await task();
        toast.success(done);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <div className="space-y-6">
      <ul className="divide-y rounded-lg border">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
            <span>
              <span className="block font-medium">
                {m.name}
                {m.isSelf && " (you)"}
              </span>
              <span className="text-sm text-muted-foreground">
                {m.role}
                {m.email ? ` · ${m.email}` : ""}
              </span>
            </span>
            {!m.isSelf && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                onClick={() => run(m.id, () => removeTeamMember(slug, m.id), `${m.name} removed`)}
              >
                <ButtonSpinner pending={busy === m.id} />
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>

      {invites.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Invited</p>
          <ul className="divide-y rounded-lg border">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span>
                  {i.email} · {i.role}
                  {i.expired && <span className="text-muted-foreground"> · expired</span>}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => run(i.id, () => revokeInvite(slug, i.id), "Invite withdrawn")}
                >
                  <ButtonSpinner pending={busy === i.id} />
                  Withdraw
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            "add",
            () => inviteTeamMember(slug, email, role),
            "Invited. Ask them to sign in with that email and open peacenursery.in/outlet to accept."
          );
          setEmail("");
        }}
      >
        <Input
          aria-label="Their email"
          type="email"
          placeholder="Their email"
          className="w-72"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <Select items={ROLES} value={role} onValueChange={(v) => v && setRole(v as keyof typeof ROLES)}>
          <SelectTrigger aria-label="Role" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(ROLES).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" disabled={busy !== null}>
          <ButtonSpinner pending={busy === "add"} />
          Invite
        </Button>
      </form>
    </div>
  );
}
