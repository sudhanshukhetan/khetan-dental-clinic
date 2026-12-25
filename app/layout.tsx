import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SITE_URL, CLINIC_NAME, siteJsonLdGraph } from "@/lib/seo";
import { SmileSaathiFloating } from "@/components/SmileSaathi";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#FAF7F2",
};

const title =
  "Khetan Dental Care, Raha | Dentist in Nagaon, Assam — Dr. Prachi Khetan, BDS";
const description =
  "Khetan Dental Care, Raha — dental clinic at Raha New Chariali, Near Assam Gramin Vikas Bank, Nagaon, Assam 782103. Dr. Prachi Khetan, BDS. Root canal, fillings, cleaning, implants, wisdom tooth surgery & whitening. Open all days 10 AM–7 PM. Call/WhatsApp +91 93876 01866 to book.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: title,
    template: "%s | Khetan Dental Care, Raha",
  },
  description,
  keywords: [
    "Khetan Dental Care",
    "Khetan Dental Care Raha",
    "dentist in Raha",
    "dental clinic Raha Nagaon",
    "dentist Nagaon Assam",
    "Dr Prachi Khetan",
    "root canal Raha",
    "dental clinic near Assam Gramin Vikas Bank Raha",
  ],
  applicationName: CLINIC_NAME,
  authors: [{ name: "Dr. Prachi Khetan" }],
  creator: CLINIC_NAME,
  publisher: CLINIC_NAME,
  category: "Dental clinic",
  alternates: { canonical: "/" },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  openGraph: {
    type: "website",
    siteName: CLINIC_NAME,
    title,
    description,
    url: "/",
    locale: "en_IN",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Khetan Dental Care, Raha, Nagaon, Assam — Dr. Prachi Khetan, BDS",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/opengraph-image"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  // Search Console HTML-tag verification (public token, not a secret).
  // GOOGLE_SITE_VERIFICATION env overrides if the property is re-verified.
  verification: {
    google:
      process.env.GOOGLE_SITE_VERIFICATION ||
      "chmp4aONn5AWUwvAHNyCCShT4mKK4eYUVGYWfWLCbco",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-IN" className="scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://wa.me" />
        <link rel="dns-prefetch" href="https://www.google.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLdGraph) }}
        />
      </head>
      <body className="bg-cream text-ink font-sans antialiased min-h-screen overflow-x-hidden">
        {children}
        {/* Smile Saathi AI: fixed bottom-corner launcher, always visible
            while scrolling (above the mobile Book bar; hidden in /admin). */}
        <SmileSaathiFloating />
      </body>
    </html>
  );
}
