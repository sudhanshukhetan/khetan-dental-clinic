import type { MetadataRoute } from "next";

/* Domain already present in base code (app/page.tsx status link). */
const SITE_URL = "https://khetan-dental-care.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/teeth", "/xray"];
  return paths.map((p) => ({
    url: `${SITE_URL}${p}`,
    changeFrequency: p === "" ? "weekly" : "monthly",
    priority: p === "" ? 1 : 0.7,
  }));
}
