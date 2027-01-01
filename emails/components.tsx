import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { SITE_URL, SUPPORT_EMAIL } from "@/lib/constants";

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
  sage: "#8FAF8A",
  marigold: "#F2AD35",
  cream: "#F8F5ED",
  ivory: "#FFFDF8",
  charcoal: "#202722",
  muted: "#6B7280",
};

const bodyStyle = {
  backgroundColor: brand.cream,
  fontFamily:
    "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  margin: 0,
  padding: "24px 0",
};

const containerStyle = {
  backgroundColor: brand.ivory,
  borderRadius: "16px",
  margin: "0 auto",
  maxWidth: "560px",
  padding: "32px",
};

const headingStyle = {
  color: brand.forestPine,
  // Fraunces is the display face, but almost no mail client will have it.
  // The serif stack keeps the editorial feel where it can and degrades
  // gracefully where it cannot.
  fontFamily: "Fraunces, Georgia, 'Times New Roman', serif",
  fontSize: "24px",
  fontWeight: 600,
  lineHeight: "32px",
  margin: "0 0 8px",
};

const textStyle = {
  color: brand.charcoal,
  fontSize: "15px",
  lineHeight: "24px",
  margin: "0 0 12px",
};

const mutedTextStyle = {
  ...textStyle,
  color: brand.muted,
  fontSize: "13px",
};

const buttonStyle = {
  backgroundColor: brand.botanicalGreen,
  borderRadius: "8px",
  color: "#FFFFFF",
  display: "inline-block",
  fontSize: "15px",
  fontWeight: 600,
  padding: "12px 24px",
  textDecoration: "none",
};

export function EmailShell({
  preview,
  heading,
  children,
}: {
  preview: string;
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={bodyStyle}>
        <Container style={containerStyle}>
          {/* Styled like text: many mail apps block images and show the alt. */}
          <Img
            src={`${SITE_URL}/assets/logo-small.png`}
            alt="Peace Nursery"
            width="128"
            height="67"
            style={{
              color: brand.botanicalGreen,
              fontFamily: "Fraunces, Georgia, serif",
              fontSize: "18px",
              fontWeight: 600,
              margin: "0 0 24px",
            }}
          />

          <Heading style={headingStyle}>{heading}</Heading>
          {children}

          <Hr style={{ borderColor: "#E5E0D5", margin: "28px 0 16px" }} />
          <Text style={mutedTextStyle}>
            This is an automated message from Peace Nursery. Replies go to{" "}
            <Link
              href={`mailto:${SUPPORT_EMAIL}`}
              style={{ color: brand.botanicalGreen, textDecoration: "underline" }}
            >
              {SUPPORT_EMAIL}
            </Link>
            .
          </Text>
          <Text style={{ ...mutedTextStyle, margin: "8px 0 0" }}>
            Peace Nursery · Hazaribagh, Jharkhand
          </Text>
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

export function ButtonLink({ href, children }: { href: string; children: string }) {
  return (
    <Section style={{ margin: "20px 0 8px" }}>
      <Link href={href} style={buttonStyle}>
        {children}
      </Link>
    </Section>
  );
}

/** Indian-format currency, matching what the site shows. */
export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
