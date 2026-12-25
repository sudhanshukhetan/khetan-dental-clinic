import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "AI Dental X-Ray Checker",
  description: "Upload a dental X-ray photo for a plain-language educational explanation. Not a diagnosis — confirm findings in person at Khetan Dental Care, Raha.",
  alternates: { canonical: "/xray" },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
