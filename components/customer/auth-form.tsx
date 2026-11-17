"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  sendCode,
  verifyCode,
  signInWithPassword,
  signUp,
  signInWithGoogle,
  signInWithFirebasePhone,
  type AuthResult,
} from "@/lib/actions/auth";
// The Firebase SDK itself is imported inside sendFirebaseSms, on first use.
import { firebaseSmsEnabled, firebaseSmsError, sendFirebaseSms } from "@/lib/firebase-phone";

/** How long a WhatsApp code gets before "send by SMS" is offered. */
const SMS_FALLBACK_AFTER_MS = 60_000;

/** "98765 43210", "+91 98765-43210", "098765…" → "+919876543210"; null if not an Indian mobile. */
function indianMobile(value: string): string | null {
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(value.replace(/[\s\-()]/g, ""));
  return match ? `+91${match[1]}` : null;
}
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "code" | "password" | "signup";

/**
 * Every way in, on one card. Three tabs share a single "enter the code" step:
 * a code sign-in and a new account both end there, which is also where a
 * forgotten password goes — sign in with a code, then /auth/reset.
 *
 * Successful actions redirect server-side, so this component only ever has to
 * render errors and the step it is on.
 */
export function AuthForm({ next, initialError }: { next: string; initialError?: string }) {
  const [mode, setMode] = useState<Mode>("code");
  const [step, setStep] = useState<"form" | "verify">("form");
  // After "forgot password", the code sign-in lands on the reset page.
  const [afterVerify, setAfterVerify] = useState(next);
  const [identifier, setIdentifier] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // SMS fallback: offered once a WhatsApp code has had a minute to arrive.
  // While `smsConfirm` is set, the code box checks a Firebase SMS code.
  const [smsOffered, setSmsOffered] = useState(false);
  const [smsConfirm, setSmsConfirm] = useState<((code: string) => Promise<string>) | null>(null);
  const recaptchaRef = useRef<HTMLDivElement>(null);

  const sentTo = identifier.includes("@") ? "email" : "phone";

  useEffect(() => {
    if (step !== "verify" || sentTo !== "phone" || !firebaseSmsEnabled) return;
    const timer = setTimeout(() => setSmsOffered(true), SMS_FALLBACK_AFTER_MS);
    // Leaving the code step (or switching to email) withdraws the offer.
    return () => {
      clearTimeout(timer);
      setSmsOffered(false);
    };
  }, [step, sentTo]);

  function sendSms() {
    const phone = indianMobile(identifier);
    if (!phone || !recaptchaRef.current) return;
    const container = recaptchaRef.current;
    run(async () => {
      try {
        const confirm = await sendFirebaseSms(phone, container);
        // A function in state must be wrapped, or React calls it as an updater.
        setSmsConfirm(() => confirm);
        setCode("");
        return { ok: true };
      } catch (e) {
        return { ok: false, error: firebaseSmsError(e) };
      }
    }, () => setNotice("We've sent an SMS. Enter the 6-digit code from it."));
  }

  async function verifySms(confirm: (code: string) => Promise<string>): Promise<AuthResult> {
    let token: string;
    try {
      token = await confirm(code);
    } catch (e) {
      return { ok: false, error: firebaseSmsError(e) };
    }
    return signInWithFirebasePhone(token, afterVerify);
  }

  function run(action: () => Promise<AuthResult>, onOk?: () => void) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) onOk?.();
      else setError(result.error);
    });
  }

  function switchMode(value: Mode) {
    setMode(value);
    setStep("form");
    setSmsConfirm(null);
    setError(null);
    setNotice(null);
    setAfterVerify(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step === "verify" && smsConfirm) {
      run(() => verifySms(smsConfirm));
    } else if (step === "verify") {
      run(() => verifyCode(identifier, code, afterVerify));
    } else if (mode === "code") {
      run(() => sendCode(identifier), () => setStep("verify"));
    } else if (mode === "password") {
      run(() => signInWithPassword(identifier, password, next));
    } else {
      run(() => signUp({ name, identifier, password }), () => setStep("verify"));
    }
  }

  const isSignup = mode === "signup";
  // Phone codes arrive on WhatsApp unless the user switched to SMS.
  const channel = sentTo === "email" ? "email" : smsConfirm ? "SMS" : "WhatsApp";

  const linkClass = "font-medium text-pn-green-700 underline-offset-4 hover:underline";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">
          {step === "verify" ? "Check your " + channel : isSignup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {step === "verify"
            ? "Enter the 6-digit code we just sent."
            : isSignup
              ? "Track orders, save addresses and earn points."
              : "Sign in to track orders and your plants."}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() => signInWithGoogle(next));
        }}
      >
        <Button
          type="submit"
          variant="outline"
          className="w-full bg-pn-neutral-0"
          size="lg"
          disabled={pending}
        >
          {/* Google's own mark, in Google's own colours — their brand
              guidelines require it, so it is not a palette exception we
              get to make. */}
          <svg className="size-5" viewBox="0 0 24 24" aria-hidden>
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              fill="#EA4335"
            />
          </svg>
          Continue with Google
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-foreground/10" />
        or
        <span className="h-px flex-1 bg-foreground/10" />
      </div>


      <form onSubmit={submit} className="space-y-4" noValidate>
        {step === "form" ? (
          <>
            {mode === "signup" && (
              <div className="space-y-2">
                <Label htmlFor="pn-auth-name">Name</Label>
                <Input
                  id="pn-auth-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="pn-auth-identifier">Email or mobile number</Label>
              <Input
                id="pn-auth-identifier"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                placeholder="you@example.com or 98765 43210"
                required
              />
              {!isSignup && (
                <button
                  type="button"
                  className={"text-xs " + linkClass}
                  onClick={() => switchMode(mode === "code" ? "password" : "code")}
                >
                  {mode === "code" ? "Use password instead" : "Use a one-time code instead"}
                </button>
              )}
            </div>

            {mode !== "code" && (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label htmlFor="pn-auth-password">Password</Label>
                  {mode === "password" && (
                    <button
                      type="button"
                      className="text-xs text-pn-green-700 underline-offset-4 hover:underline"
                      onClick={() => {
                        switchMode("code");
                        setAfterVerify("/auth/reset");
                        setNotice("We'll send you a code. After signing in you can set a new password.");
                      }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <Input
                  id="pn-auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                />
                {mode === "signup" && (
                  <p className="text-xs text-muted-foreground">At least 8 characters.</p>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="pn-auth-code">6-digit code</Label>
            <Input
              id="pn-auth-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              autoFocus
              required
            />
            <p className="text-xs text-muted-foreground">
              Sent {sentTo === "email" ? "to your email" : `by ${channel} to`} {identifier}.{" "}
              <button
                type="button"
                className="text-pn-green-700 underline-offset-4 hover:underline"
                onClick={() => {
                  setStep("form");
                  setCode("");
                  setSmsConfirm(null);
                }}
              >
                Change
              </button>
              {" · "}
              <button
                type="button"
                className="text-pn-green-700 underline-offset-4 hover:underline"
                disabled={pending}
                onClick={() =>
                  smsConfirm
                    ? sendSms()
                    : run(() => sendCode(identifier), () => setNotice("A new code is on its way."))
                }
              >
                Resend
              </button>
            </p>
            {smsOffered && !smsConfirm && (
              <button
                type="button"
                className={"text-xs " + linkClass}
                disabled={pending}
                onClick={sendSms}
              >
                Didn&apos;t get it on WhatsApp? Send by SMS instead
              </button>
            )}
          </div>
        )}

        {/* Firebase's invisible reCAPTCHA mounts here for the SMS fallback. */}
        <div ref={recaptchaRef} />


        {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          {step === "verify"
            ? "Verify and continue"
            : mode === "code"
              ? "Send code"
              : mode === "password"
                ? "Sign in"
                : "Create account"}
        </Button>
      </form>

      {step === "form" && (
        <p className="text-center text-sm text-muted-foreground">
          {isSignup ? "Already have an account? " : "New to Peace Nursery? "}
          <button
            type="button"
            className={linkClass}
            onClick={() => switchMode(isSignup ? "code" : "signup")}
          >
            {isSignup ? "Sign in" : "Create an account"}
          </button>
        </p>
      )}
    </div>
  );
}
