"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { linkSignIn, sendLinkCode, type AuthResult } from "@/lib/actions/auth";
import { ActionDialog, useCloseDialog } from "@/components/shared/action-dialog";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The email and mobile that open this account, and adding the missing one. */
export function SignInMethods({ email, phone }: { email: string | null; phone: string | null }) {
  const rows = [
    { kind: "email", label: "Email", value: email },
    { kind: "phone", label: "Mobile number", value: phone?.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2") ?? null },
  ] as const;
  return (
    <ul className="divide-y divide-border rounded-2xl bg-pn-ivory ring-1 ring-border">
      {rows.map((r) => (
        <li key={r.kind} className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="min-w-0">
            <span className="block text-sm text-muted-foreground">{r.label}</span>
            <span className="block font-medium break-all">{r.value ?? "Not added yet"}</span>
          </span>
          {!r.value && (
            <ActionDialog
              label={r.kind === "email" ? "Add email" : "Add mobile"}
              size="lg"
              title={r.kind === "email" ? "Add your email" : "Add your mobile number"}
              description="After this, either one opens this same account. We send a code to check it's yours."
            >
              <LinkForm kind={r.kind} />
            </ActionDialog>
          )}
        </li>
      ))}
    </ul>
  );
}

function LinkForm({ kind }: { kind: "email" | "phone" }) {
  const [value, setValue] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();

  function run(action: () => Promise<AuthResult>, onOk: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) onOk();
      else setError(result.error);
    });
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sent) return run(() => sendLinkCode(kind, value), () => setSent(true));
        run(
          () => linkSignIn(kind, value, code),
          () => {
            toast.success(kind === "email" ? "Email added. You can sign in with it now." : "Mobile number added. You can sign in with it now.");
            close?.();
            router.refresh();
          }
        );
      }}
    >
      {sent ? (
        <div className="space-y-2">
          <Label htmlFor="pn-link-code">6-digit code</Label>
          <Input
            id="pn-link-code"
            aria-required="true"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            autoFocus
          />
          <p className="text-sm text-muted-foreground">
            Sent {kind === "email" ? "to" : "on WhatsApp to"} {value}.{" "}
            <button
              type="button"
              className="font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => {
                setSent(false);
                setCode("");
                setError(null);
              }}
            >
              Change it
            </button>
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="pn-link-value">{kind === "email" ? "Email" : "Mobile number"}</Label>
          <Input
            id="pn-link-value"
            aria-required="true"
            type={kind === "email" ? "email" : "tel"}
            autoComplete={kind === "email" ? "email" : "tel"}
            placeholder={kind === "email" ? "you@example.com" : "98765 43210"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        {sent ? "Confirm" : "Send code"}
      </Button>
    </form>
  );
}
