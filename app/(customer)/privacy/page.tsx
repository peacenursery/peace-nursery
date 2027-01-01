import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, LegalSection } from "@/components/customer/legal-doc";
import { APP_NAME, SITE_URL } from "@/lib/constants";
import { getContactInfo } from "@/lib/contact-info";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: `How ${APP_NAME} collects, uses and shares personal information when you shop with us.`,
  alternates: { canonical: "/privacy" },
};

export default async function PrivacyPage() {
  const contact = await getContactInfo();
  return (
    <LegalDoc
      title="Privacy policy"
      description={`This policy explains what ${APP_NAME} collects when you use ${SITE_URL.replace(/^https?:\/\//, "")}, why we collect it, and how you can ask us about it.`}
      updated="30 December 2026"
      related={{ href: "/terms", label: "Terms of service" }}
    >
      <LegalSection id="who" title="Who we are">
        <p>
          {APP_NAME} is a plant nursery based in Hazaribagh, Jharkhand, India.
          When this policy says “we”, “us” or “our”, it means {APP_NAME}. When
          it says “you”, it means a visitor or customer of our website.
        </p>
        <p>
          Questions about this policy or your data: open the chat from any
          signed-in page, or message us from an order in{" "}
          <Link href="/account/orders">your account</Link>.
        </p>
      </LegalSection>

      <LegalSection id="collect" title="What we collect">
        <p>Depending on how you use the site, we may hold:</p>
        <ul>
          <li>
            <strong>Account details</strong> — name, the email address or
            mobile number you sign in with, and any phone number you add later.
          </li>
          <li>
            <strong>Delivery details</strong> — shipping addresses, phone
            numbers and map pins you save for orders.
          </li>
          <li>
            <strong>Order and payment records</strong> — what you bought,
            amounts, status history, gift-card and Peace Points activity. Card
            and UPI details are handled by Cashfree Payments; we do not store full
            payment-instrument numbers.
          </li>
          <li>
            <strong>Location for delivery checks</strong> — a pincode (and
            related zone) stored in a browser cookie so we can show whether we
            deliver to you and on what terms.
          </li>
          <li>
            <strong>Care and shopping data</strong> — wishlist items, plants you
            add to My Plants, watering reminders, plant-match answers, and
            diagnosis requests you send us.
          </li>
          <li>
            <strong>Reviews and uploads</strong> — ratings, written reviews and
            photos you attach to reviews, returns or support messages.
          </li>
          <li>
            <strong>Support chat</strong> — messages and attachments you send
            through our in-app chat.
          </li>
          <li>
            <strong>Notifications</strong> — email and in-app preference
            settings, and (only if you opt in) your browser&apos;s push
            subscription.
          </li>
          <li>
            <strong>QR scans in our shops</strong> — which plant&apos;s QR was
            scanned or added to a cart, in which shop and when, tied to a random
            number in a cookie that ends 4 hours after you last scan or add
            something. It doesn&apos;t say who you are. If you buy, the bill or
            order is kept like any other.
          </li>
          <li>
            <strong>Technical logs</strong> — basic request and error data needed
            to run and secure the site.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="use" title="How we use it">
        <p>We use this information to:</p>
        <ul>
          <li>create and secure your account;</li>
          <li>take payment, fulfil orders and handle refunds or replacements;</li>
          <li>show delivery availability for your area;</li>
          <li>send order updates and care reminders you have asked for;</li>
          <li>answer support messages and plant-diagnosis requests;</li>
          <li>improve the catalogue, stock planning and site reliability;</li>
          <li>detect fraud, abuse and technical problems.</li>
        </ul>
        <p>
          We do not sell your personal information. Marketing email is off by
          default and only sent if you turn it on in{" "}
          <Link href="/account/notifications">notification settings</Link>.
        </p>
      </LegalSection>

      <LegalSection id="sharing" title="Who else sees it">
        <p>
          We share data only with services that help us operate the shop, and
          only as needed for that job:
        </p>
        <ul>
          <li>
            <strong>Cashfree Payments</strong> — payment processing and refunds.
          </li>
          <li>
            <strong>Resend</strong> — transactional email (order and account
            messages).
          </li>
          <li>
            <strong>Oracle Cloud</strong> — hosts our servers, where our
            database and sign-in are kept.
          </li>
          <li>
            <strong>Cloudflare</strong> — stores product images and the files
            you upload, and an encrypted copy of our backups.
          </li>
          <li>
            <strong>Meta (WhatsApp)</strong> — sign-in codes and order updates
            on WhatsApp.
          </li>
          <li>
            <strong>Twilio</strong> — text messages carrying sign-in codes.
          </li>
          <li>
            <strong>Your browser&apos;s push service</strong> (Google, Mozilla
            or Apple, depending on your browser) — delivers push notifications,
            only if you turn them on. The message content is encrypted so the
            push service cannot read it.
          </li>
          <li>
            <strong>Google Maps / Places</strong> — address autocomplete and map
            picking when you enter a delivery location.
          </li>
          <li>
            <strong>Hosting and database providers</strong> — to run the website
            and store records securely.
          </li>
        </ul>
        <p>
          We may also disclose information if Indian law requires it, or to
          protect our customers, staff or property in a genuine dispute or
          safety matter.
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="Cookies and similar storage">
        <p>We use essential cookies and local storage to:</p>
        <ul>
          <li>keep you signed in;</li>
          <li>remember your delivery pincode / zone between visits;</li>
          <li>
            keep your online cart before you sign in (only in your browser, until
            you sign in or empty it);
          </li>
          <li>
            keep your cart while you scan and buy in one of our shops, and count
            scans (4 hours);
          </li>
          <li>rate-limit abusive traffic;</li>
          <li>store a push subscription if you enable notifications.</li>
        </ul>
        <p>
          These are needed for the shop to work as described. Clearing cookies
          and site data signs you out, empties a cart you made without signing in,
          and forgets your saved delivery check until you set it again.
        </p>
      </LegalSection>

      <LegalSection id="retention" title="How long we keep it">
        <p>
          Account, order and payment records are kept for as long as we need them
          to fulfil orders, handle returns, meet tax and accounting duties, and
          resolve disputes. Support messages and uploads are kept while they are
          useful for that conversation or claim. You can ask us to delete or
          correct personal data that we are not required to retain. QR scans
          are deleted after 180 days.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="Your choices and rights">
        <p>You can:</p>
        <ul>
          <li>
            update your name and phone in{" "}
            <Link href="/account/details">My details</Link>;
          </li>
          <li>
            edit or remove saved addresses under{" "}
            <Link href="/account/addresses">Addresses</Link>;
          </li>
          <li>
            change email, push and marketing preferences under{" "}
            <Link href="/account/notifications">Notifications</Link>;
          </li>
          <li>
            turn off browser push permission in your device or browser settings;
          </li>
          <li>
            ask us for a copy of the personal data we hold, or to correct or
            delete it, via in-app chat or email (see{" "}
            <a href="#data-deletion">How to delete your data</a>).
          </li>
        </ul>
        <p>
          Where the Digital Personal Data Protection Act, 2023 applies, you may
          also have rights to withdraw consent and to seek redress through the
          mechanisms that Act provides. We will respond to verified requests as
          promptly as we reasonably can.
        </p>
      </LegalSection>

      {/* This anchor is the "Data deletion instructions URL" in the Meta app settings. Don't rename it. */}
      <LegalSection id="data-deletion" title="How to delete your data">
        <p>To have your account and personal data deleted:</p>
        <ol>
          <li>
            Email{" "}
            <a href={`mailto:${contact.email}?subject=Delete%20my%20data`}>
              {contact.email}
            </a>{" "}
            with the subject “Delete my data”, or send the same request in the
            in-app chat while signed in.
          </li>
          <li>
            Include the email address or mobile number you sign in with, so we
            can find your account. If you only want some of your data deleted,
            tell us which.
          </li>
          <li>
            We will check that the account is yours, delete the data and reply
            to confirm.
          </li>
        </ol>
        <p>
          This covers your profile, saved addresses, wishlist, My Plants,
          reviews, uploads and chat messages, including the mobile number we use
          for WhatsApp messages. We keep order and payment records where tax,
          accounting or an open dispute requires it. Copies in our encrypted
          backups go when those backups expire.
        </p>
      </LegalSection>

      <LegalSection id="children" title="Children">
        <p>
          The site is aimed at adults buying plants and home goods. We do not
          knowingly collect personal data from children under 18. If you believe
          a child has given us data, tell us through chat and we will delete it.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes to this policy">
        <p>
          If we change this policy in a material way, we will update the “Last
          updated” date on this page. Continued use of the site after a change
          means you accept the revised policy.
        </p>
      </LegalSection>

      <LegalSection id="law" title="Governing law">
        <p>
          This policy is governed by the laws of India. Courts in Jharkhand have
          exclusive jurisdiction over disputes arising from it, subject to any
          mandatory consumer-protection rights you have.
        </p>
      </LegalSection>
    </LegalDoc>
  );
}
