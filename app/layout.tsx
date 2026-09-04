import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_NAME, SITE_URL } from "@/lib/constants";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  // metadataBase makes every relative image/canonical in a child page resolve
  // to an absolute URL. Without it Next warns and social scrapers, which
  // cannot resolve relative paths, silently show no preview image.
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Peace Nursery — Modern Green Lifestyle",
    template: "%s | Peace Nursery",
  },
  description:
    "Plants, pots and little things that make home feel more like yours. From Hazaribagh to your doorstep.",
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    locale: "en_IN",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakartaSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
