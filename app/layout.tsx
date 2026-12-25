import type { Metadata, Viewport } from "next";
import "./globals.css";
import { CLINIC } from "@/lib/clinic";

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 5 };

export const metadata: Metadata = {
  metadataBase: new URL(CLINIC.siteUrl),
  title: {
    default: "Khetan Dental Care — Dr. Prachi Khetan, BDS | Raha New Chariali, Nagaon",
    template: "%s | Khetan Dental Care, Raha",
  },
  description:
    "Khetan Dental Care at Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103. Led by Dr. Prachi Khetan, BDS. Open all days, 10:00 AM – 7:00 PM. Book online or call +91 93876 01866.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website", siteName: CLINIC.name,
    title: "Khetan Dental Care — Dr. Prachi Khetan, BDS | Raha, Nagaon",
    description: "Dental clinic at Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103. Open all days, 10:00 AM – 7:00 PM.",
    url: CLINIC.siteUrl, locale: "en_IN",
    images: [{ url: "/dr-prachi.jpg", alt: "Dr. Prachi Khetan, BDS" }],
  },
  twitter: { card: "summary", title: "Khetan Dental Care — Dr. Prachi Khetan, BDS | Raha, Nagaon",
    description: "Open all days, 10:00 AM – 7:00 PM at Raha New Chariali, Nagaon, Assam 782103." },
  robots: { index: true, follow: true },
};

/* LocalBusiness structured data — verified published facts only
   (no ratings, reviews, prices or coordinates we cannot confirm). */
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Dentist",
  name: CLINIC.name,
  url: CLINIC.siteUrl,
  telephone: "+91-93876-01866",
  email: CLINIC.email,
  address: { "@type": "PostalAddress", ...CLINIC.address },
  openingHoursSpecification: {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],
    opens: CLINIC.opens, closes: CLINIC.closes,
  },
  founder: { "@type": "Person", name: CLINIC.doctor, jobTitle: "Dental Surgeon (BDS)" },
  hasMap: CLINIC.googleMapsUrl,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </head>
      <body className="bg-cream text-ink font-sans antialiased min-h-screen overflow-x-hidden">{children}</body>
    </html>
  );
}
