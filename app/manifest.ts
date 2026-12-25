import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Khetan Dental Care, Raha",
    short_name: "Khetan Dental Care",
    description:
      "Khetan Dental Care, Raha, Nagaon, Assam — book a dental appointment with Dr. Prachi Khetan, BDS.",
    start_url: "/",
    display: "standalone",
    background_color: "#FAF7F2",
    theme_color: "#FAF7F2",
    lang: "en-IN",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
