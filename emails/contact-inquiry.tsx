import { Text } from "@react-email/components";
import { EmailShell, Paragraph, Muted } from "./components";

export type ContactInquiryProps = {
  name: string;
  email: string;
  subject: string;
  message: string;
};

export function ContactInquiryEmail({
  name,
  email,
  subject,
  message,
}: ContactInquiryProps) {
  return (
    <EmailShell
      preview={`${name}: ${subject}`}
      heading="New contact message"
    >
      <Paragraph>
        <strong>{name}</strong> ({email}) wrote via the website contact form.
      </Paragraph>
      <Paragraph>
        <strong>Subject:</strong> {subject}
      </Paragraph>
      <Text
        style={{
          color: "#202722",
          fontSize: "15px",
          lineHeight: "24px",
          margin: "0 0 12px",
          whiteSpace: "pre-wrap",
        }}
      >
        {message}
      </Text>
      <Muted>Reply to this email to answer {name} directly.</Muted>
    </EmailShell>
  );
}

export default ContactInquiryEmail;
