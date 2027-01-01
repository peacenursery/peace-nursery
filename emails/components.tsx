import {
  Body,
  Column,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { SITE_URL } from "@/lib/constants";

/** Where to reach us, from lib/contact-info.ts. */
export type EmailContact = { email: string; address: string };

/**
 * Shared shell for every Peace Nursery transactional email.
 *
 * Styles are inline objects rather than Tailwind classes: email clients strip
 * <style> blocks and have no class support worth relying on, so the design
 * tokens from docs/Design_System_Guide.md are restated here as literals. This
 * is the one place in the codebase where hardcoded hex is correct.
 */
export const brand = {
  botanicalGreen: "#245C45",
  forestPine: "#14502D",
  sage: "#EAF1E7",
  sageLine: "#C2D7BD",
  marigold: "#F2AD35",
  cream: "#F8F5ED",
  ivory: "#FFFDF8",
  line: "#EEEAE0",
  charcoal: "#202722",
  muted: "#6E6A62",
};

const SANS = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
// Almost no mail app has Fraunces; the serif stack keeps the feel where it can.
const SERIF = "Fraunces, Georgia, 'Times New Roman', serif";

const textStyle = { color: brand.charcoal, fontSize: "16px", lineHeight: "26px", margin: "0 0 16px" };
const mutedTextStyle = { ...textStyle, color: brand.muted, fontSize: "14px", lineHeight: "22px" };
const footerLink = { color: brand.botanicalGreen, fontWeight: 600, textDecoration: "none" };

/**
 * `eyebrow` is the small line over the heading: the order number, usually.
 * `internal` mail goes to us, so it has no shop links under it.
 */
export function EmailShell({
  preview,
  eyebrow,
  heading,
  internal,
  contact,
  children,
}: {
  preview: string;
  eyebrow?: string;
  heading: string;
  internal?: boolean;
  contact: EmailContact;
  children: React.ReactNode;
}) {
  return (
    <Html lang="en">
      <Head>
        {/* Our greens turn muddy when a mail app inverts them for dark mode. */}
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: brand.cream, fontFamily: SANS, margin: 0, padding: "0 12px" }}>
        <Container style={{ margin: "0 auto", maxWidth: "560px", padding: "32px 0" }}>
          {/* Styled like text: many mail apps block images and show the alt. */}
          <Img
            src={`${SITE_URL}/assets/logo-small.png`}
            alt="Peace Nursery"
            width="152"
            height="80"
            style={{ color: brand.botanicalGreen, fontFamily: SERIF, fontSize: "20px", fontWeight: 600, margin: "0 auto 24px" }}
          />

          <Section style={{ backgroundColor: brand.ivory, borderRadius: "20px" }}>
            <Row>
              <Column style={{ padding: "32px 24px 28px" }}>
                {eyebrow && <Text style={{ ...mutedTextStyle, fontWeight: 600, margin: "0 0 6px" }}>{eyebrow}</Text>}
                <Heading style={{ color: brand.forestPine, fontFamily: SERIF, fontSize: "30px", fontWeight: 600, lineHeight: "36px", margin: "0 0 14px" }}>
                  {heading}
                </Heading>
                {children}
              </Column>
            </Row>
          </Section>

          <Section style={{ padding: "24px 12px 0", textAlign: "center" }}>
            {!internal && (
              <>
                <Text style={{ ...mutedTextStyle, margin: "0 0 10px" }}>
                  <Link href={`${SITE_URL}/shop`} style={footerLink}>Shop</Link>
                  {"   ·   "}
                  <Link href={`${SITE_URL}/services/diagnosis`} style={footerLink}>Plant doctor</Link>
                  {"   ·   "}
                  <Link href={`${SITE_URL}/account/orders`} style={footerLink}>Your orders</Link>
                </Text>
                <Text style={{ ...mutedTextStyle, margin: "0 0 4px" }}>
                  Need help? Reply to this email or write to{" "}
                  <Link href={`mailto:${contact.email}`} style={{ color: brand.botanicalGreen, textDecoration: "underline" }}>
                    {contact.email}
                  </Link>
                </Text>
              </>
            )}
            <Text style={{ ...mutedTextStyle, margin: 0 }}>Peace Nursery, {contact.address.replace(/\s*\n\s*/g, ", ")}</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function Paragraph({ children }: { children: React.ReactNode }) {
  return <Text style={textStyle}>{children}</Text>;
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={mutedTextStyle}>{children}</Text>;
}

/** Full width, so it's an easy tap on a phone. */
export function ButtonLink({ href, children }: { href: string; children: string }) {
  return (
    <Section style={{ margin: "24px 0 0" }}>
      <Link
        href={href}
        style={{
          backgroundColor: brand.botanicalGreen,
          borderRadius: "12px",
          color: "#FFFFFF",
          display: "block",
          fontSize: "16px",
          fontWeight: 600,
          lineHeight: "24px",
          padding: "14px 24px",
          textAlign: "center",
          textDecoration: "none",
        }}
      >
        {children}
      </Link>
    </Section>
  );
}

/** A titled block between thin lines. */
export function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Section style={{ borderTop: `1px solid ${brand.line}`, margin: "24px 0 0", paddingTop: "20px" }}>
      <Text style={{ ...textStyle, fontWeight: 700, margin: "0 0 12px" }}>{title}</Text>
      {children}
    </Section>
  );
}

/** One line of a bill. `strong` is the total. */
export function BillRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const cell = strong
    ? { ...textStyle, fontSize: "18px", fontWeight: 700, margin: 0, padding: "10px 0 0" }
    : { ...mutedTextStyle, margin: 0, padding: "3px 0" };
  return (
    <Row>
      <Column style={cell}>{label}</Column>
      <Column align="right" style={{ ...cell, color: brand.charcoal, whiteSpace: "nowrap" }}>{value}</Column>
    </Row>
  );
}

/** Where the order is: a bar per step, filled up to now. The current one is bold, so it's never colour alone. */
export function Steps({ labels, done }: { labels: string[]; done: number }) {
  return (
    <Section style={{ backgroundColor: brand.sage, borderRadius: "14px", margin: "4px 0 0" }}>
      <Row>
        <Column style={{ padding: "16px 12px 14px" }}>
          <Row>
            {labels.map((label, i) => (
              <Column key={label} style={{ padding: "0 4px", verticalAlign: "top", width: `${100 / labels.length}%` }}>
                <div style={{ backgroundColor: i < done ? brand.botanicalGreen : brand.sageLine, borderRadius: "3px", fontSize: "1px", height: "6px", lineHeight: "6px" }}>&nbsp;</div>
                <Text
                  style={{
                    color: i < done ? brand.forestPine : brand.muted,
                    fontSize: "13px",
                    fontWeight: i === done - 1 ? 700 : 500,
                    lineHeight: "18px",
                    margin: "8px 0 0",
                  }}
                >
                  {label}
                </Text>
              </Column>
            ))}
          </Row>
        </Column>
      </Row>
    </Section>
  );
}

/** Indian-format currency, matching what the site shows. */
export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
