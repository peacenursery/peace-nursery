import { Section, Text } from "@react-email/components";
import { type EmailContact, EmailShell, Muted, Paragraph, brand } from "./components";

export type ContactInquiryProps = {
  name: string;
  email: string;
  subject: string;
  message: string;
  contact: EmailContact;
};

export function ContactInquiryEmail({ name, email, subject, message, contact }: ContactInquiryProps) {
  return (
    <EmailShell contact={contact} internal preview={`${name}: ${message.slice(0, 90)}`} eyebrow="From the contact form" heading={subject}>
      <Paragraph>
        <strong>{name}</strong> ({email}) wrote:
      </Paragraph>
      <Section style={{ backgroundColor: brand.sage, borderRadius: "14px", margin: "0 0 16px" }}>
        <Text style={{ color: brand.charcoal, fontSize: "16px", lineHeight: "26px", margin: 0, padding: "16px 18px", whiteSpace: "pre-wrap" }}>{message}</Text>
      </Section>
      <Muted>Reply to this email and it goes straight to {name}.</Muted>
    </EmailShell>
  );
}

export default ContactInquiryEmail;
