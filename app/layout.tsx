import type { Metadata, Viewport } from "next";
import "./globals.css";

/* Domain already present in base code (app/page.tsx status link).
   Used for metadataBase / structured data only — no visible text. */
const SITE_URL = "https://khetan-dental-care.vercel.app";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Khetan Dental Care — Dr. Prachi Khetan, BDS | Raha New Chariali, Nagaon",
    template: "%s | Khetan Dental Care, Raha",
  },
  description:
    "Khetan Dental Care at Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103. Led by Dr. Prachi Khetan, BDS. Open all days, 10:00 AM – 7:00 PM.",
  openGraph: {
    type: "website",
    siteName: "Khetan Dental Care",
    title: "Khetan Dental Care — Dr. Prachi Khetan, BDS | Raha, Nagaon",
    description:
      "Dental clinic at Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103. Open all days, 10:00 AM – 7:00 PM.",
    url: SITE_URL,
    locale: "en_IN",
    images: [{ url: "/dr-prachi.jpg", alt: "Dr. Prachi Khetan, BDS" }],
  },
  twitter: {
    card: "summary",
    title: "Khetan Dental Care — Dr. Prachi Khetan, BDS | Raha, Nagaon",
    description: "Open all days, 10:00 AM – 7:00 PM at Raha New Chariali, Nagaon, Assam 782103.",
  },
  robots: { index: true, follow: true },
};

/* Dentist structured data — facts already published in the base site only
   (no ratings, reviews, prices, geo or map link). */
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Dentist",
  name: "Khetan Dental Care",
  url: SITE_URL,
  telephone: "+91-93876-01866",
  email: "dr.prachikhetan.bds18@gmail.com",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Raha New Chariali, Near Assam Gramin Vikas Bank",
    addressLocality: "Raha",
    addressRegion: "Assam",
    postalCode: "782103",
    addressCountry: "IN",
  },
  openingHoursSpecification: {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    opens: "10:00",
    closes: "19:00",
  },
  founder: { "@type": "Person", name: "Dr. Prachi Khetan", jobTitle: "Dental Surgeon (BDS)" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="bg-cream text-ink font-sans antialiased min-h-screen overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
