import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_NAME, SITE_URL } from "@/lib/constants";
import "./globals.css";

// Display: the logo's soft old-style serif. Fraunces with SOFT turned up (set
// in globals.css) is the closest free match. Plus Jakarta stays the
// functional UI face (nav, forms, prices, admin).
const fraunces = Fraunces({
  subsets: ["latin"],
  axes: ["SOFT", "opsz"],
  variable: "--font-display",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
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
  icons: {
    icon: "/favicon.png",
    apple: "/favicon.png",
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
