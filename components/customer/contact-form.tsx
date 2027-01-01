"use client";

import { useActionState } from "react";
import { submitContactForm, type ContactResult } from "@/lib/actions/contact";
import type { ContactInfo } from "@/lib/contact-info";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/ui/loaders";

const initial: ContactResult | null = null;

export function ContactForm({ contact }: { contact: ContactInfo }) {
  const [state, action, pending] = useActionState(submitContactForm, initial);

  if (state?.ok) {
    return (
      <div
        className="rounded-2xl border border-border bg-pn-cream/60 px-6 py-10 text-center"
        role="status"
      >
        <p className="pn-editorial text-2xl text-foreground">Message sent</p>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Thanks — we will reply to the email you gave us. For anything urgent,
          write to{" "}
          <a
            href={`mailto:${contact.email}`}
            className="text-foreground underline underline-offset-2"
          >
            {contact.email}
          </a>
          {contact.phone ? (
            <>
              {" "}
              or call{" "}
              <a
                href={`tel:${contact.phone.replace(/[\s-]+/g, "")}`}
                className="text-foreground underline underline-offset-2"
              >
                {contact.phone}
              </a>
            </>
          ) : null}
          .
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5" noValidate>
      {/* Honeypot — hidden from people, filled by many bots */}
      <div className="absolute left-[-9999px]" aria-hidden>
        <label htmlFor="company">Company</label>
        <input
          id="company"
          name="company"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-name">Name</Label>
          <Input
            id="contact-name"
            name="name"
            required
            autoComplete="name"
            maxLength={100}
            placeholder="Your name"
            disabled={pending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-email">Email</Label>
          <Input
            id="contact-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            maxLength={200}
            placeholder="you@example.com"
            disabled={pending}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="contact-subject">Subject</Label>
        <Input
          id="contact-subject"
          name="subject"
          required
          maxLength={120}
          placeholder="Order question, plant advice, delivery…"
          disabled={pending}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="contact-message">Message</Label>
        <Textarea
          id="contact-message"
          name="message"
          required
          rows={6}
          maxLength={4000}
          placeholder="Tell us what you need help with."
          disabled={pending}
          className="min-h-32"
        />
      </div>

      {state && !state.ok && (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        disabled={pending}
        aria-busy={pending}
        className="w-full sm:w-auto"
      >
        <ButtonSpinner pending={pending} />
        {pending ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}
