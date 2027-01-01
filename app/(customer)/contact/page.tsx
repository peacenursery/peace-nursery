import type { Metadata } from "next";
import { ContactForm } from "@/components/customer/contact-form";
import { Reveal } from "@/components/customer/reveal";
import { getContactInfo } from "@/lib/contact-info";

export const metadata: Metadata = {
  title: "Contact us",
  description:
    "Questions about plants, orders or delivery? Write to Peace Nursery in Hazaribagh — we read every message.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage() {
  const contact = await getContactInfo();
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
                href={`mailto:${contact.email}`}
                className="underline underline-offset-2"
              >
                {contact.email}
              </a>
              {contact.phone ? (
                <>
                  {" "}
                  or call{" "}
                  <a
                    href={`tel:${contact.phone.replace(/[\s-]+/g, "")}`}
                    className="whitespace-nowrap underline underline-offset-2"
                  >
                    {contact.phone}
                  </a>
                  .
                </>
              ) : null}
            </p>
            <address className="mx-auto mt-5 max-w-sm text-sm leading-relaxed whitespace-pre-line not-italic opacity-85">{contact.address}</address>
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="pn-section">
          <div className="pn-container max-w-xl">
            <ContactForm contact={contact} />
          </div>
        </section>
      </Reveal>
    </>
  );
}
