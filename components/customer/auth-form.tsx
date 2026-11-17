"use client";

import { useState, useTransition } from "react";
import {
  sendCode,
  verifyCode,
  signInWithPassword,
  signUp,
  signInWithGoogle,
  type AuthResult,
} from "@/lib/actions/auth";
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
    setError(null);
    setNotice(null);
    setAfterVerify(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step === "verify") {
      run(() => verifyCode(identifier, code, afterVerify));
    } else if (mode === "code") {
      run(() => sendCode(identifier), () => setStep("verify"));
    } else if (mode === "password") {
      run(() => signInWithPassword(identifier, password, next));
    } else {
      run(() => signUp({ name, identifier, password }), () => setStep("verify"));
    }
  }

  const sentTo = identifier.includes("@") ? "email" : "phone";
  const isSignup = mode === "signup";

  const linkClass = "font-medium text-pn-green-700 underline-offset-4 hover:underline";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">
          {step === "verify" ? "Check your " + sentTo : isSignup ? "Create your account" : "Welcome back"}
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
              Sent to your {sentTo} {identifier}.{" "}
              <button
                type="button"
                className="text-pn-green-700 underline-offset-4 hover:underline"
                onClick={() => {
                  setStep("form");
                  setCode("");
                }}
              >
                Change
              </button>
              {" · "}
              <button
                type="button"
                className="text-pn-green-700 underline-offset-4 hover:underline"
                disabled={pending}
                onClick={() => run(() => sendCode(identifier), () => setNotice("A new code is on its way."))}
              >
                Resend
              </button>
            </p>
          </div>
        )}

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
