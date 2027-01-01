import "server-only";
import { SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/constants";
import { getCachedHomeContent } from "@/lib/data/catalogue";
import { mergeHomeContent, type HomeContent } from "@/lib/home-content";

export type ContactInfo = { email: string; phone: string; address: string };

/** What the owner typed in Admin → Content → Home page, else what the server was set up with. */
export const contactFrom = (c: HomeContent["contact"]): ContactInfo => ({
  email: c.email || SUPPORT_EMAIL,
  // The example file's "+91 XXXXX XXXXX" is nobody's number.
  phone: c.phone || (/x/i.test(SUPPORT_PHONE) ? "" : SUPPORT_PHONE),
  address: c.address || "Hazaribagh, Jharkhand",
});

/** How people reach us, everywhere it's shown or used. Never throws: emails go out with it. */
export async function getContactInfo(): Promise<ContactInfo> {
  const stored = await getCachedHomeContent().catch(() => null);
  return contactFrom(mergeHomeContent(stored).contact);
}
