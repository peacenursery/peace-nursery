import { Section, Text } from "@react-email/components";
import { type EmailContact, EmailShell, Muted, Paragraph, brand } from "./components";

export function SignInCodeEmail({ code, contact }: { code: string; contact: EmailContact }) {
  return (
    <EmailShell contact={contact} preview={`${code} is your sign-in code. It works for 5 minutes.`} heading="Your sign-in code">
      <Paragraph>Type this on the sign-in page. It works for 5 minutes.</Paragraph>
      <Section style={{ backgroundColor: brand.sage, borderRadius: "14px", margin: "0 0 20px" }}>
        {/* Plain digits, no spaces between, so copying it pastes cleanly. */}
        <Text style={{ color: brand.forestPine, fontSize: "36px", fontWeight: 700, letterSpacing: "8px", lineHeight: "44px", margin: 0, padding: "20px 8px 20px 16px", textAlign: "center" }}>
          {code}
        </Text>
      </Section>
      <Muted>Never share it, not even with us. Didn&apos;t ask for it? Ignore this email and nobody gets in.</Muted>
    </EmailShell>
  );
}

export default SignInCodeEmail;
