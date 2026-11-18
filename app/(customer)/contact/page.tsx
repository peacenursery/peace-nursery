import type { Metadata } from "next";
import { ContactForm } from "@/components/customer/contact-form";
import { Reveal } from "@/components/customer/reveal";
import { SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Contact us",
  description:
    "Questions about plants, orders or delivery? Write to Peace Nursery in Hazaribagh — we read every message.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <>
      <Reveal>
        <section className="pn-band-pine pn-section relative isolate overflow-x-clip">
          <div className="pn-container max-w-2xl text-center">
            <p className="pn-eyebrow opacity-70">We are here</p>
            <h1 className="pn-editorial mt-4 text-4xl leading-[1.1] md:text-5xl">
              Contact us
            </h1>
            <p className="mx-auto mt-5 max-w-lg text-base leading-relaxed opacity-85">
              Orders, plant care, delivery in Hazaribagh — send a note and we
              will get back to you. Prefer email?{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="underline underline-offset-2"
              >
                {SUPPORT_EMAIL}
              </a>
              {SUPPORT_PHONE ? (
                <>
                  {" "}
                  or call{" "}
                  <a
                    href={`tel:${SUPPORT_PHONE.replace(/\s+/g, "")}`}
                    className="whitespace-nowrap underline underline-offset-2"
                  >
                    {SUPPORT_PHONE}
                  </a>
                  .
                </>
              ) : null}
            </p>
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="pn-section">
          <div className="pn-container max-w-xl">
            <ContactForm />
          </div>
        </section>
      </Reveal>
    </>
  );
}
