import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Interactive 3D Teeth Guide",
  description: "Rotate a 3D jaw, tap any tooth, and see how common dental conditions affect individual teeth — patient education from Khetan Dental Care, Raha.",
  alternates: { canonical: "/teeth" },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
