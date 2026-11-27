"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { ActionDialog, useCloseDialog } from "@/components/shared/action-dialog";
import { Label } from "@/components/ui/label";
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
import { Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SITE_URL } from "@/lib/constants";
import { inviteTeamMember, removeTeamMember, revokeInvite } from "@/lib/actions/outlet";

const ROLES = { OUTLET_MANAGER: "Manager", OUTLET_STAFF: "Staff", RIDER: "Delivery person" } as const;

type Member = { id: string; name: string; contact: string | null; role: string; isOwner: boolean; isSelf: boolean; joined: string };
type Invite = { id: string; phone: string; role: string; expired: boolean };

const SENT = {
  SENT: "Invite sent on WhatsApp.",
  DRY_RUN: "Invite saved. WhatsApp isn't set up, so share the link with them yourself.",
  FAILED: "Invite saved, but WhatsApp didn't go through. Share the link with them yourself.",
  NO_PHONE: "Invite saved.",
} as const;

/** "+919876543210" → "+91 98765 43210". */
const showPhone = (p: string) => p.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");

/** Who works at the outlet. Only an owner sees this. */
export function TeamPanel({ slug, members, invites }: { slug: string; members: Member[]; invites: Invite[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  function run<T>(key: string, task: () => Promise<T>, done: string | ((r: T) => string)) {
    setBusy(key);
    startTransition(async () => {
      try {
        const r = await task();
        toast.success(typeof done === "string" ? done : done(r));
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <>

      <Panel
        title={`Team (${members.length})`}
        bodyClassName="p-0"
        actions={
          <ActionDialog
            label="Invite someone"
            icon={<UserPlus data-icon="inline-start" />}
            variant="default"
            title="Invite someone"
            description="They get a WhatsApp message with a link to join your outlet."
          >
            <InviteForm slug={slug} />
          </ActionDialog>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium">
                  {m.name}
                  {m.isSelf && <span className="font-normal text-pn-neutral-650"> (you)</span>}
                </TableCell>
                <TableCell>{m.role}</TableCell>
                <TableCell className="text-pn-neutral-650 tabular-nums">
                  {m.contact ? (m.contact.startsWith("+91") ? showPhone(m.contact) : m.contact) : "—"}
                </TableCell>
                <TableCell className="text-pn-neutral-650 tabular-nums">{m.joined}</TableCell>
                <TableCell className="w-[1%] text-right">
                  {!m.isSelf && (
                    <Button
                      variant="ghost"
                      className="h-11 md:h-8"
                      disabled={busy !== null}
                      onClick={() =>
                        run(m.id, () => removeTeamMember(slug, m.id), (r) =>
                          r.unassigned
                            ? `${m.name} removed. ${r.unassigned} ${r.unassigned === 1 ? "delivery needs" : "deliveries need"} a new rider.`
                            : `${m.name} removed`
                        )
                      }
                    >
                      <ButtonSpinner pending={busy === m.id} />
                      Remove
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      {invites.length > 0 && (
        <Panel title="Invited, not joined yet" bodyClassName="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>WhatsApp number</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Invite</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invites.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-medium tabular-nums">{showPhone(i.phone)}</TableCell>
                  <TableCell>{i.role}</TableCell>
                  <TableCell>
                    {i.expired ? <StatusPill status="EXPIRED" label="Expired" /> : <StatusPill status="PENDING" label="Waiting" />}
                  </TableCell>
                  <TableCell className="w-[1%]">
                    <div className="flex items-center justify-end gap-1">
                      <a
                        href={`https://wa.me/${i.phone.slice(1)}?text=${encodeURIComponent(
                          `You're invited to join our nursery team on Peace Nursery as ${i.role}. Sign in with this number to accept: ${SITE_URL}/outlet`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-11 items-center rounded-md px-3 text-sm font-medium text-primary hover:bg-pn-sage-100 md:h-8"
                      >
                        Send on WhatsApp
                      </a>
                      <Button
                        variant="ghost"
                        className="h-11 md:h-8"
                        disabled={busy !== null}
                        onClick={() => run(i.id, () => revokeInvite(slug, i.id), "Invite withdrawn")}
                      >
                        <ButtonSpinner pending={busy === i.id} />
                        Withdraw
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}
    </>
  );
}

/** The invite, in its dialog: their WhatsApp number and what they may do. */
function InviteForm({ slug }: { slug: string }) {
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<keyof typeof ROLES>("OUTLET_STAFF");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            const r = await inviteTeamMember(slug, phone, role);
            toast.success(SENT[r.whatsapp]);
            setPhone("");
            close?.();
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not send the invite");
          }
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="invite-phone">Their WhatsApp number</Label>
        <Input
          id="invite-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="e.g. 98765 43210"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label>Role</Label>
        <Select items={ROLES} value={role} onValueChange={(v) => v && setRole(v as keyof typeof ROLES)}>
          <SelectTrigger aria-label="Role" className="w-full">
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
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          <ButtonSpinner pending={pending} />
          Send invite
        </Button>
      </div>
    </form>
  );
}
