import type { Metadata } from "next";
import { breadcrumbJsonLd } from "@/lib/seo";

const title = "Interactive 3D Teeth Guide";
const description =
  "Explore a realistic 3D jaw from Khetan Dental Care, Raha: rotate, tap any tooth, inspect crowns and roots, and see how common dental conditions affect individual teeth.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/teeth" },
  openGraph: { title: `${title} | Khetan Dental Care, Raha`, description, url: "/teeth", type: "website", locale: "en_IN", siteName: "Khetan Dental Care", images: ["/opengraph-image"] },
  twitter: { card: "summary_large_image", title: `${title} | Khetan Dental Care, Raha`, description, images: ["/opengraph-image"] },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd(title, "/teeth")) }} />
      {children}
    </>
  );
}
