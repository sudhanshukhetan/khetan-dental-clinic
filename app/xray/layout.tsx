import type { Metadata } from "next";
import { breadcrumbJsonLd } from "@/lib/seo";

const title = "AI Dental X-Ray Checker";
const description =
  "Upload a dental X-ray photo for a plain-language educational explanation from Khetan Dental Care, Raha, Nagaon, Assam. Not a diagnosis — confirm findings in person with Dr. Prachi Khetan, BDS.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/xray" },
  openGraph: { title: `${title} | Khetan Dental Care, Raha`, description, url: "/xray", type: "website", locale: "en_IN", siteName: "Khetan Dental Care", images: ["/opengraph-image"] },
  twitter: { card: "summary_large_image", title: `${title} | Khetan Dental Care, Raha`, description, images: ["/opengraph-image"] },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd(title, "/xray")) }} />
      {children}
    </>
  );
}
