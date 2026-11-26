import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, LegalSection } from "@/components/customer/legal-doc";
import { APP_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Terms of service",
  description: `The rules for shopping at ${APP_NAME}: accounts, orders, delivery, returns and Peace Points.`,
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalDoc
      title="Terms of service"
      description={`These terms govern your use of the ${APP_NAME} website and any order you place with us. Please read them before you buy.`}
      updated="2 October 2026"
      related={{ href: "/privacy", label: "Privacy policy" }}
    >
      <LegalSection id="agreement" title="Agreement">
        <p>
          By browsing the site, creating an account or placing an order, you
          agree to these terms and to our{" "}
          <Link href="/privacy">privacy policy</Link>. If you do not agree, do
          not use the site or place an order.
        </p>
        <p>
          {APP_NAME} is a nursery based in Hazaribagh, Jharkhand, India. “We”,
          “us” and “our” mean {APP_NAME}. “You” means the person using the site
          or placing the order.
        </p>
      </LegalSection>

      <LegalSection id="account" title="Your account">
        <p>
          Checkout requires an account, opened with your email or mobile
          number. You are responsible for activity under your signed-in session
          and for keeping your password and sign-in codes to yourself. Give us accurate name, phone and address details so we can
          deliver and contact you about an order.
        </p>
        <p>
          We may suspend or close an account that is used for fraud, abuse,
          harassment of staff, or repeated bad-faith returns.
        </p>
      </LegalSection>

      <LegalSection id="catalogue" title="Catalogue and living products">
        <p>
          Product photos show real stock at the size we typically ship. Living
          plants vary in height, leaf count and shape; what arrives will be close
          to the listing, not identical to the photograph.
        </p>
        <p>
          Prices are in Indian rupees (INR). We may correct obvious pricing or
          description errors and cancel an affected order with a full refund of
          any amount already paid.
        </p>
        <p>
          Stock shown online is an estimate. If an item cannot be fulfilled after
          you pay, we will contact you and refund or replace it.
        </p>
      </LegalSection>

      <LegalSection id="orders" title="Orders and payment">
        <p>
          An order is an offer to buy. We accept it when payment is confirmed and
          the order moves out of pending status. Payment is processed by
          Cashfree Payments (cards, UPI and other methods Cashfree offers on checkout).
        </p>
        <ul>
          <li>
            You may cancel an order yourself while it is still{" "}
            <strong>Pending</strong> or <strong>Confirmed</strong>, from the
            order page in your account.
          </li>
          <li>
            After we start processing, packing or delivering, cancellation is
            only possible by contacting us, and we may decline if the order has
            already left the nursery.
          </li>
          <li>
            Paid amounts on a cancelled or undeliverable order are refunded to
            the original payment method, or as gift-card balance where the
            payment was made with a gift card.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="delivery" title="Delivery">
        <p>
          We deliver to pincodes we serve from Hazaribagh. Enter your pincode on
          a product or checkout page to see whether we deliver there and the
          estimate for that zone. Estimates are not guarantees; traffic, weather
          and nursery workload can change timing.
        </p>
        <p>
          You must provide a reachable phone number and an address where someone
          can receive the parcel. Failed delivery because of an incorrect address
          or unreachable recipient may delay the order or, in repeated cases,
          lead to cancellation with a refund less any reasonable re-delivery
          cost we have already incurred.
        </p>
      </LegalSection>

      <LegalSection id="returns" title="Damage, returns and refunds">
        <p>
          If a plant or product arrives damaged or in poor condition, tell us
          within <strong>48 hours</strong> of delivery. Open the order in{" "}
          <Link href="/account/orders">your account</Link>, start a return
          request, and send clear photos of what arrived. You do not need to
          ship the item back before we decide.
        </p>
        <p>
          Where we agree the claim is valid, we will arrange a replacement or a
          refund. Living plants that decline after healthy delivery because of
          care, light, water or environment after arrival are not covered as
          shipping damage.
        </p>
        <p>
          Change-of-mind returns on living plants are not offered as a standard
          policy. If something else went wrong with an order, contact us through
          chat and we will look at it case by case.
        </p>
      </LegalSection>

      <LegalSection id="points" title="Peace Points and gift cards">
        <p>
          Peace Points are earned when an order is delivered, not when it is
          paid. Points, gift cards and promotional discounts have the rules shown
          in your account and at checkout. They have no cash value outside the
          shop, are not transferable unless we say otherwise, and may be reversed
          if an order is refunded or cancelled.
        </p>
      </LegalSection>

      <LegalSection id="services" title="Plant match and Dr. Green">
        <p>
          Plant Match and Dr. Green diagnosis are guidance tools based on the
          information you give us. They are not a warranty that a plant will
          thrive in your space, and diagnosis advice does not replace professional
          pest or agricultural services for commercial growers.
        </p>
      </LegalSection>

      <LegalSection id="conduct" title="Acceptable use">
        <p>You agree not to:</p>
        <ul>
          <li>attempt to break, scrape abusively, or overload the site;</li>
          <li>upload unlawful, harmful or infringing content;</li>
          <li>impersonate another person or misuse another customer’s account;</li>
          <li>use the site for any purpose that is illegal in India.</li>
        </ul>
      </LegalSection>

      <LegalSection id="ip" title="Intellectual property">
        <p>
          The {APP_NAME} name, logo, site design, product photography and written
          content belong to us or our licensors. You may not copy or reuse them
          for commercial purposes without our written permission. Reviews and
          photos you submit may be shown on the site in connection with the
          product.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="Limitation of liability">
        <p>
          To the fullest extent allowed by Indian law, {APP_NAME} is not liable
          for indirect, incidental or consequential loss (including lost profits
          or data) arising from use of the site or from an order. Our total
          liability for any claim relating to an order is limited to the amount
          you paid us for that order.
        </p>
        <p>
          Nothing in these terms limits any non-waivable rights you have under
          Indian consumer-protection law.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes">
        <p>
          We may update these terms from time to time. The “Last updated” date
          on this page will change when we do. If you continue to use the site
          after an update, the new terms apply to that use. For an order already
          placed, the terms in force when you paid generally apply to that
          order.
        </p>
      </LegalSection>

      <LegalSection id="law" title="Governing law">
        <p>
          These terms are governed by the laws of India. Subject to mandatory
          consumer rights, courts in Jharkhand have exclusive jurisdiction over
          disputes arising from these terms or your use of the site.
        </p>
        <p>
          Questions: open the in-app chat while signed in, or use{" "}
          <Link href="/account/orders">Contact support</Link> from an order.
        </p>
      </LegalSection>
    </LegalDoc>
  );
}
